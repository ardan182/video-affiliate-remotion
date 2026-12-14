import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Player, type PlayerRef } from "@remotion/player";
import {
  AlertCircle,
  ArrowLeft,
  Check,
  Clapperboard,
  Download,
  FolderOpen,
  LoaderCircle,
  Music,
  Play,
  Plus,
  RefreshCw,
  Trash2,
  Upload,
} from "lucide-react";
import { api, ApiError } from "../../lib/api";
import {
  formatBytes,
  formatClock,
  formatDate,
  formatDurationShort,
} from "../../lib/format";
import {
  useCustomPresets,
  useHydratedJobId,
  useJob,
  useRenderPreflight,
} from "../../lib/queries";
import type { EditorConfig, Project } from "../../lib/types";
import { AffiliateVideo } from "../../remotion/AffiliateVideo";
import {
  PRESETS,
  buildDefaultEditorConfig,
  type PresetDefinition,
} from "../../remotion/presets/presets";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { Field, Input } from "../ui/Field";
import { ConfirmDialog, Modal } from "../ui/Modal";
import { Progress } from "../ui/Progress";
import { Segmented } from "../ui/Segmented";
import { Switch } from "../ui/Switch";
import { useToast } from "../ui/toast-context";

const FPS = 30;

const mergeWithDefaults = (saved: EditorConfig | null): EditorConfig => {
  const base = buildDefaultEditorConfig("clean-bold");
  if (!saved) return base;
  return {
    ...base,
    ...saved,
    video: { ...base.video, ...(saved.video ?? {}) },
    captions: { ...base.captions, ...(saved.captions ?? {}) },
    cta: { ...base.cta, ...(saved.cta ?? {}) },
    watermark: { ...base.watermark, ...(saved.watermark ?? {}) },
    audio: { ...base.audio, ...(saved.audio ?? {}) },
    effects: {
      ...base.effects,
      ...(saved.effects ?? {}),
      intro: { ...base.effects.intro, ...(saved.effects?.intro ?? {}) },
      outro: { ...base.effects.outro, ...(saved.effects?.outro ?? {}) },
    },
  };
};

const toPayload = (editor: EditorConfig): EditorConfig => ({
  ...editor,
  watermark: { ...editor.watermark, imageSrc: undefined },
});

const outputDims = (editor: EditorConfig) => {
  if (editor.ratio === "16:9") {
    return editor.resolution === "1080p"
      ? { width: 1920, height: 1080 }
      : { width: 1280, height: 720 };
  }
  return editor.resolution === "1080p"
    ? { width: 1080, height: 1920 }
    : { width: 720, height: 1280 };
};

const PRESET_GRADIENTS: Record<string, string> = {
  "clean-bold": "linear-gradient(145deg,#e6d4bd,#9d7c67 57%,#473d3a)",
  "karaoke-highlight": "linear-gradient(140deg,#292e32,#4e554b 54%,#181c1f)",
  "neon-promo": "linear-gradient(145deg,#f08491,#a33262 50%,#22243a)",
  "minimal-product": "linear-gradient(145deg,#d9e2d4,#aab99c 52%,#596b52)",
  custom: "linear-gradient(145deg,#f3efe8,#d9c9a8 55%,#8a7a5c)",
};

const CTA_SUGGESTIONS = [
  "Cek keranjang kuning",
  "Promo terbatas",
  "Diskon hari ini",
  "Lihat produk",
];

const SliderRow = ({
  label,
  value,
  min,
  max,
  step = 1,
  display,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  display: string;
  onChange: (value: number) => void;
}) => (
  <div className="slider-row">
    <label>{label}</label>
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      aria-label={label}
      onChange={(event) => onChange(Number(event.target.value))}
    />
    <span className="mono slider-value">{display}</span>
  </div>
);

const ColorRow = ({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) => {
  const isHex = /^#[0-9a-fA-F]{6}$/.test(value);
  return (
    <div className="color-row">
      <label>{label}</label>
      <input
        type="color"
        value={isHex ? value : "#000000"}
        aria-label={label}
        onChange={(event) => onChange(event.target.value)}
      />
      <span className="mono color-value">{value}</span>
    </div>
  );
};

const ToggleRow = ({
  title,
  description,
  checked,
  onChange,
  children,
}: {
  title: string;
  description?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  children?: React.ReactNode;
}) => (
  <div className="toggle-row">
    <div>
      <b>{title}</b>
      {description && <small>{description}</small>}
      {children}
    </div>
    <Switch checked={checked} onChange={onChange} label={title} />
  </div>
);

type ConfirmKind = "music" | "watermark" | "preset" | null;

export const EditorStep = ({
  project,
  onPrev,
}: {
  project: Project;
  onPrev: () => void;
}) => {
  const notify = useToast();
  const queryClient = useQueryClient();
  const customPresets = useCustomPresets();

  const [editor, setEditor] = useState<EditorConfig>(() =>
    mergeWithDefaults(project.editor),
  );
  const [wmMode, setWmMode] = useState<"text" | "logo">(() =>
    project.editor?.watermark.imageSrc ? "logo" : "text",
  );

  const initialPayloadJson = JSON.stringify(toPayload(mergeWithDefaults(project.editor)));
  const [savedJson, setSavedJson] = useState(initialPayloadJson);
  const savedJsonRef = useRef(initialPayloadJson);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const saveChainRef = useRef<Promise<unknown>>(Promise.resolve());

  const [nowMs, setNowMs] = useState(0);
  const playerRef = useRef<PlayerRef>(null);

  const [presetDialogOpen, setPresetDialogOpen] = useState(false);
  const [newPresetName, setNewPresetName] = useState("");
  const [savingPreset, setSavingPreset] = useState(false);
  const [confirmKind, setConfirmKind] = useState<ConfirmKind>(null);
  const [busyUpload, setBusyUpload] = useState<string | null>(null);
  const [renderDialogOpen, setRenderDialogOpen] = useState(false);
  // Pulihkan render yang masih berjalan / terakhir gagal setelah reload.
  const [renderJobId, setRenderJobId] = useHydratedJobId(project.id, "render");
  const [startingRender, setStartingRender] = useState(false);
  const [renderError, setRenderError] = useState<string | null>(null);

  const renderJobQuery = useJob(renderJobId);
  const renderJob = renderJobQuery.data;
  const renderActive =
    renderJob?.status === "running" || renderJob?.status === "queued";
  const preflightQuery = useRenderPreflight(
    project.id,
    editor.ratio,
    editor.resolution,
    renderDialogOpen,
  );
  const preflight = preflightQuery.data;
  const notifiedRenderRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!renderJob || notifiedRenderRef.current.has(renderJob.id)) return;
    if (renderJob.status === "succeeded") {
      notifiedRenderRef.current.add(renderJob.id);
      notify("Render selesai. MP4 dan SRT siap di folder proyek.", "success");
      void queryClient.invalidateQueries({ queryKey: ["projects"] });
      void queryClient.invalidateQueries({ queryKey: ["projects", project.id] });
    } else if (renderJob.status === "failed" || renderJob.status === "cancelled") {
      notifiedRenderRef.current.add(renderJob.id);
      void queryClient.invalidateQueries({ queryKey: ["projects", project.id] });
    }
  }, [renderJob, notify, project.id, queryClient]);

  const musicInputRef = useRef<HTMLInputElement>(null);
  const watermarkInputRef = useRef<HTMLInputElement>(null);

  const payloadJson = JSON.stringify(toPayload(editor));
  const dirty = payloadJson !== savedJson;

  const doSave = async (snapshotJson: string): Promise<boolean> => {
    if (snapshotJson === savedJsonRef.current) return true;
    setSaving(true);
    try {
      const updated = await api.updateEditor(
        project.id,
        JSON.parse(snapshotJson) as EditorConfig,
      );
      savedJsonRef.current = snapshotJson;
      setSavedJson(snapshotJson);
      setSaveError(null);
      queryClient.setQueryData(["projects", project.id], updated);
      void queryClient.invalidateQueries({ queryKey: ["projects"] });
      return true;
    } catch (error) {
      setSaveError(
        error instanceof ApiError
          ? error.message
          : "Konfigurasi editor gagal disimpan. Coba simpan lagi.",
      );
      return false;
    } finally {
      setSaving(false);
    }
  };

  const enqueueSave = (snapshotJson: string): Promise<boolean> => {
    const task = saveChainRef.current.then(() => doSave(snapshotJson));
    saveChainRef.current = task.then(
      () => undefined,
      () => undefined,
    );
    return task;
  };

  const startRenderFlow = async () => {
    setRenderError(null);
    setStartingRender(true);
    try {
      const flushed = await enqueueSave(JSON.stringify(toPayload(editor)));
      if (!flushed) {
        setRenderError("Konfigurasi editor belum tersimpan. Coba lagi sebentar.");
        return;
      }
      const created = await api.startRender(project.id, editor);
      setRenderJobId(created.id);
      queryClient.setQueryData(["job", created.id], created);
      setRenderDialogOpen(false);
    } catch (error) {
      setRenderError(
        error instanceof ApiError
          ? error.message
          : "Render gagal dimulai. Coba lagi.",
      );
    } finally {
      setStartingRender(false);
    }
  };

  const cancelRender = async () => {
    if (!renderJobId) return;
    try {
      const updated = await api.cancelJob(renderJobId);
      queryClient.setQueryData(["job", renderJobId], updated);
    } catch (error) {
      notify(
        error instanceof ApiError ? error.message : "Pembatalan gagal dikirim.",
        "error",
      );
    }
  };

  useEffect(() => {
    if (payloadJson === savedJsonRef.current) return;
    const timer = window.setTimeout(() => {
      void enqueueSave(payloadJson);
    }, 700);
    return () => window.clearTimeout(timer);
    // enqueueSave sengaja dikecualikan: snapshot JSON adalah sumber kebenaran.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [payloadJson]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      const player = playerRef.current;
      if (player) {
        setNowMs((player.getCurrentFrame() / FPS) * 1000);
      }
    }, 120);
    return () => window.clearInterval(timer);
  }, []);

  const update = (patch: Partial<EditorConfig>) =>
    setEditor((current) => ({ ...current, ...patch }));

  const updateEffects = (patch: Partial<EditorConfig["effects"]>) =>
    update({ effects: { ...editor.effects, ...patch } });

  const applySystemPreset = (preset: PresetDefinition) => {
    setEditor((current) => ({
      ...current,
      presetId: preset.id,
      captions: { ...preset.caption },
      cta: { ...preset.cta },
      watermark: {
        ...preset.watermark,
        imageSrc: wmMode === "logo" ? current.watermark.imageSrc : undefined,
      },
      effects: {
        ...preset.effects,
        intro: { ...preset.effects.intro },
        outro: { ...preset.effects.outro },
      },
    }));
    notify(`Preset ${preset.name} diterapkan ke preview.`, "success");
  };

  const applyCustomPreset = (presetId: string) => {
    const custom = customPresets.data?.find((item) => item.id === presetId);
    if (!custom) return;
    const merged = mergeWithDefaults(custom.config);
    setEditor((current) => ({
      ...merged,
      watermark: {
        ...merged.watermark,
        imageSrc:
          wmMode === "logo" ? current.watermark.imageSrc : merged.watermark.imageSrc,
      },
    }));
    notify(`Preset ${custom.name} diterapkan ke preview.`, "success");
  };

  const saveCustomPreset = async () => {
    const name = newPresetName.trim();
    if (!name) return;
    setSavingPreset(true);
    try {
      const created = await api.createCustomPreset(name, editor);
      void queryClient.invalidateQueries({ queryKey: ["custom-presets"] });
      setEditor((current) => ({ ...current, presetId: created.id }));
      setNewPresetName("");
      setPresetDialogOpen(false);
      notify(`Preset “${name}” disimpan.`, "success");
    } catch (error) {
      notify(
        error instanceof ApiError ? error.message : "Preset gagal disimpan.",
        "error",
      );
    } finally {
      setSavingPreset(false);
    }
  };

  const handleConfirm = async () => {
    try {
      if (confirmKind === "music") {
        const updated = await api.deleteMusic(project.id);
        queryClient.setQueryData(["projects", project.id], updated);
        notify("Musik dihapus dari proyek.", "success");
      } else if (confirmKind === "watermark") {
        const updated = await api.deleteWatermarkImage(project.id);
        queryClient.setQueryData(["projects", project.id], updated);
        setEditor((current) => ({
          ...current,
          watermark: { ...current.watermark, imageSrc: undefined },
        }));
        setWmMode("text");
        notify("Logo watermark dihapus.", "success");
      } else if (confirmKind === "preset") {
        const presetId = editor.presetId;
        await api.deleteCustomPreset(presetId);
        void queryClient.invalidateQueries({ queryKey: ["custom-presets"] });
        setEditor((current) => ({ ...current, presetId: "clean-bold" }));
        notify("Preset kustom dihapus.", "success");
      }
    } catch (error) {
      notify(
        error instanceof ApiError ? error.message : "Tindakan gagal dilakukan.",
        "error",
      );
    } finally {
      setConfirmKind(null);
    }
  };

  const uploadMusic = async (file: File) => {
    setBusyUpload("music");
    try {
      const updated = await api.uploadMusic(project.id, file);
      queryClient.setQueryData(["projects", project.id], updated);
      notify("Musik berhasil ditambahkan ke proyek.", "success");
    } catch (error) {
      notify(
        error instanceof ApiError ? error.message : "Musik gagal diunggah.",
        "error",
      );
    } finally {
      setBusyUpload(null);
    }
  };

  const uploadWatermark = async (file: File) => {
    setBusyUpload("watermark");
    try {
      const updated = await api.uploadWatermarkImage(project.id, file);
      queryClient.setQueryData(["projects", project.id], updated);
      void queryClient.invalidateQueries({ queryKey: ["projects"] });
      const imageSrc = updated.editor?.watermark.imageSrc;
      setEditor((current) => ({
        ...current,
        watermark: { ...current.watermark, imageSrc },
      }));
      setWmMode("logo");
      notify("Logo watermark berhasil dipasang.", "success");
    } catch (error) {
      notify(
        error instanceof ApiError ? error.message : "Logo gagal diunggah.",
        "error",
      );
    } finally {
      setBusyUpload(null);
    }
  };

  const video = project.video;
  const voice = project.voice;
  const canPreview = Boolean(video?.sourceUrl && voice?.audioUrl);
  const durationMs =
    voice?.durationMs ?? project.captions?.durationMs ?? video?.durationMs ?? 0;
  const sourceDurationMs = video?.durationMs ?? durationMs;
  const dims = outputDims(editor);
  const durationFrames = Math.max(1, Math.round((durationMs / 1000) * FPS));
  const presetNameForSummary =
    PRESETS.find((preset) => preset.id === editor.presetId)?.name ??
    customPresets.data?.find((preset) => preset.id === editor.presetId)?.name ??
    "Kustom";
  const latestRender = project.renders[project.renders.length - 1];

  const seekToMs = (ms: number) => {
    const frame = Math.max(0, Math.round((ms / 1000) * FPS));
    playerRef.current?.seekTo(frame);
    setNowMs(frame * (1000 / FPS));
  };

  const sampleWords = (project.captions?.cues[0]?.wordIndexes ?? [])
    .map((index) => project.captions?.words[index]?.text)
    .filter((token): token is string => Boolean(token))
    .slice(0, 4);
  const sampleTokens =
    sampleWords.length >= 2
      ? sampleWords
      : ["Kata", "aktif", "disorot", "di sini"];

  const renderPresetArt = (caption: EditorConfig["captions"], gradient: string) => (
    <div
      className="preset-art"
      style={{
        backgroundImage: video?.posterUrl ? `url(${video.posterUrl})` : gradient,
        backgroundSize: "cover",
        backgroundPosition: "center",
      }}
    >
      <div className="preset-art-shade" />
      <p className="preset-art-caption">
        {sampleTokens.map((token, index) => (
          <span
            key={`${token}-${index}`}
            style={
              index === 1
                ? {
                    background: caption.highlightColor,
                    color: caption.highlightTextColor,
                  }
                : undefined
            }
          >
            {caption.uppercase ? token.toUpperCase() : token}
          </span>
        ))}
      </p>
    </div>
  );

  if (!video || !voice) {
    return (
      <div className="stage">
        <div className="card-head">
          <div>
            <h2>4. Editor video</h2>
            <p>Atur preset dan elemen promosi. Preview mengikuti hasil render.</p>
          </div>
          <Badge tone="warn">Belum siap</Badge>
        </div>
        <div className="stage-placeholder">
          <div className="placeholder-icon">
            <Clapperboard size={24} />
          </div>
          <h3>Editor butuh video dan voiceover</h3>
          <p>
            Preview memakai footage, VO, dan caption yang sama dengan hasil render.
            {!video ? " Pilih video dulu di tahap 1." : " Buat voiceover dulu di tahap 3."}
          </p>
          <Button variant="quiet" onClick={onPrev} icon={<ArrowLeft size={14} />}>
            Kembali ke VO &amp; Caption
          </Button>
        </div>
      </div>
    );
  }

  const saveBadge = saving ? (
    <Badge tone="info">
      <LoaderCircle size={10} className="spin" /> Menyimpan…
    </Badge>
  ) : saveError ? (
    <Badge tone="bad" dot>
      Gagal menyimpan
    </Badge>
  ) : dirty ? (
    <Badge tone="warn" dot>
      Belum tersimpan
    </Badge>
  ) : (
    <Badge tone="ok" dot>
      <Check size={10} /> Tersimpan otomatis
    </Badge>
  );

  const captionBgMode = editor.captions.background === "transparent" ? "transparent" : "dark";

  const tracks = [
    {
      label: "VIDEO",
      segments: [
        {
          left: 0,
          width: durationMs
            ? Math.min(100, (sourceDurationMs / durationMs) * 100)
            : 100,
          className: "track-video",
          title: `Video sumber ${formatDurationShort(sourceDurationMs)}`,
        },
      ],
    },
    {
      label: "VO",
      segments: [{ left: 0, width: 100, className: "track-voice", title: "Voiceover" }],
    },
    {
      label: "CAPTION",
      segments: (project.captions?.cues ?? []).map((cue) => ({
        left: durationMs ? (cue.startMs / durationMs) * 100 : 0,
        width: durationMs ? Math.max(1.2, ((cue.endMs - cue.startMs) / durationMs) * 100) : 0,
        className: "track-caption",
        title: cue.text,
      })),
    },
    ...(project.music
      ? [
          {
            label: "MUSIK",
            segments: [
              { left: 0, width: 100, className: "track-music", title: project.music.filename },
            ],
          },
        ]
      : []),
    {
      label: "OVERLAY",
      segments: [
        ...(editor.effects.intro.enabled && durationMs
          ? [
              {
                left: 0,
                width: Math.min(
                  100,
                  Math.max(1.2, (editor.effects.intro.durationMs / durationMs) * 100),
                ),
                className: "track-intro",
                title: `Intro: ${editor.effects.intro.text || "Selamat datang"}`,
              },
            ]
          : []),
        ...(editor.effects.outro.enabled && durationMs
          ? [
              {
                left: Math.max(
                  0,
                  100 - (editor.effects.outro.durationMs / durationMs) * 100,
                ),
                width: Math.min(
                  100,
                  Math.max(1.2, (editor.effects.outro.durationMs / durationMs) * 100),
                ),
                className: "track-outro",
                title: `Outro: ${editor.effects.outro.text || editor.cta.text || "Terima kasih"}`,
              },
            ]
          : []),
        ...(editor.watermark.enabled
          ? [{ left: 0, width: 100, className: "track-watermark", title: "Watermark" }]
          : []),
        ...(editor.cta.enabled && durationMs
          ? [
              {
                left: Math.max(0, ((durationMs - editor.cta.showLastMs) / durationMs) * 100),
                width: Math.min(100, (editor.cta.showLastMs / durationMs) * 100),
                className: "track-cta",
                title: `CTA: ${editor.cta.text}`,
              },
            ]
          : []),
      ],
    },
  ];

  return (
    <div className="stage editor-stage">
      <div className="card-head">
        <div>
          <h2>4. Editor video</h2>
          <p>
            Atur preset dan elemen promosi. Preview memakai komposisi yang sama
            dengan render final — tanpa membuat ulang VO atau caption.
          </p>
        </div>
        {saveBadge}
      </div>

      <div className="editor-layout">
        <div className="editor-inspector">
          <span className="section-label">Preset komposisi</span>
          <div className="preset-grid">
            {PRESETS.map((preset) => {
              const selected = editor.presetId === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  className={`preset-card ${selected ? "is-selected" : ""}`}
                  aria-pressed={selected}
                  onClick={() => applySystemPreset(preset)}
                >
                  {renderPresetArt(preset.caption, PRESET_GRADIENTS[preset.id] ?? PRESET_GRADIENTS.custom)}
                  <span className="preset-card-name">{preset.name}</span>
                  <span className="preset-card-desc">{preset.description}</span>
                </button>
              );
            })}
            {(customPresets.data ?? []).map((preset) => {
              const selected = editor.presetId === preset.id;
              return (
                <div
                  key={preset.id}
                  className={`preset-card ${selected ? "is-selected" : ""}`}
                >
                  <button
                    type="button"
                    className="preset-card-main"
                    aria-pressed={selected}
                    onClick={() => applyCustomPreset(preset.id)}
                  >
                    {renderPresetArt(preset.config.captions, PRESET_GRADIENTS.custom)}
                    <span className="preset-card-name">{preset.name}</span>
                    <span className="preset-card-desc">Preset kustommu</span>
                  </button>
                  <button
                    type="button"
                    className="preset-delete-btn"
                    aria-label={`Hapus preset ${preset.name}`}
                    title="Hapus preset kustom"
                    onClick={() => {
                      setEditor((current) => ({ ...current, presetId: preset.id }));
                      setConfirmKind("preset");
                    }}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              );
            })}
          </div>
          <div className="preset-actions">
            <Button
              variant="secondary"
              size="sm"
              icon={<Plus size={13} />}
              onClick={() => setPresetDialogOpen(true)}
            >
              Simpan sebagai preset kustom
            </Button>
            <span className="hint">
              Preset mengubah caption, CTA, watermark, dan efek animasi. Rasio,
              resolusi, dan audio tetap seperti pengaturanmu.
            </span>
          </div>

          <span className="section-label">Video &amp; output</span>
          <div className="inspector-panel">
            <div className="form-grid">
              <div>
                <span className="mini-label">Rasio output</span>
                <Segmented
                  value={editor.ratio}
                  ariaLabel="Rasio output"
                  options={[
                    { value: "9:16", label: "9:16 Vertikal" },
                    { value: "16:9", label: "16:9 Horizontal" },
                  ]}
                  onChange={(value) => update({ ratio: value as EditorConfig["ratio"] })}
                />
              </div>
              <div>
                <span className="mini-label">Resolusi</span>
                <Segmented
                  value={editor.resolution}
                  ariaLabel="Resolusi output"
                  options={[
                    { value: "720p", label: "720p" },
                    { value: "1080p", label: "1080p" },
                  ]}
                  onChange={(value) =>
                    update({ resolution: value as EditorConfig["resolution"] })
                  }
                />
              </div>
            </div>
            <span className="mini-label">Penyesuaian footage</span>
            <Segmented
              value={editor.video.fit}
              ariaLabel="Penyesuaian footage"
              options={[
                { value: "cover", label: "Penuhi (crop)" },
                { value: "contain", label: "Paskan" },
                { value: "blur", label: "Latar blur" },
              ]}
              onChange={(value) =>
                update({ video: { ...editor.video, fit: value as EditorConfig["video"]["fit"] } })
              }
            />
            <SliderRow
              label="Fokus horizontal"
              value={editor.video.focusX}
              min={0}
              max={100}
              display={`${editor.video.focusX}%`}
              onChange={(value) =>
                update({ video: { ...editor.video, focusX: value } })
              }
            />
            <SliderRow
              label="Fokus vertikal"
              value={editor.video.focusY}
              min={0}
              max={100}
              display={`${editor.video.focusY}%`}
              onChange={(value) =>
                update({ video: { ...editor.video, focusY: value } })
              }
            />
            <span className="mini-label">Bila VO lebih panjang dari video</span>
            <Segmented
              value={editor.video.shortVideoBehavior}
              ariaLabel="Perilaku video pendek"
              options={[
                { value: "freeze", label: "Tahan frame terakhir" },
                { value: "loop", label: "Ulangi video" },
              ]}
              onChange={(value) =>
                update({
                  video: {
                    ...editor.video,
                    shortVideoBehavior: value as EditorConfig["video"]["shortVideoBehavior"],
                  },
                })
              }
            />
            <p className="hint">
              Video {formatDurationShort(sourceDurationMs)} · VO{" "}
              {formatDurationShort(durationMs)} · hasil akhir mengikuti VO.
              {durationMs > sourceDurationMs + 50
                ? " Footage akan disesuaikan sesuai pilihan di atas."
                : " Video yang lebih panjang dipotong mengikuti VO."}
            </p>
          </div>

          <span className="section-label">Efek &amp; animasi</span>
          <div className="inspector-panel">
            <span className="mini-label">Animasi caption</span>
            <Segmented
              value={editor.effects.captionAnimation}
              ariaLabel="Animasi caption"
              options={[
                { value: "none", label: "Tanpa" },
                { value: "pop", label: "Pop" },
                { value: "slide-up", label: "Slide naik" },
                { value: "typewriter", label: "Ketik" },
                { value: "karaoke-bounce", label: "Karaoke bounce" },
              ]}
              onChange={(value) =>
                updateEffects({
                  captionAnimation: value as EditorConfig["effects"]["captionAnimation"],
                })
              }
            />
            <span className="mini-label">Animasi CTA</span>
            <Segmented
              value={editor.effects.ctaAnimation}
              ariaLabel="Animasi CTA"
              options={[
                { value: "none", label: "Tanpa" },
                { value: "pop", label: "Pop" },
                { value: "slide-up", label: "Slide naik" },
              ]}
              onChange={(value) =>
                updateEffects({
                  ctaAnimation: value as EditorConfig["effects"]["ctaAnimation"],
                })
              }
            />
            <span className="mini-label">Gerakan kamera</span>
            <Segmented
              value={editor.effects.cameraMotion}
              ariaLabel="Gerakan kamera"
              options={[
                { value: "none", label: "Diam" },
                { value: "zoom-in", label: "Zoom masuk" },
                { value: "zoom-out", label: "Zoom keluar" },
                { value: "pan-left", label: "Geser kiri" },
                { value: "pan-right", label: "Geser kanan" },
              ]}
              onChange={(value) =>
                updateEffects({
                  cameraMotion: value as EditorConfig["effects"]["cameraMotion"],
                })
              }
            />
            <SliderRow
              label="Intensitas efek"
              value={editor.effects.intensity}
              min={0}
              max={100}
              display={`${editor.effects.intensity}%`}
              onChange={(value) => updateEffects({ intensity: value })}
            />
            <ToggleRow
              title="Kartu intro"
              description="Layar pembuka di atas footage. Voiceover dan caption tidak bergeser."
              checked={editor.effects.intro.enabled}
              onChange={(checked) =>
                updateEffects({
                  intro: { ...editor.effects.intro, enabled: checked },
                })
              }
            >
              {editor.effects.intro.enabled && (
                <div className="toggle-children">
                  <Field label="Teks intro">
                    {(id) => (
                      <Input
                        id={id}
                        value={editor.effects.intro.text}
                        maxLength={80}
                        placeholder="Contoh: Serum Glow Harga Promo"
                        onChange={(event) =>
                          updateEffects({
                            intro: {
                              ...editor.effects.intro,
                              text: event.target.value,
                            },
                          })
                        }
                      />
                    )}
                  </Field>
                  <SliderRow
                    label="Durasi intro"
                    value={editor.effects.intro.durationMs / 1000}
                    min={1}
                    max={4}
                    step={0.5}
                    display={`${editor.effects.intro.durationMs / 1000} dtk`}
                    onChange={(value) =>
                      updateEffects({
                        intro: {
                          ...editor.effects.intro,
                          durationMs: Math.round(value * 1000),
                        },
                      })
                    }
                  />
                  <span className="mini-label">Transisi intro</span>
                  <Segmented
                    value={editor.effects.intro.transition}
                    ariaLabel="Transisi intro"
                    options={[
                      { value: "fade", label: "Fade" },
                      { value: "slide-left", label: "Slide kiri" },
                      { value: "slide-up", label: "Slide bawah" },
                      { value: "wipe-right", label: "Wipe kanan" },
                      { value: "flip", label: "Flip" },
                    ]}
                    onChange={(value) =>
                      updateEffects({
                        intro: {
                          ...editor.effects.intro,
                          transition: value as EditorConfig["effects"]["intro"]["transition"],
                        },
                      })
                    }
                  />
                </div>
              )}
            </ToggleRow>
            <ToggleRow
              title="Kartu outro"
              description="Layar penutup di atas footage. Kosongkan teks untuk memakai teks CTA."
              checked={editor.effects.outro.enabled}
              onChange={(checked) =>
                updateEffects({
                  outro: { ...editor.effects.outro, enabled: checked },
                })
              }
            >
              {editor.effects.outro.enabled && (
                <div className="toggle-children">
                  <Field label="Teks outro">
                    {(id) => (
                      <Input
                        id={id}
                        value={editor.effects.outro.text}
                        maxLength={80}
                        placeholder="Contoh: Cek keranjang kuning sekarang"
                        onChange={(event) =>
                          updateEffects({
                            outro: {
                              ...editor.effects.outro,
                              text: event.target.value,
                            },
                          })
                        }
                      />
                    )}
                  </Field>
                  <SliderRow
                    label="Durasi outro"
                    value={editor.effects.outro.durationMs / 1000}
                    min={1}
                    max={5}
                    step={0.5}
                    display={`${editor.effects.outro.durationMs / 1000} dtk`}
                    onChange={(value) =>
                      updateEffects({
                        outro: {
                          ...editor.effects.outro,
                          durationMs: Math.round(value * 1000),
                        },
                      })
                    }
                  />
                  <span className="mini-label">Transisi outro</span>
                  <Segmented
                    value={editor.effects.outro.transition}
                    ariaLabel="Transisi outro"
                    options={[
                      { value: "fade", label: "Fade" },
                      { value: "slide-left", label: "Slide kiri" },
                      { value: "slide-up", label: "Slide bawah" },
                      { value: "wipe-right", label: "Wipe kanan" },
                      { value: "flip", label: "Flip" },
                    ]}
                    onChange={(value) =>
                      updateEffects({
                        outro: {
                          ...editor.effects.outro,
                          transition: value as EditorConfig["effects"]["outro"]["transition"],
                        },
                      })
                    }
                  />
                </div>
              )}
            </ToggleRow>
          </div>

          <span className="section-label">Caption</span>
          <div className="inspector-panel">
            <SliderRow
              label="Ukuran teks (basis 720p)"
              value={editor.captions.fontSize}
              min={32}
              max={96}
              display={`${editor.captions.fontSize}px`}
              onChange={(value) =>
                update({ captions: { ...editor.captions, fontSize: value } })
              }
            />
            <span className="mini-label">Posisi</span>
            <Segmented
              value={editor.captions.position}
              ariaLabel="Posisi caption"
              options={[
                { value: "top", label: "Atas" },
                { value: "center", label: "Tengah" },
                { value: "bottom", label: "Bawah" },
              ]}
              onChange={(value) =>
                update({
                  captions: {
                    ...editor.captions,
                    position: value as EditorConfig["captions"]["position"],
                  },
                })
              }
            />
            <SliderRow
              label="Jarak dari tepi"
              value={editor.captions.offsetPercent}
              min={4}
              max={40}
              display={`${editor.captions.offsetPercent}%`}
              onChange={(value) =>
                update({ captions: { ...editor.captions, offsetPercent: value } })
              }
            />
            <SliderRow
              label="Lebar maksimal"
              value={editor.captions.maxWidthPercent}
              min={50}
              max={96}
              display={`${editor.captions.maxWidthPercent}%`}
              onChange={(value) =>
                update({
                  captions: { ...editor.captions, maxWidthPercent: value },
                })
              }
            />
            <ColorRow
              label="Warna teks"
              value={editor.captions.color}
              onChange={(value) =>
                update({ captions: { ...editor.captions, color: value } })
              }
            />
            <ColorRow
              label="Warna kata aktif"
              value={editor.captions.highlightColor}
              onChange={(value) =>
                update({ captions: { ...editor.captions, highlightColor: value } })
              }
            />
            <ColorRow
              label="Warna teks kata aktif"
              value={editor.captions.highlightTextColor}
              onChange={(value) =>
                update({
                  captions: { ...editor.captions, highlightTextColor: value },
                })
              }
            />
            <SliderRow
              label="Tebal outline"
              value={editor.captions.strokeWidth}
              min={0}
              max={10}
              display={`${editor.captions.strokeWidth}px`}
              onChange={(value) =>
                update({ captions: { ...editor.captions, strokeWidth: value } })
              }
            />
            <span className="mini-label">Latar caption</span>
            <Segmented
              value={captionBgMode}
              ariaLabel="Latar caption"
              options={[
                { value: "transparent", label: "Transparan" },
                { value: "dark", label: "Gelap lembut" },
              ]}
              onChange={(value) =>
                update({
                  captions: {
                    ...editor.captions,
                    background:
                      value === "dark" ? "rgba(20, 18, 16, 0.45)" : "transparent",
                  },
                })
              }
            />
            <ToggleRow
              title="Huruf besar semua"
              checked={editor.captions.uppercase}
              onChange={(checked) =>
                update({ captions: { ...editor.captions, uppercase: checked } })
              }
            />
            {!project.captions && (
              <p className="hint">
                Caption belum dibuat — preview berjalan tanpa teks caption. Buat
                caption di tahap 3 agar tampil di sini dan di hasil akhir.
              </p>
            )}
          </div>

          <span className="section-label">CTA &amp; watermark</span>
          <div className="inspector-panel">
            <ToggleRow
              title="CTA promo"
              description="Muncul di detik-detik terakhir video."
              checked={editor.cta.enabled}
              onChange={(checked) =>
                update({ cta: { ...editor.cta, enabled: checked } })
              }
            >
              {editor.cta.enabled && (
                <div className="toggle-children">
                  <Field label="Teks CTA">
                    {(id) => (
                      <Input
                        id={id}
                        value={editor.cta.text}
                        maxLength={80}
                        onChange={(event) =>
                          update({ cta: { ...editor.cta, text: event.target.value } })
                        }
                      />
                    )}
                  </Field>
                  <div className="chip-row">
                    {CTA_SUGGESTIONS.map((suggestion) => (
                      <button
                        key={suggestion}
                        type="button"
                        className={`chip-btn ${editor.cta.text === suggestion ? "is-on" : ""}`}
                        onClick={() =>
                          update({ cta: { ...editor.cta, text: suggestion } })
                        }
                      >
                        {suggestion}
                      </button>
                    ))}
                  </div>
                  <span className="mini-label">Posisi CTA</span>
                  <Segmented
                    value={editor.cta.position}
                    ariaLabel="Posisi CTA"
                    options={[
                      { value: "bottom", label: "Bawah" },
                      { value: "top", label: "Atas" },
                    ]}
                    onChange={(value) =>
                      update({
                        cta: {
                          ...editor.cta,
                          position: value as EditorConfig["cta"]["position"],
                        },
                      })
                    }
                  />
                  <SliderRow
                    label="Tampil di akhir selama"
                    value={Math.round(editor.cta.showLastMs / 1000)}
                    min={1}
                    max={10}
                    display={`${Math.round(editor.cta.showLastMs / 1000)} dtk`}
                    onChange={(value) =>
                      update({ cta: { ...editor.cta, showLastMs: value * 1000 } })
                    }
                  />
                  <ColorRow
                    label="Warna latar CTA"
                    value={editor.cta.backgroundColor}
                    onChange={(value) =>
                      update({ cta: { ...editor.cta, backgroundColor: value } })
                    }
                  />
                  <ColorRow
                    label="Warna teks CTA"
                    value={editor.cta.textColor}
                    onChange={(value) =>
                      update({ cta: { ...editor.cta, textColor: value } })
                    }
                  />
                </div>
              )}
            </ToggleRow>

            <ToggleRow
              title="Watermark"
              description="Logo gambar atau teks di sudut video."
              checked={editor.watermark.enabled}
              onChange={(checked) =>
                update({ watermark: { ...editor.watermark, enabled: checked } })
              }
            >
              {editor.watermark.enabled && (
                <div className="toggle-children">
                  <span className="mini-label">Jenis watermark</span>
                  <Segmented
                    value={wmMode}
                    ariaLabel="Jenis watermark"
                    options={[
                      { value: "text", label: "Teks" },
                      { value: "logo", label: "Logo gambar" },
                    ]}
                    onChange={(value) => {
                      const mode = value as "text" | "logo";
                      setWmMode(mode);
                      if (mode === "logo") {
                        const logoUrl =
                          editor.watermark.imageSrc ??
                          (project.watermarkImage
                            ? `/api/media/${project.id}/branding/watermark.png`
                            : undefined);
                        update({
                          watermark: { ...editor.watermark, imageSrc: logoUrl },
                        });
                      } else {
                        update({
                          watermark: { ...editor.watermark, imageSrc: undefined },
                        });
                      }
                    }}
                  />
                  {wmMode === "text" ? (
                    <Field label="Teks watermark">
                      {(id) => (
                        <Input
                          id={id}
                          value={editor.watermark.text}
                          maxLength={40}
                          onChange={(event) =>
                            update({
                              watermark: {
                                ...editor.watermark,
                                text: event.target.value,
                              },
                            })
                          }
                        />
                      )}
                    </Field>
                  ) : (
                    <div className="upload-inline">
                      {editor.watermark.imageSrc ? (
                        <>
                          <img
                            className="watermark-thumb"
                            src={editor.watermark.imageSrc}
                            alt="Logo watermark"
                          />
                          <Button
                            variant="quiet"
                            size="sm"
                            onClick={() => setConfirmKind("watermark")}
                          >
                            Hapus logo
                          </Button>
                        </>
                      ) : (
                        <span className="hint">Belum ada logo terpasang.</span>
                      )}
                      <Button
                        variant="secondary"
                        size="sm"
                        loading={busyUpload === "watermark"}
                        onClick={() => watermarkInputRef.current?.click()}
                        icon={<Upload size={13} />}
                      >
                        {editor.watermark.imageSrc ? "Ganti logo" : "Pasang logo"}
                      </Button>
                      <input
                        ref={watermarkInputRef}
                        type="file"
                        accept="image/png,.png,image/jpeg,.jpg,.jpeg,image/webp,.webp"
                        hidden
                        onChange={(event) => {
                          const file = event.target.files?.[0];
                          if (file) void uploadWatermark(file);
                          if (watermarkInputRef.current) {
                            watermarkInputRef.current.value = "";
                          }
                        }}
                      />
                    </div>
                  )}
                  <span className="mini-label">Posisi watermark</span>
                  <Segmented
                    value={editor.watermark.position}
                    ariaLabel="Posisi watermark"
                    options={[
                      { value: "top-left", label: "Kiri atas" },
                      { value: "top-right", label: "Kanan atas" },
                      { value: "bottom-left", label: "Kiri bawah" },
                      { value: "bottom-right", label: "Kanan bawah" },
                    ]}
                    onChange={(value) =>
                      update({
                        watermark: {
                          ...editor.watermark,
                          position: value as EditorConfig["watermark"]["position"],
                        },
                      })
                    }
                  />
                  <SliderRow
                    label="Ukuran watermark"
                    value={editor.watermark.sizePercent}
                    min={4}
                    max={30}
                    display={`${editor.watermark.sizePercent}%`}
                    onChange={(value) =>
                      update({
                        watermark: { ...editor.watermark, sizePercent: value },
                      })
                    }
                  />
                  <SliderRow
                    label="Transparansi"
                    value={Math.round(editor.watermark.opacity * 100)}
                    min={10}
                    max={100}
                    display={`${Math.round(editor.watermark.opacity * 100)}%`}
                    onChange={(value) =>
                      update({
                        watermark: { ...editor.watermark, opacity: value / 100 },
                      })
                    }
                  />
                </div>
              )}
            </ToggleRow>
          </div>

          <span className="section-label">Audio</span>
          <div className="inspector-panel">
            <SliderRow
              label="Volume voiceover"
              value={Math.round(editor.audio.voiceoverVolume * 100)}
              min={0}
              max={150}
              display={`${Math.round(editor.audio.voiceoverVolume * 100)}%`}
              onChange={(value) =>
                update({
                  audio: { ...editor.audio, voiceoverVolume: value / 100 },
                })
              }
            />
            <SliderRow
              label="Volume audio asli video"
              value={Math.round(editor.audio.sourceVolume * 100)}
              min={0}
              max={100}
              display={`${Math.round(editor.audio.sourceVolume * 100)}%`}
              onChange={(value) =>
                update({
                  audio: { ...editor.audio, sourceVolume: value / 100 },
                })
              }
            />
            <p className="hint">
              Default rendah agar tidak menimpa voiceover. Naikkan bila audio asli
              justru bagian penting dari videomu.
            </p>

            <div className="music-block">
              <div className="music-block-head">
                <b>
                  <Music size={14} /> Musik latar
                </b>
                {project.music ? (
                  <Badge tone="ok" dot>
                    {project.music.filename}
                  </Badge>
                ) : (
                  <Badge tone="neutral">Belum ada musik</Badge>
                )}
              </div>
              {project.music ? (
                <>
                  <audio controls src={project.music.url} preload="metadata" />
                  <div className="music-meta mono">
                    {project.music.durationMs
                      ? `${formatDurationShort(project.music.durationMs)} · `
                      : ""}
                    {project.music.sizeBytes
                      ? formatBytes(project.music.sizeBytes)
                      : ""}
                  </div>
                  <SliderRow
                    label="Volume musik"
                    value={Math.round(editor.audio.musicVolume * 100)}
                    min={0}
                    max={100}
                    display={`${Math.round(editor.audio.musicVolume * 100)}%`}
                    onChange={(value) =>
                      update({
                        audio: { ...editor.audio, musicVolume: value / 100 },
                      })
                    }
                  />
                  <ToggleRow
                    title="Ducking otomatis"
                    description="Musik mengecil saat voiceover berbicara."
                    checked={editor.audio.ducking}
                    onChange={(checked) =>
                      update({ audio: { ...editor.audio, ducking: checked } })
                    }
                  />
                  <div className="music-actions">
                    <Button
                      variant="quiet"
                      size="sm"
                      onClick={() => musicInputRef.current?.click()}
                      disabled={busyUpload === "music"}
                      icon={<Upload size={13} />}
                    >
                      Ganti musik
                    </Button>
                    <Button
                      variant="quiet"
                      size="sm"
                      onClick={() => setConfirmKind("music")}
                    >
                      Hapus musik
                    </Button>
                  </div>
                </>
              ) : (
                <p className="hint">
                  Musik bersifat opsional. Musik yang diunggah menjadi milik proyek
                  ini dan diulang otomatis selama video. Pastikan kamu berhak
                  memakainya.
                </p>
              )}
              <Button
                variant="secondary"
                size="sm"
                loading={busyUpload === "music"}
                onClick={() => musicInputRef.current?.click()}
                icon={<Upload size={13} />}
              >
                {project.music ? "Ganti file musik" : "Unggah musik"}
              </Button>
              <input
                ref={musicInputRef}
                type="file"
                accept="audio/*,.mp3,.wav,.m4a,.ogg,.opus,.flac"
                hidden
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) void uploadMusic(file);
                  if (musicInputRef.current) musicInputRef.current.value = "";
                }}
              />
            </div>
          </div>

          {saveError && (
            <div className="inline-alert" role="alert">
              <AlertCircle size={15} />
              <span>{saveError}</span>
              <Button
                variant="secondary"
                size="sm"
                loading={saving}
                onClick={() => void enqueueSave(payloadJson)}
              >
                Coba lagi
              </Button>
            </div>
          )}
        </div>

        <div className="editor-preview-col">
          <div className="card preview-card editor-preview-card">
            <div className="preview-title">
              <b>Preview final</b>
              <span className="mono muted">
                {editor.ratio} · {editor.resolution}
              </span>
            </div>
            <div className="monitor editor-monitor">
              {canPreview ? (
                <div
                  className="editor-player-frame"
                  style={{
                    aspectRatio: `${dims.width}/${dims.height}`,
                    width:
                      dims.height > dims.width ? "min(300px, 100%)" : "100%",
                  }}
                >
                  <Player
                    ref={playerRef}
                    component={AffiliateVideo}
                    inputProps={{
                      videoSrc: video.sourceUrl as string,
                      voiceSrc: voice.audioUrl as string,
                      musicSrc: project.music?.url ?? null,
                      width: dims.width,
                      height: dims.height,
                      fps: FPS,
                      durationMs,
                      sourceDurationMs,
                      captions: project.captions
                        ? {
                            language: project.captions.language,
                            durationMs: project.captions.durationMs,
                            words: project.captions.words,
                            cues: project.captions.cues,
                          }
                        : null,
                      editor,
                    }}
                    durationInFrames={durationFrames}
                    fps={FPS}
                    compositionWidth={dims.width}
                    compositionHeight={dims.height}
                    controls
                    style={{ width: "100%", height: "100%" }}
                  />
                </div>
              ) : (
                <div className="monitor-empty">
                  <Clapperboard size={26} />
                  <b>Preview belum bisa diputar</b>
                  <span>Video atau voiceover belum lengkap.</span>
                </div>
              )}
            </div>
            <div className="preview-meta">
              <span>
                {dims.width} × {dims.height} · {formatClock(durationMs)}
              </span>
              <b className="mono">{editor.resolution}</b>
            </div>
            {!project.captions && (
              <p className="hint">
                Caption belum dibuat — hasil akhir akan berisi caption setelah kamu
                membuatnya di tahap 3.
              </p>
            )}
          </div>

          <div className="callout">
            Preview ini memakai komposisi, preset, dan timing yang sama dengan
            render final. Mengubah tampilan tidak membuat ulang VO atau caption.
          </div>

          {renderActive && (
            <div className="job-panel render-job-panel" role="status">
              <div className="job-panel-head">
                <span>
                  <LoaderCircle size={14} className="spin" />{" "}
                  {renderJob?.stage ?? "Merender…"}
                </span>
                <Button variant="quiet" size="sm" onClick={() => void cancelRender()}>
                  Batalkan
                </Button>
              </div>
              <Progress
                value={renderJob?.progress ?? undefined}
                label={renderJob?.stage ?? "Merender"}
              />
              <p className="status-caption">
                {renderJob?.message ?? "Render berjalan di komputermu."} Render
                memakai pengaturan editor saat tombol ditekan.
              </p>
            </div>
          )}

          {renderJob?.status === "failed" && renderJob.error && (
            <div className="inline-alert" role="alert">
              <AlertCircle size={15} />
              <span>{renderJob.error}</span>
              <Button
                variant="secondary"
                size="sm"
                icon={<RefreshCw size={13} />}
                onClick={() => setRenderDialogOpen(true)}
              >
                Coba lagi
              </Button>
            </div>
          )}
          {renderJob?.status === "cancelled" && (
            <div className="callout">
              Render dibatalkan. Pengaturan, VO, dan caption tetap aman — tekan
              Render video lagi kapan saja.
            </div>
          )}
          {renderError && (
            <div className="inline-alert" role="alert">
              <AlertCircle size={15} />
              <span>{renderError}</span>
            </div>
          )}

          {latestRender?.mp4Url && (
            <div className="card render-result-card">
              <div className="preview-title">
                <b>Hasil render terakhir</b>
                <Badge tone="ok" dot>
                  {latestRender.width}×{latestRender.height}
                </Badge>
              </div>
              <video
                controls
                src={latestRender.mp4Url}
                preload="metadata"
                className="render-result-video"
              />
              <p className="render-result-meta mono" title={latestRender.filename}>
                {latestRender.filename} · {formatBytes(latestRender.sizeBytes)} ·{" "}
                {formatDurationShort(latestRender.durationMs)}
                {latestRender.createdAt
                  ? ` · ${formatDate(latestRender.createdAt)}`
                  : ""}
              </p>
              <div className="render-result-actions">
                <a
                  className="btn btn-primary btn-sm"
                  href={latestRender.mp4Url}
                  download={latestRender.filename}
                >
                  <Download size={13} /> Unduh MP4
                </a>
                {latestRender.srtUrl && (
                  <a
                    className="btn btn-secondary btn-sm"
                    href={latestRender.srtUrl}
                    download={latestRender.filename.replace(/\.mp4$/i, ".srt")}
                  >
                    <Download size={13} /> Unduh SRT
                  </a>
                )}
                <Button
                  variant="quiet"
                  size="sm"
                  icon={<FolderOpen size={14} />}
                  onClick={() => void api.openFolder(project.id).catch(() => undefined)}
                >
                  Buka folder
                </Button>
              </div>
              {project.renders.length > 1 && (
                <div className="render-history">
                  {[...project.renders].reverse().slice(1).map((render) => (
                    <div className="render-history-row" key={render.id}>
                      <span className="mono" title={render.filename}>
                        {render.filename}
                      </span>
                      <span className="render-history-links">
                        {render.mp4Url && (
                          <a href={render.mp4Url} download={render.filename}>
                            MP4
                          </a>
                        )}
                        {render.srtUrl && (
                          <a
                            href={render.srtUrl}
                            download={render.filename.replace(/\.mp4$/i, ".srt")}
                          >
                            SRT
                          </a>
                        )}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="editor-timeline card">
          <div className="timeline-head">
            <b>Timeline</b>
            <span className="mono muted">
              {formatClock(nowMs)} / {formatClock(durationMs)}
            </span>
          </div>
          {tracks.map((track) => (
            <div className="track-row" key={track.label}>
              <span className="track-label mono">{track.label}</span>
              <div
                className="track-bar"
                role="slider"
                aria-label={`Loncat di trek ${track.label}`}
                aria-valuemin={0}
                aria-valuemax={Math.round(durationMs / 1000)}
                aria-valuenow={Math.round(nowMs / 1000)}
                tabIndex={0}
                onClick={(event) => {
                  const rect = event.currentTarget.getBoundingClientRect();
                  const ratio = (event.clientX - rect.left) / rect.width;
                  seekToMs(Math.min(1, Math.max(0, ratio)) * durationMs);
                }}
                onKeyDown={(event) => {
                  if (event.key === "ArrowRight") seekToMs(nowMs + 2000);
                  if (event.key === "ArrowLeft") seekToMs(nowMs - 2000);
                }}
              >
                {track.segments.map((segment, index) => (
                  <span
                    key={`${segment.title}-${index}`}
                    className={`track-seg ${segment.className}`}
                    style={{ left: `${segment.left}%`, width: `${segment.width}%` }}
                    title={segment.title}
                  />
                ))}
                <span
                  className="track-playhead"
                  style={{
                    left: `${durationMs ? Math.min(100, (nowMs / durationMs) * 100) : 0}%`,
                  }}
                />
              </div>
            </div>
          ))}
          <p className="hint">
            Klik trek untuk melompat. Trek caption hanya penanda waktu — timing-nya
            tetap otomatis dari Whisper.
          </p>
        </div>
      </div>

      <div className="footer-actions">
        <Button variant="quiet" onClick={onPrev} icon={<ArrowLeft size={14} />}>
          VO &amp; Caption
        </Button>
        <span className="footnote">
          {!project.captions
            ? "Buat caption dulu di tahap 3 agar SRT ikut dibuat setelah render."
            : saving
              ? "Menyimpan konfigurasi editor…"
              : saveError
                ? "Perubahan terakhir belum tersimpan."
                : "Konfigurasi editor tersimpan otomatis di proyek ini."}
        </span>
        <Button
          variant="primary"
          disabled={!project.captions || renderActive}
          icon={<Play size={14} />}
          onClick={() => setRenderDialogOpen(true)}
        >
          Render video
        </Button>
      </div>

      <Modal
        open={presetDialogOpen}
        onClose={() => {
          if (!savingPreset) {
            setPresetDialogOpen(false);
            setNewPresetName("");
          }
        }}
        title="Simpan preset kustom"
        description="Seluruh tampilan editor saat ini disimpan dan bisa dipakai lagi di proyek lain."
        footer={
          <>
            <Button
              variant="quiet"
              onClick={() => setPresetDialogOpen(false)}
              disabled={savingPreset}
            >
              Batal
            </Button>
            <Button
              variant="primary"
              loading={savingPreset}
              disabled={!newPresetName.trim()}
              onClick={() => void saveCustomPreset()}
            >
              Simpan preset
            </Button>
          </>
        }
      >
        <Field label="Nama preset">
          {(id) => (
            <Input
              id={id}
              autoFocus
              maxLength={60}
              value={newPresetName}
              placeholder="Contoh: Promo cerah untuk skincare"
              onChange={(event) => setNewPresetName(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") void saveCustomPreset();
              }}
            />
          )}
        </Field>
      </Modal>

      <Modal
        open={renderDialogOpen}
        onClose={() => {
          if (!startingRender) setRenderDialogOpen(false);
        }}
        title="Periksa sebelum render"
        description="Render memakai video, voiceover, caption, dan pengaturan editor saat ini. SRT dibuat dari caption yang sama setelah MP4 berhasil."
        footer={
          <>
            <Button
              variant="quiet"
              onClick={() => setRenderDialogOpen(false)}
              disabled={startingRender}
            >
              Batal
            </Button>
            <Button
              variant="primary"
              loading={startingRender}
              disabled={Boolean(preflight && !preflight.ok)}
              icon={<Play size={14} />}
              onClick={() => void startRenderFlow()}
            >
              Mulai render
            </Button>
          </>
        }
      >
        <div className="render-summary">
          <div>
            <span>Output</span>
            <b>
              {editor.ratio} · {editor.resolution} ({dims.width}×{dims.height})
            </b>
          </div>
          <div>
            <span>Durasi hasil</span>
            <b className="mono">{formatDurationShort(durationMs)}</b>
          </div>
          <div>
            <span>Preset</span>
            <b>{presetNameForSummary}</b>
          </div>
          <div>
            <span>Video sumber</span>
            <b>
              {video.filename} · {formatDurationShort(sourceDurationMs)}
            </b>
          </div>
          <div>
            <span>Voiceover</span>
            <b>
              {voice.voiceName}
              {voice.durationMs ? ` · ${formatDurationShort(voice.durationMs)}` : ""}
            </b>
          </div>
          <div>
            <span>Caption</span>
            <b>
              {project.captions
                ? `${project.captions.words.length} kata · ${project.captions.cues.length} baris`
                : "Belum dibuat"}
            </b>
          </div>
          <div>
            <span>Musik latar</span>
            <b>{project.music ? project.music.filename : "Tanpa musik"}</b>
          </div>
          <div>
            <span>Efek &amp; animasi</span>
            <b>
              {[
                editor.effects.captionAnimation !== "none"
                  ? `Caption ${editor.effects.captionAnimation}`
                  : null,
                editor.effects.cameraMotion !== "none"
                  ? `Kamera ${editor.effects.cameraMotion}`
                  : null,
                editor.effects.intro.enabled ? "Intro" : null,
                editor.effects.outro.enabled ? "Outro" : null,
              ]
                .filter(Boolean)
                .join(" · ") || "Tanpa efek"}
            </b>
          </div>
          <div>
            <span>Ruang disk drive proyek</span>
            <b>
              {preflightQuery.isLoading
                ? "Memeriksa…"
                : preflight
                  ? `${formatBytes(preflight.freeBytes)} tersisa · perlu ±${formatBytes(preflight.requiredBytes)}`
                  : "Tidak terbaca"}
            </b>
          </div>
        </div>
        {preflight && !preflight.ok && (
          <div className="inline-alert" role="alert">
            <AlertCircle size={15} />
            <span>
              Ruang disk tidak cukup untuk render ini. Kosongkan ruang di drive
              folder proyek, lalu buka lagi dialog ini.
            </span>
          </div>
        )}
        <p className="modal-note">
          Hasil disimpan di folder `renders` proyek ini. Render ulang sesudahnya
          memakai VO dan caption yang sama bila hanya tampilan yang berubah.
        </p>
      </Modal>

      <ConfirmDialog
        open={confirmKind !== null}
        title={
          confirmKind === "music"
            ? "Hapus musik dari proyek?"
            : confirmKind === "watermark"
              ? "Hapus logo watermark?"
              : "Hapus preset kustom?"
        }
        description={
          confirmKind === "music"
            ? "File musik di folder proyek akan dihapus. Pengaturan volume tetap tersimpan."
            : confirmKind === "watermark"
              ? "Logo di folder proyek akan dihapus. Watermark kembali memakai teks."
              : "Preset kustom ini akan hilang dari daftar dan tidak bisa dipulihkan."
        }
        confirmLabel="Hapus"
        loading={busyUpload !== null}
        onClose={() => setConfirmKind(null)}
        onConfirm={() => void handleConfirm()}
      />
    </div>
  );
};
