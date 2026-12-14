import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  FolderOpen,
  HardDrive,
  LoaderCircle,
  Lock,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { api, ApiError } from "../lib/api";
import {
  useHealth,
  useSecrets,
  useSettings,
  useUpdateSettings,
} from "../lib/queries";
import type { AppSettings } from "../lib/types";
import { Badge } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { ConfirmDialog } from "../components/ui/Modal";
import { Input } from "../components/ui/Field";
import { Segmented } from "../components/ui/Segmented";
import { Spinner } from "../components/ui/Progress";
import { useToast } from "../components/ui/toast-context";

const TTS_OPTIONS = [
  { value: "gemini", label: "Gemini TTS" },
  { value: "cloud", label: "Google Cloud" },
  { value: "edge", label: "Edge TTS" },
  { value: "import", label: "Import audio" },
] as const;

const WHISPER_OPTIONS = [
  { value: "tiny", label: "Tiny" },
  { value: "base", label: "Base" },
  { value: "small", label: "Small" },
  { value: "medium", label: "Medium" },
] as const;

const LANGUAGE_OPTIONS = [
  { value: "id", label: "Indonesia" },
  { value: "en", label: "Inggris" },
  { value: "auto", label: "Otomatis" },
] as const;

const SecretRow = ({
  provider,
  title,
  description,
}: {
  provider: "gemini" | "google_cloud";
  title: string;
  description: string;
}) => {
  const notify = useToast();
  const queryClient = useQueryClient();
  const secrets = useSecrets();
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState<"save" | "test" | "delete" | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [resultTone, setResultTone] = useState<"ok" | "bad">("ok");

  const status = secrets.data?.find((item) => item.provider === provider);

  const refresh = () =>
    void queryClient.invalidateQueries({ queryKey: ["secrets"] });

  const save = async () => {
    if (!value.trim()) {
      setResult("Isi API key dulu sebelum menyimpan.");
      setResultTone("bad");
      return;
    }
    setBusy("save");
    setResult(null);
    try {
      await api.setSecret(provider, value.trim());
      setValue("");
      refresh();
      notify(`API key ${title} tersimpan di komputer ini.`, "success");
    } catch (error) {
      setResultTone("bad");
      setResult(
        error instanceof ApiError ? error.message : "API key gagal disimpan.",
      );
    } finally {
      setBusy(null);
    }
  };

  const remove = async () => {
    setBusy("delete");
    try {
      await api.deleteSecret(provider);
      refresh();
      setConfirming(false);
      setResult(null);
      notify(`API key ${title} dihapus.`, "success");
    } catch (error) {
      setResultTone("bad");
      setResult(
        error instanceof ApiError ? error.message : "API key gagal dihapus.",
      );
      setConfirming(false);
    } finally {
      setBusy(null);
    }
  };

  const test = async () => {
    setBusy("test");
    setResult(null);
    try {
      const resultData = await api.testProvider(provider);
      setResultTone("ok");
      setResult(resultData.message);
    } catch (error) {
      setResultTone("bad");
      setResult(
        error instanceof ApiError ? error.message : "Uji koneksi gagal.",
      );
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="secret-row">
      <div className="secret-row-head">
        <div>
          <b>{title}</b>
          <small>{description}</small>
        </div>
        {status?.hasKey ? (
          <Badge tone="ok" dot>
            Terisi · {status.hint}
          </Badge>
        ) : (
          <Badge tone="warn" dot>
            Belum diisi
          </Badge>
        )}
      </div>

      <div className="input-row">
        <Input
          type="password"
          autoComplete="off"
          spellCheck={false}
          value={value}
          placeholder={
            status?.hasKey
              ? "Tempel key baru untuk mengganti"
              : "Tempel API key di sini"
          }
          aria-label={`API key ${title}`}
          onChange={(event) => setValue(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") void save();
          }}
        />
        <Button
          variant="primary"
          onClick={() => void save()}
          loading={busy === "save"}
          disabled={busy !== null}
        >
          Simpan
        </Button>
        <Button
          variant="secondary"
          onClick={() => void test()}
          loading={busy === "test"}
          disabled={busy !== null || !status?.hasKey}
          title={status?.hasKey ? undefined : "Simpan key dulu untuk uji koneksi"}
        >
          Uji koneksi
        </Button>
        {status?.hasKey && (
          <Button
            variant="quiet"
            onClick={() => setConfirming(true)}
            disabled={busy !== null}
          >
            Hapus
          </Button>
        )}
      </div>

      {result && (
        <p
          className={`field-message ${resultTone === "bad" ? "is-error" : ""}`}
          role={resultTone === "bad" ? "alert" : "status"}
        >
          {result}
        </p>
      )}

      <ConfirmDialog
        open={confirming}
        title={`Hapus API key ${title}?`}
        description="Voiceover dengan penyedia ini tidak bisa dibuat sampai kamu mengisi key baru. Tindakan ini hanya menghapus key di komputer ini."
        confirmLabel="Hapus key"
        loading={busy === "delete"}
        onClose={() => setConfirming(false)}
        onConfirm={() => void remove()}
      />
    </div>
  );
};

export const SettingsPage = () => {
  const settings = useSettings();
  const health = useHealth();
  const updateSettings = useUpdateSettings();
  const notify = useToast();

  const [rootOverride, setRootOverride] = useState<string | null>(null);
  const [rootError, setRootError] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);

  const root = rootOverride ?? settings.data?.projectsRoot ?? "";

  const savePatch = (patch: Partial<AppSettings>) => {
    updateSettings.mutate(patch, {
      onSuccess: () => notify("Pengaturan disimpan.", "success"),
      onError: (error) =>
        notify(
          error instanceof ApiError
            ? error.message
            : "Pengaturan gagal disimpan.",
          "error",
        ),
    });
  };

  const saveRoot = () => {
    const value = root.trim();
    if (!value) {
      setRootError("Folder proyek wajib diisi.");
      return;
    }
    setRootError(null);
    updateSettings.mutate(
      { projectsRoot: value },
      {
        onSuccess: (data) => {
          setRootOverride(data.projectsRoot);
          notify("Folder proyek diperbarui.", "success");
        },
        onError: (error) =>
          setRootError(
            error instanceof ApiError
              ? error.message
              : "Folder proyek gagal disimpan.",
          ),
      },
    );
  };

  const pickFolder = async () => {
    setPicking(true);
    try {
      const selected = await api.pickFolder(root || undefined);
      if (selected) {
        setRootOverride(selected);
        setRootError(null);
      }
    } catch (error) {
      setRootError(
        error instanceof ApiError
          ? error.message
          : "Dialog folder tidak dapat dibuka.",
      );
    } finally {
      setPicking(false);
    }
  };

  const busy = updateSettings.isPending;
  const rootDirty =
    Boolean(settings.data) && root.trim() !== settings.data?.projectsRoot;
  const updateRoot = (value: string) => {
    setRootOverride(value);
    setRootError(null);
  };

  return (
    <div className="settings-page">
      <div className="heading-row">
        <div>
          <div className="kicker">PREFERENSI LOKAL</div>
          <h1>Pengaturan</h1>
          <p>
            Atur lokasi proyek dan pemrosesan lokal. Perubahan kecil disimpan
            otomatis.
          </p>
        </div>
        <div className="heading-actions">
          <Badge tone={updateSettings.isPending ? "info" : "ok"} dot>
            {updateSettings.isPending ? "Menyimpan…" : "Tersimpan otomatis"}
          </Badge>
        </div>
      </div>

      {settings.isLoading && (
        <div className="panel-state">
          <Spinner label="Memuat pengaturan…" />
        </div>
      )}

      {settings.isError && (
        <div className="panel-state is-error">
          <p>Pengaturan tidak dapat dimuat. Pastikan layanan lokal berjalan.</p>
          <Button variant="secondary" onClick={() => void settings.refetch()}>
            Coba lagi
          </Button>
        </div>
      )}

      {settings.data && (
        <div className="settings-layout">
          <div className="settings-stack">
            <section className="card settings-card">
              <div className="settings-card-head">
                <span className="settings-icon">
                  <HardDrive size={17} />
                </span>
                <div>
                  <h2>Folder proyek</h2>
                  <p>
                    Setiap proyek baru dibuat sebagai folder berisi video sumber,
                    audio, caption, dan hasil render.
                  </p>
                </div>
              </div>

              <div className="input-row">
                <Input
                  value={root}
                  spellCheck={false}
                  onChange={(event) => updateRoot(event.target.value)}
                  aria-label="Folder proyek"
                  className="mono"
                />
                <Button
                  variant="secondary"
                  onClick={pickFolder}
                  disabled={picking || busy}
                  icon={
                    picking ? (
                      <LoaderCircle size={14} className="spin" />
                    ) : (
                      <FolderOpen size={14} />
                    )
                  }
                >
                  Pilih
                </Button>
                <Button
                  variant="primary"
                  onClick={saveRoot}
                  disabled={!rootDirty || busy}
                  loading={busy && rootDirty}
                >
                  Simpan
                </Button>
              </div>
              {rootError ? (
                <p className="field-message is-error">{rootError}</p>
              ) : (
                <p className="field-message">
                  Proyek yang sudah ada tetap di lokasinya masing-masing saat folder
                  ini diubah.
                </p>
              )}
            </section>

            <section className="card settings-card">
              <div className="settings-card-head">
                <span className="settings-icon">
                  <CheckCircle2 size={17} />
                </span>
                <div>
                  <h2>Caption lokal</h2>
                  <p>
                    Whisper berjalan di komputermu. Model lebih besar lebih akurat,
                    tetapi lebih lambat dan perlu diunduh sekali.
                  </p>
                </div>
              </div>

              <span className="section-label">Model Whisper</span>
              <Segmented
                value={settings.data.whisperModel}
                options={WHISPER_OPTIONS.map((option) => ({ ...option }))}
                onChange={(value) => savePatch({ whisperModel: value })}
                ariaLabel="Model Whisper"
              />

              <span className="section-label">Bahasa caption</span>
              <Segmented
                value={settings.data.captionLanguage}
                options={LANGUAGE_OPTIONS.map((option) => ({ ...option }))}
                onChange={(value) => savePatch({ captionLanguage: value })}
                ariaLabel="Bahasa caption"
              />

              <div className="callout">
                Model <b>Small</b> disarankan untuk bahasa Indonesia. Unduhan model
                hanya terjadi saat caption pertama kali dibuat.
              </div>
            </section>

            <section className="card settings-card">
              <div className="settings-card-head">
                <span className="settings-icon">
                  <Lock size={17} />
                </span>
                <div>
                  <h2>Penyedia voiceover</h2>
                  <p>
                    Pilih layanan pembuat suara. Kunci API disimpan di penyimpanan
                    aman komputer dan tidak pernah dikirim ke halaman ini.
                  </p>
                </div>
              </div>

              <Segmented
                value={settings.data.ttsProvider}
                options={TTS_OPTIONS.map((option) => ({ ...option }))}
                onChange={(value) => savePatch({ ttsProvider: value })}
                ariaLabel="Penyedia voiceover"
              />

              <div className="secret-list">
                <SecretRow
                  provider="gemini"
                  title="Google Gemini"
                  description="Dipakai untuk draft naskah dan Gemini TTS."
                />
                <SecretRow
                  provider="google_cloud"
                  title="Google Cloud TTS"
                  description="API key dengan layanan Text-to-Speech aktif."
                />
              </div>

              <span className="section-label">Model Gemini TTS</span>
              <Segmented
                value={settings.data.geminiModel ?? "gemini-flash"}
                options={[
                  { value: "gemini-flash", label: "Flash (lebih cepat)" },
                  { value: "gemini-pro", label: "Pro (lebih ekspresif)" },
                ]}
                onChange={(value) => savePatch({ geminiModel: value })}
                ariaLabel="Model Gemini TTS"
              />

              <div className="settings-hint-row">
                <span className="badge badge-neutral">Tanpa key</span>
                <p>
                  Edge TTS dan impor audio tidak memerlukan API key. Pilih suara dan
                  atur gayanya di tahap VO &amp; Caption.
                </p>
              </div>

              <div className="callout">
                Naskah dan teks VO memang dikirim ke penyedia yang kamu pilih. Video,
                audio sumber, dan musik tidak pernah dikirim ke layanan AI.
              </div>
            </section>
          </div>

          <aside className="settings-side">
            <section className="card health-card">
              <div className="settings-card-head">
                <span className="settings-icon">
                  <ShieldCheck size={17} />
                </span>
                <div>
                  <h2>Status layanan</h2>
                  <p>Pemeriksaan runtime yang dipakai untuk memproses video.</p>
                </div>
              </div>

              {health.isLoading && <Spinner label="Memeriksa runtime…" />}

              {health.isError && (
                <div className="inline-alert" role="alert">
                  <XCircle size={15} />
                  <span>
                    Layanan lokal belum aktif. Jalankan backend, lalu buka halaman ini
                    lagi.
                  </span>
                </div>
              )}

              {health.data && (
                <ul className="check-list">
                  {Object.entries(health.data.checks).map(([name, check]) => (
                    <li key={name}>
                      <span className={check.ok ? "check-dot ok" : "check-dot bad"}>
                        {check.ok ? <CheckCircle2 size={14} /> : <XCircle size={14} />}
                      </span>
                      <div>
                        <b>{name}</b>
                        <small title={check.detail}>{check.detail}</small>
                      </div>
                    </li>
                  ))}
                </ul>
              )}

              <div className="health-foot">
                <span>Server lokal</span>
                <b className="mono">127.0.0.1:8420</b>
              </div>
              <div className="health-foot">
                <span>Folder utama</span>
                <b className="mono" title={health.data?.projectsRoot}>
                  {health.data?.projectsRoot ?? "—"}
                </b>
              </div>
            </section>

            <section className="card privacy-card">
              <h2>Privasi</h2>
              <ul>
                <li>Video, audio, dan caption tidak dikirim ke layanan AI.</li>
                <li>Whisper berjalan lokal dengan model di komputermu.</li>
                <li>Halaman ini hanya mengakses server di localhost.</li>
                <li>Proyek dapat dibuka dan dipindah tanpa layanan cloud.</li>
              </ul>
            </section>
          </aside>
        </div>
      )}
    </div>
  );
};
