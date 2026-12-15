import { chromium } from "playwright-core";
import { globSync, mkdirSync } from "node:fs";

const executablePath = globSync(
  "node_modules/.remotion/chrome-headless-shell/**/chrome-headless-shell.exe",
)[0];

const outDir = "C:/Users/ardan/AppData/Local/Temp/opencode/shots";
mkdirSync(outDir, { recursive: true });

const base = process.env.SCREENSHOT_BASE ?? "http://127.0.0.1:5180";
const apiBase = "http://127.0.0.1:8420";
const projectName = `Uji Caption ${Date.now()}`;
const scriptText =
  "Halo, ini tes caption untuk serum glow. Teksturnya ringan dan cepat meresap di kulit.";

const browser = await chromium.launch({ executablePath, headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 1080 } });
let projectId = null;

async function restoreSettings() {
  await fetch(`${apiBase}/api/settings`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ttsProvider: "gemini", whisperModel: "small" }),
  }).catch(() => undefined);
}

try {
  // Pakai model tiny untuk uji (sudah ter-cache dari spike) agar tidak mengunduh Small.
  const tiny = await fetch(`${apiBase}/api/settings`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ whisperModel: "tiny" }),
  });
  if (!tiny.ok) throw new Error("Gagal mengatur model Whisper untuk uji.");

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

  await page.getByRole("button", { name: /Selanjutnya: VO/ }).click();
  await page.getByRole("heading", { name: /Voiceover/ }).waitFor();
  await page
    .getByRole("group", { name: "Penyedia suara" })
    .getByRole("button", { name: "Edge TTS" })
    .click();
  // Buka dropdown suara lalu pilih suara pertama.
  await page.getByRole("button", { name: "Pilih suara" }).click();
  await page.getByRole("option").first().waitFor({ timeout: 60_000 });
  await page.getByRole("option").first().click();
  await page.getByRole("button", { name: /Buat voiceover/ }).click();
  await page.getByText("Voiceover siap", { exact: true }).waitFor({
    timeout: 180_000,
  });

  // Buat caption dengan Whisper lokal.
  await page.getByRole("button", { name: "Buat caption" }).click();
  await page.getByText(/Caption berhasil dibuat/).waitFor({ timeout: 300_000 });
  await page.locator(".cue-row").first().waitFor({ timeout: 30_000 });

  const apiProject = await (
    await fetch(`${apiBase}/api/projects/${projectId}`)
  ).json();
  const captions = apiProject.project.captions;
  if (!captions || captions.words.length < 3) {
    throw new Error("Caption dari API tidak lengkap.");
  }

  // Koreksi teks baris pertama (jumlah kata tetap), lalu simpan.
  const firstCue = page.getByLabel(/Teks caption baris 1/);
  const original = await firstCue.inputValue();
  await firstCue.fill(`${original}!`);
  await page.getByRole("button", { name: "Simpan koreksi" }).click();
  await page.getByText("Koreksi caption tersimpan.").waitFor({ timeout: 30_000 });
  await page.screenshot({ path: `${outDir}/e2e-caption.png`, fullPage: true });

  // Klik waktu cue pertama: baris aktif harus muncul saat audio diputar.
  await page.locator(".cue-time").first().click();
  try {
    await page.locator(".cue-row.is-active").first().waitFor({ timeout: 12_000 });
  } catch {
    // Browser headless tanpa perangkat audio boleh tidak memajukan waktu;
    // kelanjutan uji di bawah tetap memverifikasi data tersimpan.
    console.log("Catatan: highlight aktif tidak teramati di headless (audio tanpa perangkat).");
  }

  // Muat ulang: koreksi harus tetap tersimpan.
  await page.reload({ waitUntil: "networkidle" });
  await page.getByRole("button", { name: /VO & Caption/ }).click();
  const reloaded = await page.getByLabel(/Teks caption baris 1/).inputValue({
    timeout: 30_000,
  });
  if (reloaded !== `${original}!`) {
    throw new Error(`Koreksi tidak tersimpan setelah reload: "${reloaded}"`);
  }

  console.log(
    `E2E M4 lolos untuk ${projectId} (VO Edge, caption Whisper tiny, koreksi tersimpan).`,
  );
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
