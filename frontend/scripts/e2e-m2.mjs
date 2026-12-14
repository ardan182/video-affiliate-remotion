import { chromium } from "playwright-core";
import { globSync, mkdirSync } from "node:fs";

const executablePath = globSync(
  "node_modules/.remotion/chrome-headless-shell/**/chrome-headless-shell.exe",
)[0];

const outDir = "C:/Users/ardan/AppData/Local/Temp/opencode/shots";
mkdirSync(outDir, { recursive: true });

const base = process.env.SCREENSHOT_BASE ?? "http://127.0.0.1:5180";
const apiBase = "http://127.0.0.1:8420";
const projectName = `Uji Naskah ${Date.now()}`;
const scriptText =
  "Kulit kusam dan kelihatan capek? Aku lagi rutin pakai Serum Glow Vitamin C ini. Teksturnya ringan, cepat meresap, dan enak dipakai sebelum makeup.";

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

  await page.getByRole("button", { name: /Naskah/ }).first().click();
  await page.getByRole("heading", { name: /Siapkan naskah/ }).waitFor();

  await page.getByLabel("Nama produk").fill("Serum Glow Vitamin C");
  await page.getByLabel(/Harga atau promo/).fill("Diskon 25% minggu ini");
  await page.getByLabel("Deskripsi produk").fill("Serum wajah Vitamin C, tekstur ringan dan cepat meresap.");
  await page.getByLabel("Manfaat utama").fill("Membantu kulit tampak lebih cerah");
  await page.getByLabel("Target pembeli").fill("Kulit kusam, usia 20-35");
  await page.getByLabel("Naskah voiceover").fill(scriptText);

  await page.getByText("Tersimpan otomatis").first().waitFor({ timeout: 15_000 });
  await page.screenshot({ path: `${outDir}/e2e-script.png`, fullPage: true });

  const stats = await page.locator(".script-stats").innerText();
  if (!stats.includes("kata")) throw new Error(`Statistik naskah tidak tampil: ${stats}`);

  // Target custom 45 detik
  await page.getByRole("button", { name: "Custom" }).click();
  await page.getByLabel("Durasi custom dalam detik").fill("45");
  await page.getByText("Tersimpan otomatis").first().waitFor({ timeout: 15_000 });

  await page.reload({ waitUntil: "networkidle" });
  // Stepper kembali ke Video setelah reload; buka tahap Naskah lagi.
  await page.getByRole("button", { name: /Naskah/ }).first().click();
  await page.getByRole("heading", { name: /Siapkan naskah/ }).waitFor();

  const reloadedScript = await page.getByLabel("Naskah voiceover").inputValue();
  if (reloadedScript !== scriptText) {
    throw new Error("Naskah tidak tersimpan setelah reload.");
  }
  const reloadedProduct = await page.getByLabel("Nama produk").inputValue();
  if (reloadedProduct !== "Serum Glow Vitamin C") {
    throw new Error("Data produk tidak tersimpan setelah reload.");
  }
  const customValue = await page.getByLabel("Durasi custom dalam detik").inputValue();
  if (customValue !== "45") {
    throw new Error(`Target custom tidak tersimpan: ${customValue}`);
  }

  const apiProject = await (
    await fetch(`${apiBase}/api/projects/${projectId}`)
  ).json();
  if (!apiProject.project.hasScript) throw new Error("hasScript tidak tercatat di API.");
  if (apiProject.project.script.targetDurationSeconds !== 45) {
    throw new Error("targetDurationSeconds API tidak 45.");
  }

  console.log(`E2E M2 lolos untuk ${projectId} (produk, naskah, autosave, reload).`);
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
