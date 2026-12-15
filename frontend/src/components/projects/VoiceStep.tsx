import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  FileAudio,
  LoaderCircle,
  RefreshCw,
  Sparkles,
  Upload,
} from "lucide-react";
import { api, ApiError } from "../../lib/api";
import { CaptionPanel } from "./CaptionPanel";
import {
  countWords,
  formatBytes,
  formatDate,
  formatDurationShort,
} from "../../lib/format";
import {
  useHydratedJobId,
  useJob,
  useSecrets,
  useSettings,
  useVoices,
} from "../../lib/queries";
import type { Project, VoiceGeneratePayload, VoiceJob } from "../../lib/types";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { Progress, Spinner } from "../ui/Progress";
import { Select } from "../ui/Select";
import { Segmented } from "../ui/Segmented";
import { useToast } from "../ui/toast-context";

const PROVIDER_OPTIONS = [
  { value: "gemini", label: "Gemini TTS" },
  { value: "cloud", label: "Google Cloud" },
  { value: "edge", label: "Edge TTS" },
  { value: "import", label: "Impor audio" },
];

const STYLE_OPTIONS = [
  { value: "santai", label: "Santai & akrab" },
  { value: "energik", label: "Energik" },
  { value: "meyakinkan", label: "Meyakinkan" },
  { value: "informatif", label: "Informatif" },
  { value: "tenang", label: "Tenang" },
];

const PROVIDER_LABELS: Record<string, string> = {
  gemini: "Gemini TTS",
  cloud: "Google Cloud TTS",
  edge: "Edge TTS",
  import: "Impor audio",
};

const isActive = (job: VoiceJob | undefined) =>
  job?.status === "running" || job?.status === "queued";

export const VoiceStep = ({
  project,
  onPrev,
  onNext,
}: {
  project: Project;
  onPrev: () => void;
  onNext: () => void;
}) => {
  const notify = useToast();
  const queryClient = useQueryClient();
  const settings = useSettings();
  const secrets = useSecrets();

  const script = project.script;
  const scriptText = script?.text ?? "";
  const hasScript = scriptText.trim() !== "";

  const [providerOverride, setProviderOverride] = useState<string | null>(null);
  const provider =
    providerOverride ?? settings.data?.ttsProvider ?? project.voice?.provider ?? "gemini";

  const [language, setLanguage] = useState<"id" | "en">(
    script?.language ?? (project.voice?.language === "en" ? "en" : "id"),
  );
  const [style, setStyle] = useState(project.voice?.style ?? "santai");
  const [selectedVoice, setSelectedVoice] = useState(project.voice?.voiceName ?? "");

  // Pulihkan VO/pratinjau yang masih berjalan atau terakhir gagal setelah reload.
  const [jobId, setJobId] = useHydratedJobId(project.id, "tts");
  const [previewJobId, setPreviewJobId] = useHydratedJobId(
    project.id,
    "voice_preview",
    true,
  );
  const [starting, setStarting] = useState(false);
  const [startingPreview, setStartingPreview] = useState(false);
  const [previewingVoice, setPreviewingVoice] = useState<string | null>(null);
  const [requestedPreviewVoice, setRequestedPreviewVoice] = useState<string | null>(null);
  const [requestedPreviewJobId, setRequestedPreviewJobId] = useState<string | null>(null);
  const [playingVoice, setPlayingVoice] = useState<string | null>(null);
  const [readyPreview, setReadyPreview] = useState<{ voiceId: string; url: string } | null>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const voAudioRef = useRef<HTMLAudioElement>(null);
  const [nowMs, setNowMs] = useState(0);
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importProgress, setImportProgress] = useState<number | null>(null);
  const importInputRef = useRef<HTMLInputElement>(null);

  const voicesQuery = useVoices(provider, language);
  const voices = voicesQuery.data?.voices ?? [];
  const jobQuery = useJob(jobId);
  const previewJobQuery = useJob(previewJobId);
  const job = jobQuery.data;
  const previewJob = previewJobQuery.data;
  const busy = isActive(job) || isActive(previewJob) || starting || startingPreview;

  const stopPreviewPlayback = () => {
    const audio = previewAudioRef.current;
    if (audio) {
      audio.pause();
      audio.currentTime = 0;
    }
    setPlayingVoice(null);
  };

  const clearPreviewPlayback = () => {
    stopPreviewPlayback();
    setReadyPreview(null);
    setRequestedPreviewVoice(null);
    setRequestedPreviewJobId(null);
  };

  const playPreview = async (voiceId: string, url: string) => {
    let audio = previewAudioRef.current;
    if (!audio) {
      audio = new Audio();
      previewAudioRef.current = audio;
    }
    audio.src = url;
    audio.onended = () => setPlayingVoice(null);
    setReadyPreview({ voiceId, url });
    try {
      await audio.play();
      setPlayingVoice(voiceId);
    } catch {
      // Autoplay ditolak browser: baris tetap "siap putar", satu klik lagi langsung memutar.
      setPlayingVoice(null);
    }
  };

  useEffect(() => () => {
    previewAudioRef.current?.pause();
  }, []);

  useEffect(() => {
    if (voices.length === 0) return;
    const exists = voices.some((voice) => voice.id === selectedVoice);
    if (!exists) {
      const preferred =
        provider === "edge"
          ? voices.find((voice) => voice.id.includes("Gadis"))
          : undefined;
      setSelectedVoice((preferred ?? voices[0]).id);
    }
  }, [voices, selectedVoice, provider]);

  const notifiedJobsRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (!job || notifiedJobsRef.current.has(job.id)) return;
    if (job.status === "succeeded") {
      notifiedJobsRef.current.add(job.id);
      notify("Voiceover berhasil dibuat.", "success");
      void queryClient.invalidateQueries({ queryKey: ["projects"] });
      void queryClient.invalidateQueries({ queryKey: ["projects", project.id] });
    } else if (job.status === "failed" || job.status === "cancelled") {
      notifiedJobsRef.current.add(job.id);
      void queryClient.invalidateQueries({ queryKey: ["projects", project.id] });
    }
  }, [job, notify, project.id, queryClient]);

  const secretFor = (name: string) =>
    secrets.data?.find((item) => item.provider === name);
  const isImportProvider = provider === "import";
  const providerKeyName =
    provider === "gemini"
      ? "gemini"
      : provider === "cloud"
        ? "google_cloud"
        : null;
  const missingKey =
    providerKeyName !== null &&
    secrets.data !== undefined &&
    !secretFor(providerKeyName)?.hasKey;

  const payload = (): VoiceGeneratePayload => ({
    provider,
    voiceName: selectedVoice,
    language,
    style,
    // Model Gemini diatur di Pengaturan (kartu Penyedia voiceover).
    modelTier: settings.data?.geminiModel || "gemini-flash",
  });

  const changeProvider = (value: string) => {
    setProviderOverride(value);
    setSelectedVoice("");
    setActionError(null);
    clearPreviewPlayback();
    if (settings.data && settings.data.ttsProvider !== value) {
      api
        .updateSettings({ ttsProvider: value })
        .then((updated) => queryClient.setQueryData(["settings"], updated))
        .catch(() => undefined);
    }
  };

  const generate = async () => {
    setActionError(null);
    stopPreviewPlayback();
    setStarting(true);
    try {
      const created = await api.generateVoice(project.id, payload());
      setJobId(created.id);
      queryClient.setQueryData(["job", created.id], created);
    } catch (error) {
      setActionError(
        error instanceof ApiError
          ? error.message
          : "Voiceover gagal dimulai. Coba lagi.",
      );
    } finally {
      setStarting(false);
    }
  };

  const preview = async (voiceId: string = selectedVoice) => {
    setActionError(null);
    stopPreviewPlayback();
    setRequestedPreviewVoice(voiceId);
    setRequestedPreviewJobId(null);
    setStartingPreview(true);
    setPreviewingVoice(voiceId);
    try {
      const created = await api.previewVoice(project.id, {
        ...payload(),
        voiceName: voiceId,
      });
      setPreviewJobId(created.id);
      setRequestedPreviewJobId(created.id);
      queryClient.setQueryData(["job", created.id], created);
    } catch (error) {
      setRequestedPreviewVoice(null);
      setRequestedPreviewJobId(null);
      setActionError(
        error instanceof ApiError
          ? error.message
          : "Contoh suara gagal dimulai. Coba lagi.",
      );
    } finally {
      setStartingPreview(false);
      setPreviewingVoice(null);
    }
  };

  const togglePreview = (voiceId: string) => {
    if (playingVoice === voiceId) {
      stopPreviewPlayback();
      return;
    }
    if (readyPreview?.voiceId === voiceId) {
      void playPreview(voiceId, readyPreview.url);
      return;
    }
    setSelectedVoice(voiceId);
    void preview(voiceId);
  };

  const cancel = async (targetJobId: string | null) => {
    if (!targetJobId) return;
    try {
      const updated = await api.cancelJob(targetJobId);
      queryClient.setQueryData(["job", targetJobId], updated);
    } catch (error) {
      notify(
        error instanceof ApiError ? error.message : "Pembatalan gagal dikirim.",
        "error",
      );
    }
  };

  const doImport = async () => {
    if (!importFile) return;
    setActionError(null);
    setImportProgress(0);
    try {
      const updated = await api.importVoice(project.id, importFile, setImportProgress);
      queryClient.setQueryData(["projects", project.id], updated);
      void queryClient.invalidateQueries({ queryKey: ["projects"] });
      setImportFile(null);
      if (importInputRef.current) importInputRef.current.value = "";
      notify("Audio VO berhasil diimpor dan disiapkan.", "success");
    } catch (error) {
      setActionError(
        error instanceof ApiError
          ? error.message
          : "Audio gagal diimpor. Pilih file MP3/WAV yang valid.",
      );
    } finally {
      setImportProgress(null);
    }
  };

  const voice = project.voice;
  const previewUrl =
    previewJob?.status === "succeeded" &&
    typeof previewJob.output?.previewUrl === "string"
      ? (previewJob.output.previewUrl as string)
      : null;

  // Contoh suara yang baru selesai dibuat langsung diputar dari baris dropdown-nya.
  useEffect(() => {
    if (!requestedPreviewVoice || !requestedPreviewJobId) return;
    if (previewJob?.id !== requestedPreviewJobId) return;
    if (previewJob?.status === "succeeded" && previewUrl) {
      const voiceId = requestedPreviewVoice;
      setRequestedPreviewVoice(null);
      setRequestedPreviewJobId(null);
      void playPreview(voiceId, previewUrl);
    } else if (
      previewJob?.status === "failed" ||
      previewJob?.status === "cancelled"
    ) {
      setRequestedPreviewVoice(null);
      setRequestedPreviewJobId(null);
    }
  }, [previewJob, previewUrl, requestedPreviewVoice, requestedPreviewJobId]);

  const jobPanel = (current: VoiceJob | undefined, onCancel: () => void) =>
    isActive(current) ? (
      <div className="job-panel" role="status">
        <div className="job-panel-head">
          <span>
            <LoaderCircle size={14} className="spin" /> {current?.stage ?? "Memproses…"}
          </span>
          <Button variant="quiet" size="sm" onClick={onCancel}>
            Batalkan
          </Button>
        </div>
        <Progress value={undefined} label={current?.stage ?? "Memproses"} />
        <p className="status-caption">
          {current?.message ?? "Tunggu sebentar, proses berjalan di komputermu."}{" "}
          Kamu dapat membatalkan kapan saja; naskah dan video tidak akan hilang.
        </p>
      </div>
    ) : null;

  return (
    <div className="stage">
      <div className="card-head">
        <div>
          <h2>3. Voiceover &amp; caption</h2>
          <p>
            Buat suara narasi dari naskahmu. Caption dibuat lokal dengan Whisper
            di tahap berikutnya setelah VO siap.
          </p>
        </div>
        <Badge tone="ok" dot>
          Whisper · Lokal nanti
        </Badge>
      </div>

      {!hasScript ? (
        <div className="stage-placeholder">
          <div className="placeholder-icon">
            <Sparkles size={24} />
          </div>
          <h3>Naskah masih kosong</h3>
          <p>
            Isi naskah dulu di tahap 2. Voiceover dibuat dari teks naskah yang sedang
            aktif, jadi pastikan tulisannya sudah final.
          </p>
          <Button variant="primary" onClick={onPrev} icon={<ArrowLeft size={14} />}>
            Ke tahap Naskah
          </Button>
        </div>
      ) : (
        <>
          <div className="script-summary">
            <div className="script-summary-text">
              <b>Naskah aktif</b>
              <p>{scriptText}</p>
            </div>
            <div className="script-summary-meta">
              <span className="mono">{countWords(scriptText)} kata</span>
              <Button variant="quiet" size="sm" onClick={onPrev}>
                Ubah naskah
              </Button>
            </div>
          </div>

          <div className="provider-voice-row">
            <div>
              <span className="section-label">Penyedia suara</span>
              <Segmented
                value={provider}
                options={PROVIDER_OPTIONS}
                onChange={changeProvider}
                ariaLabel="Penyedia suara"
              />
            </div>
            {!isImportProvider && (
              <div className="provider-voice-select">
                <span className="section-label">Pilih suara</span>

                {voicesQuery.isLoading ? (
                <Spinner label="Memuat daftar suara…" />
              ) : voicesQuery.isError ? (
                <div className="inline-alert" role="alert">
                  <AlertCircle size={15} />
                  <span>
                    {voicesQuery.error instanceof ApiError
                      ? voicesQuery.error.message
                      : "Daftar suara gagal dimuat. Periksa koneksi, lalu coba lagi."}
                  </span>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => void voicesQuery.refetch()}
                  >
                    Coba lagi
                  </Button>
                </div>
              ) : (
                <>
                  <Select
                    ariaLabel="Pilih suara"
                    value={selectedVoice}
                    options={voices.map((voiceInfo) => ({
                      value: voiceInfo.id,
                      label: voiceInfo.name,
                      description: voiceInfo.description ?? voiceInfo.id,
                    }))}
                    onChange={setSelectedVoice}
                    placeholder="Pilih suara…"
                    searchPlaceholder="Cari suara…"
                    searchLabel="Cari suara"
                    emptyText="Tidak ada suara yang cocok dengan pencarianmu."
                    onPreview={togglePreview}
                    previewLabel={(option) =>
                      `Putar contoh suara ${option.label}`
                    }
                    previewDisabled={busy || Boolean(missingKey)}
                    previewBusyValue={
                      previewingVoice ??
                      (isActive(previewJob) ? requestedPreviewVoice : null)
                    }
                    playingValue={playingVoice}
                    readyValue={readyPreview?.voiceId ?? null}
                    onStopPreview={stopPreviewPlayback}
                  />
                  {voicesQuery.data?.meta.warning && (
                    <p className="hint">{voicesQuery.data.meta.warning}</p>
                  )}
                </>
              )}
              </div>
            )}
          </div>

          <div className="voice-options-row">
            <div>
              <span className="section-label">Bahasa suara</span>
              <Segmented
                value={language}
                options={[
                  { value: "id", label: "Indonesia" },
                  { value: "en", label: "English" },
                ]}
                onChange={(value) => {
                  setLanguage(value as "id" | "en");
                  setSelectedVoice("");
                  clearPreviewPlayback();
                }}
                ariaLabel="Bahasa suara"
              />
            </div>
            <div>
              <span className="section-label">Gaya penyampaian</span>
              <Segmented
                value={style}
                options={STYLE_OPTIONS}
                onChange={setStyle}
                ariaLabel="Gaya penyampaian"
              />
            </div>
          </div>

          {jobPanel(previewJob, () => void cancel(previewJobId))}

          {isImportProvider && (
            <div className="import-box">
              <input
                ref={importInputRef}
                type="file"
                accept="audio/*,.mp3,.wav,.m4a,.ogg,.opus,.flac"
                hidden
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) {
                    setImportFile(file);
                    setActionError(null);
                  }
                }}
              />
              <div className="import-box-icon">
                <FileAudio size={20} />
              </div>
              <div className="import-box-text">
                <b>Impor rekaman VO sendiri</b>
                <p>
                  MP3, WAV, M4A, OGG, OPUS, atau FLAC. Audio disiapkan menjadi
                  WAV mono 48 kHz di folder proyek, maksimal 3 menit.
                </p>
                {importFile && (
                  <p className="mono">
                    {importFile.name} · {formatBytes(importFile.size)}
                  </p>
                )}
              </div>
              <div className="import-box-actions">
                <Button
                  variant="secondary"
                  onClick={() => importInputRef.current?.click()}
                  disabled={importProgress !== null}
                  icon={<Upload size={14} />}
                >
                  Pilih audio
                </Button>
                <Button
                  variant="primary"
                  onClick={() => void doImport()}
                  disabled={!importFile || importProgress !== null}
                  loading={importProgress !== null}
                >
                  {importProgress !== null
                    ? `Menyiapkan… ${importProgress}%`
                    : "Impor & siapkan VO"}
                </Button>
              </div>
              {importProgress !== null && (
                <Progress value={importProgress} label="Progres impor audio" />
              )}
            </div>
          )}

          {missingKey && (
            <div className="inline-alert" role="alert">
              <AlertCircle size={15} />
              <span>
                API key {PROVIDER_LABELS[provider]} belum diisi. Isi dulu di
                Pengaturan agar voiceover bisa dibuat.
              </span>
              <Link className="btn btn-secondary btn-sm" to="/settings">
                Buka Pengaturan
              </Link>
            </div>
          )}

          {actionError && (
            <div className="inline-alert" role="alert">
              <AlertCircle size={15} />
              <span>{actionError}</span>
            </div>
          )}

          {job?.status === "failed" && job.error && (
            <div className="inline-alert" role="alert">
              <AlertCircle size={15} />
              <span>{job.error}</span>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void generate()}
                disabled={busy || Boolean(missingKey)}
                icon={<RefreshCw size={13} />}
              >
                Coba lagi
              </Button>
            </div>
          )}
          {job?.status === "cancelled" && (
            <div className="callout">
              Pembuatan voiceover dibatalkan. Naskah dan video tetap aman — tekan
              tombol buat voiceover kapan saja kamu siap.
            </div>
          )}

          {jobPanel(job, () => void cancel(jobId))}

          {voice?.audioUrl ? (
            <div className="current-vo">
              <div className="current-vo-head">
                <Badge tone="ok" dot>
                  Voiceover siap
                </Badge>
                <span className="hint">
                  {PROVIDER_LABELS[voice.provider] ?? voice.provider} ·{" "}
                  {voice.voiceName}
                  {voice.durationMs
                    ? ` · ${formatDurationShort(voice.durationMs)}`
                    : ""}
                  {voice.generatedAt ? ` · ${formatDate(voice.generatedAt)}` : ""}
                </span>
              </div>
              <audio
                ref={voAudioRef}
                controls
                src={voice.audioUrl}
                preload="metadata"
                onTimeUpdate={(event) =>
                  setNowMs(event.currentTarget.currentTime * 1000)
                }
                onPlay={(event) =>
                  setNowMs(event.currentTarget.currentTime * 1000)
                }
              />
              <p className="hint">
                Mengubah naskah atau membuat VO baru akan mengganti audio ini dan
                menandai caption lama perlu dibuat ulang.
              </p>
            </div>
          ) : (
            !isActive(job) && (
              <div className="callout">
                Belum ada voiceover. Setelah dibuat, kamu bisa memutarnya di sini
                sebelum lanjut ke caption.
              </div>
            )
          )}

          <CaptionPanel
            key={project.captions?.generatedAt ?? "no-captions"}
            project={project}
            nowMs={nowMs}
            jobActive={busy}
            onSeek={(ms) => {
              const audio = voAudioRef.current;
              if (!audio) return;
              audio.currentTime = ms / 1000;
              setNowMs(ms);
              void audio.play().catch(() => undefined);
            }}
          />

          <div className="callout">
            Teks naskah dikirim ke penyedia suara yang kamu pilih. Video dan audio
            sumber tidak pernah dikirim ke layanan AI.
          </div>

          <div className="footer-actions">
            <Button variant="quiet" onClick={onPrev} icon={<ArrowLeft size={14} />}>
              Naskah
            </Button>
            <span className="footnote">
              Caption dibuat otomatis dari VO final di perangkat ini.
            </span>
            <div className="footer-action-group">
              {!isImportProvider && !isActive(job) && (
                <Button
                  variant="primary"
                  loading={starting}
                  disabled={busy || Boolean(missingKey) || !selectedVoice}
                  onClick={() => void generate()}
                  icon={<Sparkles size={14} />}
                >
                  {voice?.audioUrl ? "Buat ulang voiceover" : "Buat voiceover"}
                </Button>
              )}
              <Button
                variant={isImportProvider ? "primary" : "secondary"}
                disabled={!voice?.audioUrl || busy}
                onClick={onNext}
                icon={<ArrowRight size={14} />}
              >
                Selanjutnya: Editor
              </Button>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
