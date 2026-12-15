import { chromium } from "playwright-core";
import { globSync, mkdirSync } from "node:fs";

const executablePath = globSync(
  "node_modules/.remotion/chrome-headless-shell/**/chrome-headless-shell.exe",
)[0];

const outDir = "C:/Users/ardan/AppData/Local/Temp/opencode/shots";
mkdirSync(outDir, { recursive: true });

const base = process.env.SCREENSHOT_BASE ?? "http://127.0.0.1:5180";
const apiBase = "http://127.0.0.1:8420";
const projectName = `Uji VO ${Date.now()}`;
const scriptText =
  "Halo, ini tes voiceover untuk serum glow. Teksturnya ringan dan cepat meresap di kulit.";

const browser = await chromium.launch({ executablePath, headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 1080 } });
let projectId = null;

async function restoreSettings() {
  await fetch(`${apiBase}/api/settings`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ttsProvider: "gemini", whisperModel: "small" }),
  }).catch(() => undefined);
  await fetch(`${apiBase}/api/settings/secrets/gemini`, { method: "DELETE" }).catch(
    () => undefined,
  );
}

try {
  // 1) Kunci API palsu di Pengaturan: tersimpan sebagai status, lalu dihapus lagi.
  await page.goto(`${base}/settings`, { waitUntil: "networkidle" });
  await page.getByLabel(/API key Google Gemini/).fill("AIza-uji-9999");
  await page.locator(".secret-row").first().getByRole("button", { name: "Simpan" }).click();
  await page.getByText(/Terisi/).first().waitFor({ timeout: 15_000 });
  const secretsText = await (
    await fetch(`${apiBase}/api/settings/secrets`)
  ).text();
  if (secretsText.includes("AIza-uji-9999")) {
    throw new Error("Kunci API bocor ke respons secrets.");
  }
  await page.getByRole("button", { name: "Hapus", exact: true }).first().click();
  await page.getByRole("button", { name: "Hapus key", exact: true }).click();
  await page.getByText("Belum diisi").first().waitFor({ timeout: 15_000 });

  // 2) Proyek + naskah.
  await page.goto(base, { waitUntil: "networkidle" });
  await page
    .getByRole("button", { name: "Proyek baru", exact: true })
    .first()
    .click();
  await page.getByLabel("Nama proyek").fill(projectName);
  await page.getByRole("button", { name: "Buat proyek" }).click();
  await page.waitForURL(/\/projects\/prj_/);
  projectId = page.url().split("/").pop();
  await page.getByRole("heading", { name: projectName }).waitFor();

  await page.getByRole("button", { name: /Naskah/ }).first().click();
  await page.getByLabel("Naskah voiceover").fill(scriptText);
  await page.getByText("Tersimpan otomatis").first().waitFor({ timeout: 15_000 });

  // 3) Tahap VO: pilih Edge agar bisa diuji tanpa key asli.
  await page.getByRole("button", { name: /Selanjutnya: VO/ }).click();
  await page.getByRole("heading", { name: /Voiceover/ }).waitFor();
  await page.getByRole("group", { name: "Penyedia suara" }).getByRole("button", { name: "Edge TTS" }).click();
  await page.getByRole("button", { name: "Pilih suara" }).click();
  await page.getByRole("option").first().waitFor({ timeout: 60_000 });

  // 4) Contoh suara langsung dari dropdown: tombol play di baris suaranya
  // harus memutar sendiri (berubah jadi stop), dropdown tetap terbuka, dan
  // tidak ada lagi area pemutar "Contoh suara terpilih" di bawah.
  await page.getByRole("button", { name: /Putar contoh suara/ }).first().click();
  await page.waitForFunction(
    () =>
      !!document.querySelector(
        ".select-preview-btn.is-playing, .select-preview-btn.is-ready",
      ),
    null,
    { timeout: 150_000 },
  );
  if (await page.locator(".select-preview-btn.is-ready").count()) {
    // Autoplay ditolak browser: klik lagi baris yang sama untuk memutar.
    await page.getByRole("button", { name: /Putar contoh suara/ }).first().click();
    await page.locator(".select-preview-btn.is-playing").waitFor({
      timeout: 30_000,
    });
  }
  if ((await page.getByRole("listbox").count()) === 0) {
    throw new Error("Dropdown tertutup setelah play ditekan.");
  }
  if ((await page.getByText("Contoh suara terpilih").count()) > 0) {
    throw new Error("Area pemutar contoh suara lama masih tampil.");
  }
  // Hentikan contoh suara sebelum generate VO penuh.
  await page.getByRole("button", { name: /Hentikan contoh suara/ }).first().click();
  await page.waitForFunction(
    () => !document.querySelector(".select-preview-btn.is-playing"),
    null,
    { timeout: 15_000 },
  );

  // 5) Buat voiceover penuh.
  await page.getByRole("button", { name: /Buat voiceover/ }).click();
  await page.getByText("Voiceover siap", { exact: true }).waitFor({
    timeout: 180_000,
  });
  await page.screenshot({ path: `${outDir}/e2e-voice.png`, fullPage: true });

  const apiProject = await (
    await fetch(`${apiBase}/api/projects/${projectId}`)
  ).json();
  if (apiProject.project.voice?.provider !== "edge") {
    throw new Error("Provider VO di API bukan edge.");
  }
  if (!apiProject.project.voice?.durationMs) {
    throw new Error("Durasi VO kosong di API.");
  }

  console.log(`E2E M3 lolos untuk ${projectId} (kunci API, contoh suara, VO Edge).`);
} finally {
  await restoreSettings();
  if (projectId) {
    const response = await fetch(
      `${apiBase}/api/projects/${projectId}?confirm=true&deleteFiles=true`,
      { method: "DELETE" },
    );
    console.log(`cleanup ${projectId}: HTTP ${response.status}`);
  }
  await browser.close();
}
