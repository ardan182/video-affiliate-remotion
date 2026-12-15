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
const projectName = `Uji Stabilitas ${Date.now()}`;
const scriptText =
  "Halo, ini tes stabilitas render untuk serum glow. Halaman dimuat ulang di tengah render.";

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

  // Editor: dialog render harus menampilkan sisa ruang disk (preflight M7).
  await page.getByRole("button", { name: /Selanjutnya: Editor/ }).click();
  await page.getByRole("heading", { name: /Editor video/ }).waitFor({
    timeout: 60_000,
  });
  await page.getByRole("button", { name: "Render video", exact: true }).click();
  await page.getByRole("heading", { name: /Periksa sebelum render/ }).waitFor({
    timeout: 15_000,
  });
  await page.getByText(/tersisa/).waitFor({ timeout: 15_000 });
  const summaryText = await page.locator(".render-summary").innerText();
  if (!summaryText.includes("9:16") || !summaryText.includes("tersisa")) {
    throw new Error(`Ringkasan render/preflight tidak sesuai: ${summaryText}`);
  }

  const preflight = await (
    await fetch(`${apiBase}/api/projects/${projectId}/render/preflight?ratio=9:16&resolution=720p`)
  ).json();
  if (!preflight.preflight?.ok || !(preflight.preflight.freeBytes > 0)) {
    throw new Error(`Preflight API tidak valid: ${JSON.stringify(preflight)}`);
  }

  await page.getByRole("button", { name: "Mulai render" }).click();
  await page.locator(".render-job-panel").waitFor({ timeout: 30_000 });

  // Kunci M7: muat ulang halaman di tengah render — panel progres harus pulih
  // dari daftar job proyek, bukan hilang.
  await page.reload({ waitUntil: "networkidle" });
  await page.getByRole("button", { name: /Editor/ }).first().click();
  await page.getByRole("heading", { name: /Editor video/ }).waitFor({
    timeout: 60_000,
  });

  const jobsMid = await (
    await fetch(`${apiBase}/api/projects/${projectId}/jobs`)
  ).json();
  const renderJobs = jobsMid.jobs.filter((job) => job.type === "render");
  if (renderJobs.length < 1) throw new Error("Job render tidak ada di API.");

  if (renderJobs[0].status === "running" || renderJobs[0].status === "queued") {
    await page.locator(".render-job-panel").waitFor({ timeout: 30_000 });
  }

  // Render tetap selesai normal setelah reload.
  await page.getByText("Hasil render terakhir").waitFor({ timeout: 900_000 });
  await page.getByRole("link", { name: /Unduh MP4/ }).waitFor({ timeout: 15_000 });
  await page.getByRole("link", { name: /Unduh SRT/ }).waitFor({ timeout: 15_000 });

  await page.locator(".render-result-card").scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${outDir}/e2e-m7-render.png` });

  const apiProject = await (
    await fetch(`${apiBase}/api/projects/${projectId}`)
  ).json();
  const renders = apiProject.project.renders;
  if (!renders || renders.length < 1) throw new Error("Tidak ada render di API.");
  const latest = renders[renders.length - 1];
  if (latest.width !== 720 || latest.height !== 1280) {
    throw new Error(`Dimensi render salah: ${latest.width}×${latest.height}`);
  }

  console.log(
    `E2E M7 lolos untuk ${projectId} (preflight disk + reload di tengah render + MP4 ${latest.width}×${latest.height}).`,
  );
} finally {
  await restoreSettings();
  // Tutup browser dulu agar file media tidak terkunci saat folder proyek dihapus.
  await browser.close();
  if (projectId) {
    // File proyek bisa masih terkunci sesaat setelah browser/render tutup —
    // coba lagi beberapa kali sebelum menyerah.
    let status = 0;
    for (let attempt = 1; attempt <= 6; attempt += 1) {
      const response = await fetch(
        `${apiBase}/api/projects/${projectId}?confirm=true&deleteFiles=true`,
        { method: "DELETE" },
      );
      status = response.status;
      if (response.ok) break;
      await new Promise((resolveDelay) => setTimeout(resolveDelay, 5000));
    }
    console.log(`cleanup ${projectId}: HTTP ${status}`);
  }
}
