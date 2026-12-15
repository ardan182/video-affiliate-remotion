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
const projectName = `Uji Render ${Date.now()}`;
const scriptText =
  "Halo, ini tes render untuk serum glow. Teksturnya ringan dan cepat meresap.";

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

  await page.locator('input[type="file"]').setInputFiles(resolve("public/spike/test.mp4"));
  await page.getByText("Video sumber berhasil disiapkan.").waitFor({
    timeout: 30_000,
  });

  await page.getByRole("button", { name: /Selanjutnya: Naskah/ }).click();
  await page.getByLabel("Naskah voiceover").fill(scriptText);
  await page.getByText("Tersimpan otomatis").first().waitFor({ timeout: 15_000 });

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

  // Editor: buka dialog render dan mulai.
  await page.getByRole("button", { name: /Selanjutnya: Editor/ }).click();
  await page.getByRole("heading", { name: /Editor video/ }).waitFor({
    timeout: 60_000,
  });
  await page.getByRole("button", { name: "Render video", exact: true }).click();
  await page.getByRole("heading", { name: /Periksa sebelum render/ }).waitFor({
    timeout: 15_000,
  });
  const summaryText = await page.locator(".render-summary").innerText();
  if (!summaryText.includes("9:16")) {
    throw new Error(`Ringkasan render tidak sesuai: ${summaryText}`);
  }
  await page.getByRole("button", { name: "Mulai render" }).click();

  // Tunggu hasil render muncul (progres nyata dari CLI).
  await page.getByText("Hasil render terakhir").waitFor({ timeout: 900_000 });
  await page.getByRole("link", { name: /Unduh MP4/ }).waitFor({ timeout: 15_000 });
  await page.getByRole("link", { name: /Unduh SRT/ }).waitFor({ timeout: 15_000 });

  await page.locator(".render-result-card").scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${outDir}/e2e-render.png` });

  const apiProject = await (
    await fetch(`${apiBase}/api/projects/${projectId}`)
  ).json();
  const renders = apiProject.project.renders;
  if (!renders || renders.length < 1) throw new Error("Tidak ada render di API.");
  const latest = renders[renders.length - 1];
  if (latest.width !== 720 || latest.height !== 1280) {
    throw new Error(`Dimensi render salah: ${latest.width}×${latest.height}`);
  }
  const srtText = await (await fetch(`${apiBase}${latest.srtUrl}`)).text();
  if (!srtText.includes("-->")) throw new Error("SRT hasil render tidak valid.");

  console.log(
    `E2E M6 lolos untuk ${projectId} (render MP4 ${latest.width}×${latest.height} + SRT).`,
  );
} finally {
  await restoreSettings();
  // Tutup browser dulu agar file media tidak terkunci saat folder proyek dihapus.
  await browser.close();
  if (projectId) {
    const response = await fetch(
      `${apiBase}/api/projects/${projectId}?confirm=true&deleteFiles=true`,
      { method: "DELETE" },
    );
    console.log(`cleanup ${projectId}: HTTP ${response.status}`);
  }
}
