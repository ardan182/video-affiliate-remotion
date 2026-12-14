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
const sample = resolve("public/spike/test.mp4");
let projectName = `Uji Browser ${Date.now()}`;

const browser = await chromium.launch({ executablePath, headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 1080 } });
let projectId = null;

try {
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

  await page.locator('input[type="file"]').setInputFiles(sample);
  await page.getByText("Video sumber berhasil disiapkan.").waitFor({
    timeout: 30_000,
  });
  await page.getByText("test.mp4").first().waitFor();
  await page.screenshot({ path: `${outDir}/e2e-uploaded.png`, fullPage: true });

  const stepText = await page.locator(".meta-grid").innerText();
  if (!stepText.includes("720 × 1280")) {
    throw new Error("Metadata video tidak tampil setelah upload.");
  }

  const renamed = `${projectName} Rename`;
  await page.getByRole("button", { name: "Kelola proyek" }).click();
  await page.getByLabel("Nama proyek").fill(renamed);
  await page.getByRole("button", { name: "Simpan perubahan" }).click();
  await page.getByText("Pengaturan proyek disimpan.").waitFor();
  await page.getByRole("heading", { name: renamed }).waitFor();
  projectName = renamed;

  await page.goto(`${base}/settings`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Base" }).click();
  await page.getByText("Pengaturan disimpan.").waitFor();
  await page.reload({ waitUntil: "networkidle" });
  const baseActive = await page
    .getByRole("button", { name: "Base" })
    .getAttribute("aria-pressed");
  if (baseActive !== "true") {
    throw new Error("Pengaturan Whisper tidak tersimpan.");
  }
  await page.getByRole("button", { name: "Small" }).click();
  await page.getByText("Pengaturan disimpan.").waitFor();

  await page.goto(`${base}/projects/${projectId}`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Kelola proyek" }).click();
  await page.getByRole("button", { name: "Hapus", exact: true }).click();
  await page
    .getByRole("button", { name: "Hapus proyek dan file", exact: true })
    .click();
  await page.getByText("Proyek dihapus.").waitFor();
  await page.waitForURL(`${base}/`);
  console.log(`E2E M1 lolos untuk ${projectId} (rename, upload, settings, hapus).`);
  projectId = null;
} finally {
  if (projectId) {
    const response = await fetch(
      `${apiBase}/api/projects/${projectId}?confirm=true&deleteFiles=true`,
      { method: "DELETE" },
    );
    console.log(`cleanup ${projectId}: HTTP ${response.status}`);
  }
  await browser.close();
}
