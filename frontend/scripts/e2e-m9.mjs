import { chromium } from "playwright-core";
import { globSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";

const executablePath = globSync(
  "node_modules/.remotion/chrome-headless-shell/**/chrome-headless-shell.exe",
)[0];

const outDir = "C:/Users/ardan/AppData/Local/Temp/opencode/shots";
mkdirSync(outDir, { recursive: true });

const base = process.env.SCREENSHOT_BASE ?? "http://127.0.0.1:5180";
const apiBase = "http://127.0.0.1:8420";
const projectName = `Uji Klip ${Date.now()}`;
const scriptText =
  "Halo, ini tes dua klip dengan transisi pudar untuk serum glow yang ringan.";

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

async function cleanupProject() {
  if (!projectId) return;
  for (let attempt = 1; attempt <= 6; attempt += 1) {
    const response = await fetch(
      `${apiBase}/api/projects/${projectId}?confirm=true&deleteFiles=true`,
      { method: "DELETE" },
    );
    console.log(`cleanup attempt ${attempt}: HTTP ${response.status}`);
    if (response.status === 200) return;
    await new Promise((r) => setTimeout(r, 5000));
  }
}

try {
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

  // Tahap 1: unggah DUA klip sekaligus.
  const spike = resolve("public/spike/test.mp4");
  await page.locator('input[type="file"]').setInputFiles([spike, spike]);
  await page.getByText(/2 klip berhasil ditambahkan/).waitFor({
    timeout: 90_000,
  });

  // Tahap 2: naskah.
  await page.getByRole("button", { name: /Selanjutnya: Naskah/ }).click();
  await page.getByLabel("Naskah voiceover").fill(scriptText);
  await page.getByText("Tersimpan otomatis").first().waitFor({ timeout: 15_000 });

  // Tahap 3: VO Edge + caption tiny.
  await page.getByRole("button", { name: /Selanjutnya: VO/ }).click();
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
  await page.getByRole("button", { name: "Buat caption" }).click();
  await page.getByText(/Caption berhasil dibuat/).waitFor({ timeout: 300_000 });

  // Tahap 4: Editor dengan timeline baru.
  await page.getByRole("button", { name: /Selanjutnya: Editor/ }).click();
  await page.getByRole("heading", { name: /Editor video/ }).waitFor({
    timeout: 60_000,
  });
  await page.locator(".tl-card").first().waitFor({ timeout: 30_000 });
  const cardCount = await page.locator(".tl-card").count();
  if (cardCount !== 2) throw new Error(`Kartu klip di timeline: ${cardCount}, diharapkan 2.`);
  const transCount = await page.locator(".tl-trans-btn").count();
  if (transCount !== 1) throw new Error(`Tombol transisi: ${transCount}, diharapkan 1.`);

  // Pilih transisi Pudar lewat popover tombol sambungan.
  await page.locator(".tl-trans-btn").first().click();
  await page.locator(".tl-trans-pop").waitFor({ timeout: 15_000 });
  await page.locator(".tl-trans-row", { hasText: "Pudar" }).click();
  await page.locator(".tl-trans-btn.is-set").waitFor({ timeout: 15_000 });
  await page.waitForTimeout(1500); // autosave klip (debounce 700ms)

  // Pilih klip kedua -> tab Klip terbuka; pasang efek Vivid.
  await page.locator(".tl-card").nth(1).click();
  await page.getByText("Efek warna", { exact: true }).waitFor({ timeout: 15_000 });
  await page
    .locator(".inspector-panel")
    .getByRole("button", { name: "Vivid" })
    .click();
  await page.waitForTimeout(1500);

  // Tunggu autosave klip benar-benar masuk ke API.
  let apiClips = null;
  for (let attempt = 0; attempt < 15; attempt += 1) {
    const data = await (await fetch(`${apiBase}/api/projects/${projectId}`)).json();
    apiClips = data.project.clips;
    if (
      apiClips?.[0]?.transitionToNext?.type === "fade" &&
      apiClips?.[1]?.effect === "vivid"
    ) {
      break;
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  if (apiClips?.[0]?.transitionToNext?.type !== "fade") {
    throw new Error(`Transisi klip 1 tidak tersimpan: ${JSON.stringify(apiClips?.[0]?.transitionToNext)}`);
  }
  if (apiClips?.[1]?.effect !== "vivid") {
    throw new Error(`Efek klip 2 tidak tersimpan: ${apiClips?.[1]?.effect}`);
  }
  const voiceMs = (
    await (await fetch(`${apiBase}/api/projects/${projectId}`)).json()
  ).project.voice.durationMs;

  await page.locator(".tl").scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${outDir}/e2e-m9-timeline.png` });

  // Render dan verifikasi hasil.
  await page.getByRole("button", { name: "Render video", exact: true }).click();
  await page.getByRole("heading", { name: /Periksa sebelum render/ }).waitFor({
    timeout: 15_000,
  });
  const summaryText = await page.locator(".render-summary").innerText();
  if (!summaryText.includes("2 klip")) {
    throw new Error(`Ringkasan render tidak menyebut klip: ${summaryText}`);
  }
  await page.getByRole("button", { name: "Mulai render" }).click();
  await page.getByRole("heading", { name: "Render selesai" }).waitFor({ timeout: 900_000 });
  await page.getByRole("link", { name: /Unduh MP4/ }).waitFor({ timeout: 15_000 });

  const apiProject = await (
    await fetch(`${apiBase}/api/projects/${projectId}`)
  ).json();
  const renders = apiProject.project.renders;
  if (!renders || renders.length < 1) throw new Error("Tidak ada render di API.");
  const latest = renders[renders.length - 1];
  if (latest.width !== 720 || latest.height !== 1280) {
    throw new Error(`Dimensi render salah: ${latest.width}×${latest.height}`);
  }
  if (Math.abs(latest.durationMs - voiceMs) > 500) {
    throw new Error(
      `Durasi render ${latest.durationMs}ms tidak mengikuti VO ${voiceMs}ms.`,
    );
  }
  const srtText = await (await fetch(`${apiBase}${latest.srtUrl}`)).text();
  if (!srtText.includes("-->")) throw new Error("SRT hasil render tidak valid.");

  console.log(
    `E2E M9 lolos untuk ${projectId} (2 klip, transisi fade, efek vivid, render ${latest.width}×${latest.height} ${latest.durationMs}ms).`,
  );
} finally {
  await restoreSettings();
  // Tutup browser dulu agar file media tidak terkunci saat folder proyek dihapus.
  await browser.close();
  await cleanupProject();
}
