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
const projectName = `Uji Editor ${Date.now()}`;
const presetName = `Preset Uji ${Date.now()}`;
const scriptText =
  "Halo, ini tes editor untuk serum glow. Teksturnya ringan dan cepat meresap di kulit.";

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

async function cleanupCustomPresets() {
  const list = await (await fetch(`${apiBase}/api/presets/custom`)).json();
  for (const preset of list.presets ?? []) {
    if (preset.name === presetName) {
      await fetch(`${apiBase}/api/presets/custom/${preset.id}`, {
        method: "DELETE",
      }).catch(() => undefined);
    }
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

  // Tahap 1: unggah video spike.
  await page.locator('input[type="file"]').setInputFiles(resolve("public/spike/test.mp4"));
  await page.getByText("Video sumber berhasil disiapkan.").waitFor({
    timeout: 30_000,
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

  // Tahap 4: Editor.
  await page.getByRole("button", { name: /Selanjutnya: Editor/ }).click();
  await page.getByRole("heading", { name: /Editor video/ }).waitFor({
    timeout: 60_000,
  });
  await page.locator(".preset-card").first().waitFor({ timeout: 30_000 });
  const presetCount = await page.locator(".preset-card").count();
  if (presetCount < 4) throw new Error(`Preset sistem kurang: ${presetCount}`);

  // Player Remotion harus ter-render (punya kontrol).
  await page.locator(".editor-player-frame").waitFor({ timeout: 30_000 });
  await page.waitForTimeout(1500);

  // Editor muat satu layar: tidak ada scroll halaman.
  const dims = await page.evaluate(() => ({
    scrollH: document.scrollingElement?.scrollHeight ?? 0,
    innerH: window.innerHeight,
  }));
  if (dims.scrollH > dims.innerH + 1) {
    throw new Error(
      `Editor menggulir: scrollHeight ${dims.scrollH} > innerHeight ${dims.innerH}.`,
    );
  }

  // Preview harus besar (bukan kotak kecil 200px di tengah panggung).
  const frameBox = await page.locator(".editor-player-frame").boundingBox();
  if (!frameBox || frameBox.height < 400) {
    throw new Error(
      `Preview terlalu kecil: ${Math.round(frameBox?.height ?? 0)}px.`,
    );
  }

  // Timeline bisa dilipat dan memberi ruang ekstra ke preview.
  await page.getByRole("button", { name: "Lipat timeline" }).click();
  await page.getByRole("button", { name: "Buka timeline" }).waitFor();
  const collapsedBox = await page.locator(".editor-player-frame").boundingBox();
  if (!collapsedBox || collapsedBox.height <= frameBox.height + 40) {
    throw new Error(
      `Melipat timeline tidak memperbesar preview (${Math.round(
        collapsedBox?.height ?? 0,
      )}px).`,
    );
  }
  await page.getByRole("button", { name: "Buka timeline" }).click();

  // Terapkan Neon Promo, ubah rasio ke 16:9, mode blur.
  await page.getByRole("button", { name: /Neon Promo/ }).click();
  await page
    .getByRole("group", { name: "Rasio output" })
    .getByRole("button", { name: /16:9/ })
    .click();
  await page
    .getByRole("group", { name: "Penyesuaian footage" })
    .getByRole("button", { name: /Latar blur/ })
    .click();
  await page.getByText("Tersimpan otomatis").first().waitFor({ timeout: 20_000 });
  await page.getByText(/1280 × 720/).first().waitFor({ timeout: 15_000 });

  // Simpan sebagai preset kustom.
  await page.getByRole("button", { name: /Simpan sebagai preset kustom/ }).click();
  await page.getByLabel("Nama preset").fill(presetName);
  await page.getByRole("button", { name: "Simpan preset" }).click();
  await page.getByText(presetName).first().waitFor({ timeout: 20_000 });
  await page.getByText("Tersimpan otomatis").first().waitFor({ timeout: 20_000 });

  // Unggah musik (file wav spike) agar trek Musik di timeline muncul.
  await page.getByRole("tab", { name: /Audio/ }).click();
  await page
    .locator('input[type="file"][accept*="audio"]')
    .setInputFiles(resolve("public/spike/voice.wav"));
  await page.getByText(/Musik berhasil ditambahkan/).waitFor({ timeout: 60_000 });
  await page.locator(".tl-music").waitFor({ timeout: 15_000 });

  await page.screenshot({ path: `${outDir}/e2e-editor.png`, fullPage: true });

  // Verifikasi API.
  const apiProject = await (
    await fetch(`${apiBase}/api/projects/${projectId}`)
  ).json();
  const editor = apiProject.project.editor;
  if (!editor || editor.ratio !== "16:9" || editor.video.fit !== "blur") {
    throw new Error(`Konfigurasi editor di API tidak sesuai: ${JSON.stringify(editor)}`);
  }
  if (!apiProject.project.music) throw new Error("Musik tidak tercatat di API.");

  // Reload: preset Neon + rasio harus tetap.
  await page.reload({ waitUntil: "networkidle" });
  await page.getByRole("button", { name: /Editor/ }).first().click();
  await page.getByRole("heading", { name: /Editor video/ }).waitFor({
    timeout: 60_000,
  });
  // Setelah disimpan sebagai preset kustom, preset kustom itulah yang aktif.
  const customPressed = await page
    .locator(".preset-card-main", { hasText: presetName })
    .getAttribute("aria-pressed");
  if (customPressed !== "true") {
    throw new Error(`Preset kustom tidak terpilih setelah reload (${customPressed}).`);
  }
  await page.getByText(/1280 × 720/).first().waitFor({ timeout: 15_000 });

  console.log(`E2E M5 lolos untuk ${projectId} (preset, rasio, blur, musik, autosave).`);
} finally {
  await cleanupCustomPresets();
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
