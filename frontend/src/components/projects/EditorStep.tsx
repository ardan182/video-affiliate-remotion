import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Player, type PlayerRef } from "@remotion/player";
import {
  AlertCircle,
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronUp,
  Clapperboard,
  Download,
  Film,
  FolderOpen,
  Layers,
  LoaderCircle,
  Music,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Scissors,
  SkipBack,
  SkipForward,
  Sparkles,
  Trash2,
  Type,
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
import type {
  ClipUpdate,
  EditorConfig,
  Project,
  ProjectClip,
} from "../../lib/types";
import { Timeline, clampTransitions, layoutClips } from "../editor/Timeline";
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

const toClipUpdate = (clip: ProjectClip): ClipUpdate => ({
  id: clip.id,
  title: clip.title,
  sourceInMs: clip.sourceInMs,
  durationMs: clip.durationMs,
  effect: clip.effect,
  motionPreset: clip.motionPreset,
  motionStrength: clip.motionStrength,
  transitionToNext: { ...clip.transitionToNext },
});

const clipsJsonOf = (clips: ProjectClip[]): string =>
  JSON.stringify(clips.map(toClipUpdate));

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

const TL_HEIGHT_KEY = "tl-height-2";

/* Tinggi awal timeline: ingat pilihan pengguna, atau ramping di layar pendek
   supaya preview video tetap besar. */
const defaultTimelineHeight = (): number => {
  try {
    const saved = Number(localStorage.getItem(TL_HEIGHT_KEY));
    if (saved >= 160 && saved <= 540) return saved;
  } catch {
    // Abaikan storage lokal tidak tersedia.
  }
  const viewport = typeof window === "undefined" ? 1080 : window.innerHeight;
  return Math.min(252, Math.max(168, Math.round(viewport - 790)));
};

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
  const [isPlaying, setIsPlaying] = useState(false);
  const playerRef = useRef<PlayerRef>(null);

  const [clips, setClips] = useState<ProjectClip[]>(() => project.clips ?? []);
  const clipsSavedJsonRef = useRef<string>(clipsJsonOf(project.clips ?? []));
  const [selectedClipId, setSelectedClipId] = useState<string | null>(null);
  const [inspectorTab, setInspectorTab] = useState<
    "klip" | "preset" | "caption" | "overlay" | "efek" | "audio"
  >("preset");
  const [uploadingClips, setUploadingClips] = useState(false);
  const [tlHeight, setTlHeight] = useState<number>(defaultTimelineHeight);
  const [tlCollapsed, setTlCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem("tl-collapsed") === "1";
    } catch {
      return false;
    }
  });
  const toggleTimeline = () => {
    setTlCollapsed((previous) => {
      const next = !previous;
      try {
        localStorage.setItem("tl-collapsed", next ? "1" : "0");
      } catch {
        // Abaikan storage lokal tidak tersedia.
      }
      return next;
    });
  };

  const clipInputRef = useRef<HTMLInputElement>(null);

  const snapshotOf = (ed: EditorConfig, cl: ProjectClip[]): string =>
    JSON.stringify({ e: toPayload(ed), c: cl.map(toClipUpdate) });
  const historyRef = useRef<{ past: string[]; future: string[]; committed: string }>({
    past: [],
    future: [],
    committed: snapshotOf(mergeWithDefaults(project.editor), project.clips ?? []),
  });
  const [historyState, setHistoryState] = useState({ canUndo: false, canRedo: false });

  const [presetDialogOpen, setPresetDialogOpen] = useState(false);
  const [newPresetName, setNewPresetName] = useState("");
  const [savingPreset, setSavingPreset] = useState(false);
  const [confirmKind, setConfirmKind] = useState<ConfirmKind>(null);
  const [busyUpload, setBusyUpload] = useState<string | null>(null);
  const [renderDialogOpen, setRenderDialogOpen] = useState(false);
  const [renderResultOpen, setRenderResultOpen] = useState(false);
  const renderWasActiveRef = useRef(false);
  const shownRenderResultRef = useRef<string | null>(null);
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
    if (!renderJob) return;
    if (renderJob.status === "running" || renderJob.status === "queued") {
      renderWasActiveRef.current = true;
    }
    if (notifiedRenderRef.current.has(renderJob.id)) return;
    if (renderJob.status === "succeeded") {
      notifiedRenderRef.current.add(renderJob.id);
      notify("Render selesai. MP4 dan SRT siap di folder proyek.", "success");
      void queryClient.invalidateQueries({ queryKey: ["projects"] });
      void queryClient.invalidateQueries({ queryKey: ["projects", project.id] });
      if (
        renderWasActiveRef.current &&
        shownRenderResultRef.current !== renderJob.id
      ) {
        shownRenderResultRef.current = renderJob.id;
        setRenderResultOpen(true);
      }
      renderWasActiveRef.current = false;
    } else if (renderJob.status === "failed" || renderJob.status === "cancelled") {
      notifiedRenderRef.current.add(renderJob.id);
      void queryClient.invalidateQueries({ queryKey: ["projects", project.id] });
      renderWasActiveRef.current = false;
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

  const clipsJson = clipsJsonOf(clips);
  useEffect(() => {
    if (clipsJson === clipsSavedJsonRef.current) return;
    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          const updated = await api.updateClips(
            project.id,
            JSON.parse(clipsJson) as ClipUpdate[],
          );
          queryClient.setQueryData(["projects", project.id], updated);
          const serverClips = updated.clips ?? [];
          clipsSavedJsonRef.current = clipsJsonOf(serverClips);
          setClips(serverClips);
        } catch (error) {
          notify(
            error instanceof ApiError
              ? error.message
              : "Klip gagal disimpan. Coba lagi.",
            "error",
          );
        }
      })();
    }, 700);
    return () => window.clearTimeout(timer);
    // queryClient/notify stabil dari hook pemanggil.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clipsJson, project.id]);

  const acceptServerClips = (updated: Project, clearSelection = false) => {
    const serverClips = updated.clips ?? [];
    clipsSavedJsonRef.current = clipsJsonOf(serverClips);
    setClips(serverClips);
    queryClient.setQueryData(["projects", project.id], updated);
    if (clearSelection) setSelectedClipId(null);
  };

  // Riwayat undo/redo: snapshot diambil setelah perubahan tenang 900ms.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const current = snapshotOf(editor, clips);
      const history = historyRef.current;
      if (current === history.committed) return;
      history.past.push(history.committed);
      if (history.past.length > 60) history.past.shift();
      history.future = [];
      history.committed = current;
      setHistoryState({ canUndo: history.past.length > 0, canRedo: false });
    }, 900);
    return () => window.clearTimeout(timer);
    // snapshotOf memakai state saat render; deps editor/clips cukup.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor, clips]);

  const applySnapshot = (json: string) => {
    try {
      const parsed = JSON.parse(json) as { e: EditorConfig; c: ClipUpdate[] };
      setEditor(mergeWithDefaults(parsed.e));
      setClips((current) => {
        const byId = new Map(current.map((clip) => [clip.id, clip]));
        const next: ProjectClip[] = [];
        for (const update of parsed.c) {
          const base = byId.get(update.id);
          if (!base) return current;
          next.push({ ...base, ...update });
        }
        return next;
      });
    } catch {
      // Snapshot rusak diabaikan.
    }
  };

  const undo = () => {
    const history = historyRef.current;
    const previous = history.past.pop();
    if (!previous) return;
    history.future.push(history.committed);
    history.committed = previous;
    applySnapshot(previous);
    setHistoryState({
      canUndo: history.past.length > 0,
      canRedo: history.future.length > 0,
    });
  };

  const redo = () => {
    const history = historyRef.current;
    const next = history.future.pop();
    if (!next) return;
    history.past.push(history.committed);
    history.committed = next;
    applySnapshot(next);
    setHistoryState({
      canUndo: history.past.length > 0,
      canRedo: history.future.length > 0,
    });
  };

  const addClipFiles = async (files: File[], insertIndex: number) => {
    if (uploadingClips) return;
    setUploadingClips(true);
    try {
      let current = clips;
      let afterId: string | undefined =
        insertIndex <= 0
          ? "__start__"
          : current[Math.min(insertIndex, current.length) - 1]?.id;
      for (const file of files) {
        const knownIds = new Set(current.map((clip) => clip.id));
        const updated = await api.uploadClip(project.id, file, afterId);
        const next = updated.clips ?? [];
        const added = next.find((clip) => !knownIds.has(clip.id));
        if (added) afterId = added.id;
        current = next;
        acceptServerClips(updated);
      }
      notify(
        files.length > 1
          ? `${files.length} klip ditambahkan ke timeline.`
          : "Klip ditambahkan ke timeline.",
        "success",
      );
    } catch (error) {
      notify(
        error instanceof ApiError ? error.message : "Klip gagal ditambahkan.",
        "error",
      );
    } finally {
      setUploadingClips(false);
    }
  };

  const deleteClipById = async (clipId: string) => {
    try {
      const updated = await api.deleteClip(project.id, clipId);
      acceptServerClips(updated, true);
      notify("Klip dihapus dari timeline.", "success");
    } catch (error) {
      notify(
        error instanceof ApiError ? error.message : "Klip gagal dihapus.",
        "error",
      );
    }
  };

  const boxesNow = layoutClips(clips);
  const playheadBox =
    boxesNow.find((box) => nowMs > box.startMs && nowMs < box.endMs) ?? null;
  const splitOffsetMs = playheadBox ? nowMs - playheadBox.startMs : 0;
  const canSplit = Boolean(
    playheadBox &&
      splitOffsetMs >= 1000 &&
      playheadBox.clip.durationMs - splitOffsetMs >= 1000,
  );
  const splitTitle = !playheadBox
    ? "Geser playhead ke tengah klip yang mau dipotong"
    : !canSplit
      ? "Playhead terlalu dekat dengan tepi klip (minimal 1 detik dari tepi)"
      : "Potong klip di playhead (Ctrl+B)";

  const splitAtPlayhead = async () => {
    if (!playheadBox || !canSplit) return;
    try {
      const updated = await api.splitClip(
        project.id,
        playheadBox.clip.id,
        splitOffsetMs,
      );
      acceptServerClips(updated);
      notify("Klip dipotong di posisi playhead.", "success");
    } catch (error) {
      notify(
        error instanceof ApiError ? error.message : "Klip gagal dipotong.",
        "error",
      );
    }
  };

  const keyHandlersRef = useRef({
    undo,
    redo,
    split: splitAtPlayhead,
    deleteSelected: () => {
      if (selectedClipId) void deleteClipById(selectedClipId);
    },
  });
  useEffect(() => {
    keyHandlersRef.current = {
      undo,
      redo,
      split: splitAtPlayhead,
      deleteSelected: () => {
        if (selectedClipId) void deleteClipById(selectedClipId);
      },
    };
  });

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName;
      const typing =
        Boolean(target?.isContentEditable) ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        (tag === "INPUT" &&
          !(target instanceof HTMLInputElement &&
            ["range", "checkbox", "radio", "button", "submit", "color"].includes(
              target.type,
            )));
      const handlers = keyHandlersRef.current;
      if (
        (event.ctrlKey || event.metaKey) &&
        !event.altKey &&
        !typing &&
        event.code === "KeyZ"
      ) {
        event.preventDefault();
        if (event.shiftKey) handlers.redo();
        else handlers.undo();
        return;
      }
      if (
        (event.ctrlKey || event.metaKey) &&
        !event.altKey &&
        !typing &&
        event.code === "KeyY"
      ) {
        event.preventDefault();
        handlers.redo();
        return;
      }
      if (typing) return;
      if ((event.ctrlKey || event.metaKey) && event.code === "KeyB") {
        event.preventDefault();
        void handlers.split();
        return;
      }
      if (event.code === "Space" && tag !== "BUTTON") {
        const player = playerRef.current;
        if (player) {
          event.preventDefault();
          if (player.isPlaying()) player.pause();
          else void player.play();
        }
        return;
      }
      if (event.key === "Delete" || event.key === "Backspace") {
        event.preventDefault();
        handlers.deleteSelected();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const updateSelectedClip = (patch: Partial<ProjectClip>) => {
    if (!selectedClipId) return;
    setClips((current) =>
      clampTransitions(
        current.map((clip) => {
          if (clip.id !== selectedClipId) return clip;
          const next: ProjectClip = { ...clip, ...patch };
          if (patch.sourceInMs !== undefined) {
            next.sourceInMs = Math.min(
              Math.max(0, patch.sourceInMs),
              Math.max(0, next.sourceDurationMs - 1000),
            );
            if (next.sourceInMs + next.durationMs > next.sourceDurationMs) {
              next.durationMs = next.sourceDurationMs - next.sourceInMs;
            }
          }
          if (patch.durationMs !== undefined) {
            next.durationMs = Math.min(
              Math.max(1000, patch.durationMs),
              Math.max(1000, next.sourceDurationMs - next.sourceInMs),
            );
          }
          return next;
        }),
      ),
    );
  };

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
  const backdropUrl = clips[0]?.posterUrl ?? video?.posterUrl ?? null;

  const seekToMs = (ms: number) => {
    const frame = Math.max(0, Math.round((ms / 1000) * FPS));
    playerRef.current?.seekTo(frame);
    setNowMs(frame * (1000 / FPS));
  };

  const togglePlay = () => {
    const player = playerRef.current;
    if (!player) return;
    if (player.isPlaying()) player.pause();
    else void player.play();
  };

  const skipBy = (deltaMs: number) =>
    seekToMs(Math.min(durationMs, Math.max(0, nowMs + deltaMs)));

  // Status putar untuk ikon bar kontrol mengikuti event Player asli.
  useEffect(() => {
    const player = playerRef.current;
    if (!player) return;
    const onPlay = () => setIsPlaying(true);
    const onPause = () => setIsPlaying(false);
    const onEnded = () => setIsPlaying(false);
    player.addEventListener("play", onPlay);
    player.addEventListener("pause", onPause);
    player.addEventListener("ended", onEnded);
    setIsPlaying(player.isPlaying());
    return () => {
      player.removeEventListener("play", onPlay);
      player.removeEventListener("pause", onPause);
      player.removeEventListener("ended", onEnded);
    };
  }, [canPreview]);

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

  const selectedClip =
    clips.find((clip) => clip.id === selectedClipId) ?? null;
  const selectedClipIndex = selectedClip
    ? clips.findIndex((clip) => clip.id === selectedClip.id)
    : -1;

  return (
    <div className="stage editor-stage">
      <div className="card-head">
        <div>
          <h2>4. Editor video</h2>
          <p>
            Atur preset dan elemen promosi. Preview memakai komposisi yang sama
            dengan render final — tanpa membuat ulang VO atau caption.
            {!project.captions &&
              " Buat caption dulu di tahap 3 agar SRT ikut dibuat setelah render."}
          </p>
        </div>
        <div className="card-head-actions">
          {saveBadge}
          <Button variant="quiet" onClick={onPrev} icon={<ArrowLeft size={14} />}>
            VO &amp; Caption
          </Button>
          <Button
            variant="primary"
            disabled={!project.captions || renderActive}
            icon={<Play size={14} />}
            onClick={() => setRenderDialogOpen(true)}
          >
            Render video
          </Button>
        </div>
      </div>

      <div className="editor-layout">
        <div className="editor-preview-col">
          <div className="editor-stage-card">
            <div className="editor-stage-canvas">
              {canPreview && backdropUrl && (
                <img
                  className="editor-stage-bg"
                  src={backdropUrl}
                  alt=""
                  aria-hidden="true"
                />
              )}
              <span className="editor-stage-badge mono">
                {editor.ratio} · {dims.width} × {dims.height} ·{" "}
                {formatClock(durationMs)}
              </span>
              {canPreview ? (
                <div
                  className="editor-player-frame"
                  style={
                    {
                      "--arw": dims.width,
                      "--arh": dims.height,
                    } as CSSProperties
                  }
                >
                  <Player
                    ref={playerRef}
                    component={AffiliateVideo}
                    inputProps={{
                      videoSrc: video.sourceUrl as string,
                      clips:
                        clips.length > 0
                          ? clips.map((clip) => ({
                              src: clip.sourceUrl as string,
                              durationMs: clip.durationMs,
                              sourceInMs: clip.sourceInMs,
                              effect: clip.effect,
                              motionPreset: clip.motionPreset,
                              motionStrength: clip.motionStrength,
                              hasAudio: Boolean(clip.hasAudio),
                              transitionToNext: clip.transitionToNext,
                            }))
                          : null,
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

            <div className="transport-bar">
            <span className="transport-time mono">
              {formatClock(nowMs)} / {formatClock(durationMs)}
            </span>
            <div className="transport-buttons">
              <button
                type="button"
                className="transport-btn"
                aria-label="Mundur 5 detik"
                title="Mundur 5 detik"
                disabled={!canPreview}
                onClick={() => skipBy(-5000)}
              >
                <SkipBack size={16} />
              </button>
              <button
                type="button"
                className="transport-play"
                aria-label={isPlaying ? "Jeda" : "Putar"}
                title={isPlaying ? "Jeda (Spasi)" : "Putar (Spasi)"}
                disabled={!canPreview}
                onClick={togglePlay}
              >
                {isPlaying ? <Pause size={20} /> : <Play size={20} />}
              </button>
              <button
                type="button"
                className="transport-btn"
                aria-label="Maju 5 detik"
                title="Maju 5 detik"
                disabled={!canPreview}
                onClick={() => skipBy(5000)}
              >
                <SkipForward size={16} />
              </button>
            </div>
            <span className="transport-hint">Spasi untuk putar atau jeda</span>
            </div>

            {!project.captions && (
              <p className="hint editor-stage-hint">
                Caption belum dibuat — hasil akhir akan berisi caption setelah
                kamu membuatnya di tahap 3.
              </p>
            )}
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

        </div>

        <div className="editor-inspector">
          <div className="inspector-tabs" role="tablist" aria-label="Panel editor">
            {(
              [
                ["klip", "Klip", Film],
                ["preset", "Preset", Clapperboard],
                ["caption", "Caption", Type],
                ["overlay", "Overlay", Layers],
                ["efek", "Efek", Sparkles],
                ["audio", "Audio", Music],
              ] as const
            ).map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={inspectorTab === id}
                className={`inspector-tab${inspectorTab === id ? " is-on" : ""}`}
                onClick={() => setInspectorTab(id)}
              >
                <Icon size={13} /> {label}
              </button>
            ))}
          </div>

          {inspectorTab === "klip" && (
            <>
              <span className="section-label">Klip</span>
              {selectedClip ? (
                <div className="inspector-panel">
                  <div className="clip-detail-head">
                    <span className="clip-num">
                      {String(selectedClipIndex + 1).padStart(2, "0")}
                    </span>
                    <b title={selectedClip.filename}>{selectedClip.filename}</b>
                    <span className="mono muted">
                      {formatDurationShort(selectedClip.sourceDurationMs)}
                    </span>
                  </div>
                  <Field label="Nama klip">
                    {(id) => (
                      <Input
                        id={id}
                        value={selectedClip.title}
                        maxLength={120}
                        onChange={(event) =>
                          updateSelectedClip({ title: event.target.value })
                        }
                      />
                    )}
                  </Field>
                  <SliderRow
                    label="Mulai dari sumber"
                    value={selectedClip.sourceInMs / 1000}
                    min={0}
                    max={Math.max(
                      0,
                      (selectedClip.sourceDurationMs - 1000) / 1000,
                    )}
                    step={0.1}
                    display={`${(selectedClip.sourceInMs / 1000).toFixed(1).replace(".", ",")} dtk`}
                    onChange={(value) =>
                      updateSelectedClip({ sourceInMs: Math.round(value * 1000) })
                    }
                  />
                  <SliderRow
                    label="Durasi di timeline"
                    value={selectedClip.durationMs / 1000}
                    min={1}
                    max={Math.max(
                      1,
                      (selectedClip.sourceDurationMs - selectedClip.sourceInMs) /
                        1000,
                    )}
                    step={0.1}
                    display={`${(selectedClip.durationMs / 1000).toFixed(1).replace(".", ",")} dtk`}
                    onChange={(value) =>
                      updateSelectedClip({ durationMs: Math.round(value * 1000) })
                    }
                  />
                  <span className="mini-label">Gerak kamera</span>
                  <Segmented
                    value={selectedClip.motionPreset}
                    ariaLabel="Gerak kamera klip"
                    options={[
                      { value: "inherit", label: "Ikuti global" },
                      { value: "none", label: "Diam" },
                      { value: "zoom-in", label: "Zoom masuk" },
                      { value: "zoom-out", label: "Zoom keluar" },
                      { value: "pan-left", label: "Geser kiri" },
                      { value: "pan-right", label: "Geser kanan" },
                    ]}
                    onChange={(value) =>
                      updateSelectedClip({ motionPreset: value })
                    }
                  />
                  {selectedClip.motionPreset !== "inherit" &&
                    selectedClip.motionPreset !== "none" && (
                      <>
                        <span className="mini-label">Kekuatan gerak</span>
                        <Segmented
                          value={selectedClip.motionStrength}
                          ariaLabel="Kekuatan gerak kamera"
                          options={[
                            { value: "halus", label: "Halus" },
                            { value: "sedang", label: "Sedang" },
                            { value: "kuat", label: "Kuat" },
                          ]}
                          onChange={(value) =>
                            updateSelectedClip({ motionStrength: value })
                          }
                        />
                      </>
                    )}
                  <span className="mini-label">Efek warna</span>
                  <Segmented
                    value={selectedClip.effect}
                    ariaLabel="Efek warna klip"
                    options={[
                      { value: "none", label: "Normal" },
                      { value: "vivid", label: "Vivid" },
                      { value: "warm", label: "Hangat" },
                      { value: "cool", label: "Dingin" },
                      { value: "mono", label: "Mono" },
                      { value: "vignette", label: "Vignette" },
                    ]}
                    onChange={(value) => updateSelectedClip({ effect: value })}
                  />
                  {selectedClipIndex < clips.length - 1 ? (
                    <>
                      <span className="mini-label">
                        Transisi ke klip {selectedClipIndex + 2}
                      </span>
                      <Segmented
                        value={selectedClip.transitionToNext.type}
                        ariaLabel="Transisi ke klip berikutnya"
                        options={[
                          { value: "cut", label: "Potong" },
                          { value: "fade", label: "Pudar" },
                          { value: "slide-left", label: "Geser kiri" },
                          { value: "slide-up", label: "Geser bawah" },
                          { value: "wipe-right", label: "Sapuan" },
                          { value: "flip", label: "Balik" },
                        ]}
                        onChange={(value) =>
                          updateSelectedClip({
                            transitionToNext: {
                              type: value,
                              durationMs:
                                value === "cut"
                                  ? 0
                                  : selectedClip.transitionToNext.durationMs >=
                                      300
                                    ? selectedClip.transitionToNext.durationMs
                                    : 500,
                            },
                          })
                        }
                      />
                      {selectedClip.transitionToNext.type !== "cut" && (
                        <SliderRow
                          label="Durasi transisi"
                          value={selectedClip.transitionToNext.durationMs / 1000}
                          min={0.3}
                          max={2}
                          step={0.1}
                          display={`${(selectedClip.transitionToNext.durationMs / 1000).toFixed(1).replace(".", ",")} dtk`}
                          onChange={(value) =>
                            updateSelectedClip({
                              transitionToNext: {
                                type: selectedClip.transitionToNext.type,
                                durationMs: Math.round(value * 1000),
                              },
                            })
                          }
                        />
                      )}
                    </>
                  ) : (
                    <p className="hint">
                      Klip terakhir — tidak ada transisi keluar.
                    </p>
                  )}
                  <div className="music-actions">
                    <Button
                      variant="secondary"
                      size="sm"
                      icon={<Scissors size={13} />}
                      disabled={!canSplit}
                      title={splitTitle}
                      onClick={() => void splitAtPlayhead()}
                    >
                      Potong di playhead
                    </Button>
                    <Button
                      variant="quiet"
                      size="sm"
                      icon={<Trash2 size={13} />}
                      disabled={uploadingClips}
                      onClick={() => void deleteClipById(selectedClip.id)}
                    >
                      Hapus klip
                    </Button>
                  </div>
                </div>
              ) : (
                <p className="hint">
                  Pilih klip di timeline untuk mengatur kamera, efek warna, dan
                  transisinya.
                </p>
              )}
              <span className="section-label">Daftar klip</span>
              <div className="clip-list">
                {clips.map((clip, index) => (
                  <button
                    key={clip.id}
                    type="button"
                    className={`clip-list-row${clip.id === selectedClipId ? " is-on" : ""}`}
                    onClick={() => {
                      setSelectedClipId(clip.id);
                      const box = boxesNow[index];
                      if (box) seekToMs(box.startMs);
                    }}
                  >
                    {clip.posterUrl ? (
                      <img src={clip.posterUrl} alt="" />
                    ) : (
                      <Film size={18} />
                    )}
                    <span className="clip-list-title">
                      {index + 1}. {clip.title}
                    </span>
                    <span className="mono muted">
                      {formatDurationShort(clip.durationMs)}
                    </span>
                  </button>
                ))}
                {clips.length === 0 && (
                  <p className="hint">Belum ada klip di proyek ini.</p>
                )}
              </div>
              <div className="music-actions">
                <Button
                  variant="primary"
                  size="sm"
                  icon={<Plus size={13} />}
                  disabled={uploadingClips || renderActive}
                  onClick={() => clipInputRef.current?.click()}
                >
                  {uploadingClips ? "Menambahkan…" : "Tambah klip"}
                </Button>
              </div>
              <input
                ref={clipInputRef}
                type="file"
                accept="video/mp4,.mp4"
                multiple
                hidden
                onChange={(event) => {
                  const files = Array.from(event.target.files ?? []);
                  if (files.length) void addClipFiles(files, clips.length);
                  event.target.value = "";
                }}
              />
              <p className="hint">
                Kamu juga bisa menyeret file MP4 langsung ke trek Klip di
                timeline. Urutan dan transisi diatur di sana.
              </p>
            </>
          )}

          {inspectorTab === "preset" && (
            <>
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

            </>
          )}

          {inspectorTab === "efek" && (
            <>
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

            </>
          )}

          {inspectorTab === "caption" && (
            <>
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

            </>
          )}

          {inspectorTab === "overlay" && (
            <>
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

            </>
          )}

          {inspectorTab === "audio" && (
            <>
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
            </>
          )}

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

        <div
          className="tl-resize-handle"
          title="Seret untuk mengubah tinggi timeline. Klik dua kali untuk mengembalikan."
          onDoubleClick={() => {
            setTlCollapsed(false);
            try {
              localStorage.removeItem(TL_HEIGHT_KEY);
              localStorage.setItem("tl-collapsed", "0");
            } catch {
              // Abaikan storage lokal tidak tersedia.
            }
            setTlHeight(defaultTimelineHeight());
          }}
          onPointerDown={(event) => {
            if (tlCollapsed) return;
            event.preventDefault();
            const y0 = event.clientY;
            const h0 = tlHeight;
            let latest = h0;
            const el = event.currentTarget;
            el.setPointerCapture(event.pointerId);
            const move = (moveEvent: PointerEvent) => {
              latest = Math.min(540, Math.max(160, h0 + (moveEvent.clientY - y0)));
              setTlHeight(latest);
            };
            const up = () => {
              el.removeEventListener("pointermove", move);
              el.removeEventListener("pointerup", up);
              try {
                localStorage.setItem(TL_HEIGHT_KEY, String(Math.round(latest)));
              } catch {
                // Abaikan storage lokal tidak tersedia.
              }
            };
            el.addEventListener("pointermove", move);
            el.addEventListener("pointerup", up);
          }}
        >
          <span />
          <button
            type="button"
            className="tl-collapse-btn"
            aria-label={tlCollapsed ? "Buka timeline" : "Lipat timeline"}
            aria-expanded={!tlCollapsed}
            title={tlCollapsed ? "Buka timeline" : "Lipat timeline"}
            onPointerDown={(event) => event.stopPropagation()}
            onDoubleClick={(event) => event.stopPropagation()}
            onClick={toggleTimeline}
          >
            {tlCollapsed ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>
        </div>
        <div
          className={`editor-timeline-new${tlCollapsed ? " is-collapsed" : ""}`}
          style={{ height: tlCollapsed ? 50 : tlHeight }}
        >
          <Timeline
            clips={clips}
            durationMs={durationMs}
            nowMs={nowMs}
            cues={project.captions?.cues ?? null}
            voiceUrl={voice?.audioUrl ?? null}
            musicName={project.music?.filename ?? null}
            selectedClipId={selectedClipId}
            onSelectClip={(id) => {
              setSelectedClipId(id);
              if (id) setInspectorTab("klip");
            }}
            onSeek={seekToMs}
            onClipsChange={(next) => setClips(next)}
            onSplitAtPlayhead={() => void splitAtPlayhead()}
            splitDisabled={!canSplit}
            splitTitle={splitTitle}
            onAddFiles={(files, insertIndex) =>
              void addClipFiles(files, insertIndex)
            }
            busy={uploadingClips || renderActive}
            canUndo={historyState.canUndo}
            canRedo={historyState.canRedo}
            onUndo={undo}
            onRedo={redo}
            onRefresh={() => {
              void queryClient.invalidateQueries({
                queryKey: ["projects", project.id],
              });
              void queryClient.invalidateQueries({ queryKey: ["projects"] });
            }}
            overlayTiming={{
              intro: editor.effects.intro.enabled
                ? {
                    durationMs: editor.effects.intro.durationMs,
                    text: editor.effects.intro.text,
                  }
                : null,
              outro: editor.effects.outro.enabled
                ? {
                    durationMs: editor.effects.outro.durationMs,
                    text: editor.effects.outro.text,
                  }
                : null,
              ctaShowLastMs: editor.cta.enabled ? editor.cta.showLastMs : null,
              watermark: editor.watermark.enabled,
            }}
            onOverlayTiming={(patch) => {
              setEditor((current) => {
                let next = current;
                if (patch.introDurationMs !== undefined) {
                  next = {
                    ...next,
                    effects: {
                      ...next.effects,
                      intro: {
                        ...next.effects.intro,
                        durationMs: patch.introDurationMs,
                      },
                    },
                  };
                }
                if (patch.outroDurationMs !== undefined) {
                  next = {
                    ...next,
                    effects: {
                      ...next.effects,
                      outro: {
                        ...next.effects.outro,
                        durationMs: patch.outroDurationMs,
                      },
                    },
                  };
                }
                if (patch.ctaShowLastMs !== undefined) {
                  next = {
                    ...next,
                    cta: { ...next.cta, showLastMs: patch.ctaShowLastMs },
                  };
                }
                return next;
              });
            }}
          />
        </div>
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
            <span>Klips &amp; transisi</span>
            <b>
              {clips.length === 0
                ? "Tanpa klip"
                : `${clips.length} klip${
                    clips
                      .slice(0, -1)
                      .filter((clip) => clip.transitionToNext.type !== "cut")
                      .map((clip) => clip.transitionToNext.type)
                      .reduce<string[]>((acc, type) =>
                        acc.includes(type) ? acc : [...acc, type],
                      [])
                      .join(", ")
                      ? ` · transisi ${clips
                          .slice(0, -1)
                          .filter((clip) => clip.transitionToNext.type !== "cut")
                          .map((clip) => clip.transitionToNext.type)
                          .reduce<string[]>((acc, type) =>
                            acc.includes(type) ? acc : [...acc, type],
                          [])
                          .join(", ")}`
                      : " · tanpa transisi"
                  }`}
            </b>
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

      <Modal
        open={renderResultOpen && Boolean(latestRender?.mp4Url)}
        onClose={() => setRenderResultOpen(false)}
        title="Render selesai"
        description="MP4 dan SRT sudah disimpan di folder renders proyek ini."
        footer={
          <Button variant="quiet" onClick={() => setRenderResultOpen(false)}>
            Tutup
          </Button>
        }
      >
        {latestRender?.mp4Url && (
          <>
            <p className="render-result-meta mono" title={latestRender.filename}>
              {latestRender.filename} · {latestRender.width}×{latestRender.height} ·{" "}
              {formatBytes(latestRender.sizeBytes)} ·{" "}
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
                variant="secondary"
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
          </>
        )}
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

