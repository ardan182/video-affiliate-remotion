import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  AudioLines,
  Blend,
  Camera,
  Check,
  ChevronsLeft,
  ChevronsUp,
  Film,
  FlipHorizontal2,
  Layers,
  Magnet,
  Minus,
  MoveRight,
  Music,
  Plus,
  RefreshCw,
  Redo2,
  Scissors,
  Sparkles,
  Type,
  Undo2,
  Shuffle,
  type LucideIcon,
} from "lucide-react";
import type {
  ClipTransitionType,
  ProjectClip,
} from "../../lib/types";
import { Segmented } from "../ui/Segmented";

export type ClipBox = {
  clip: ProjectClip;
  index: number;
  startMs: number;
  endMs: number;
};

export const layoutClips = (clips: ProjectClip[]): ClipBox[] => {
  let acc = 0;
  return clips.map((clip, index) => {
    const startMs = acc;
    const endMs = startMs + clip.durationMs;
    const transition =
      index < clips.length - 1
        ? clip.transitionToNext
        : { type: "cut" as ClipTransitionType, durationMs: 0 };
    acc = endMs - (transition.type !== "cut" ? transition.durationMs : 0);
    return { clip, index, startMs, endMs };
  });
};

/** Perkecil durasi transisi yang tidak muat di klip tetangga; di bawah 300ms jadi cut. */
export const clampTransitions = (clips: ProjectClip[]): ProjectClip[] =>
  clips.map((clip, index) => {
    if (index === clips.length - 1) {
      return { ...clip, transitionToNext: { type: "cut", durationMs: 0 } };
    }
    const transition = clip.transitionToNext;
    if (transition.type === "cut") return clip;
    const limit = Math.min(
      Math.floor(clip.durationMs / 2),
      Math.floor(clips[index + 1].durationMs / 2),
    );
    const clamped = Math.min(transition.durationMs, limit);
    if (clamped < 300) {
      return { ...clip, transitionToNext: { type: "cut", durationMs: 0 } };
    }
    return clamped === transition.durationMs
      ? clip
      : { ...clip, transitionToNext: { type: transition.type, durationMs: clamped } };
  });

export const EFFECT_LABELS: Record<string, string> = {
  none: "Normal",
  vivid: "Vivid",
  warm: "Hangat",
  cool: "Dingin",
  mono: "Hitam-putih",
  vignette: "Vignette",
};

const TRANSITIONS: {
  id: ClipTransitionType;
  label: string;
  note: string;
  icon: LucideIcon;
}[] = [
  { id: "cut", label: "Potong langsung", note: "Langsung, bawaan setiap sambungan", icon: Scissors },
  { id: "fade", label: "Pudar", note: "Tenang, cocok untuk pergantian suasana", icon: Blend },
  { id: "slide-left", label: "Geser dari kiri", note: "Klip berikutnya masuk dari kiri", icon: ChevronsLeft },
  { id: "slide-up", label: "Geser dari bawah", note: "Klip berikutnya naik dari bawah", icon: ChevronsUp },
  { id: "wipe-right", label: "Sapuan kanan", note: "Sapuan ke kanan membuka klip berikutnya", icon: MoveRight },
  { id: "flip", label: "Balik halaman", note: "Putar singkat, cocok untuk momen penting", icon: FlipHorizontal2 },
];

const transitionMeta = (type: ClipTransitionType) =>
  TRANSITIONS.find((item) => item.id === type) ?? TRANSITIONS[0];

const ROW_H = { ruler: 22, clips: 64, caption: 30, voice: 40, music: 30, overlay: 30 };
const ROW_GAP = 8;
const TICK_STEPS = [1, 2, 5, 10, 15, 30, 60, 120];
const DRAG_PX = 4;
const EDGE_PX = 10;

const formatTick = (sec: number) =>
  `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, "0")}`;

const peaksCache = new Map<string, Promise<number[]>>();
let waveCtx: AudioContext | null = null;

function loadPeaks(url: string): Promise<number[]> {
  const cached = peaksCache.get(url);
  if (cached) return cached;
  const promise = (async () => {
    try {
      const buffer = await (await fetch(url)).arrayBuffer();
      waveCtx ??= new AudioContext();
      const audio = await waveCtx.decodeAudioData(buffer);
      const data = audio.getChannelData(0);
      const buckets = 160;
      const size = Math.max(1, Math.floor(data.length / buckets));
      const out: number[] = [];
      let max = 0;
      for (let b = 0; b < buckets; b++) {
        let peak = 0;
        for (let i = b * size; i < Math.min(data.length, (b + 1) * size); i += 16) {
          peak = Math.max(peak, Math.abs(data[i]));
        }
        out.push(peak);
        max = Math.max(max, peak);
      }
      return max > 0 ? out.map((value) => value / max) : out;
    } catch {
      return [];
    }
  })();
  peaksCache.set(url, promise);
  return promise;
}

const Waveform: React.FC<{ url: string }> = ({ url }) => {
  const [data, setData] = useState<number[]>([]);
  useEffect(() => {
    let alive = true;
    void loadPeaks(url).then((peaks) => {
      if (alive) setData(peaks);
    });
    return () => {
      alive = false;
    };
  }, [url]);
  if (!data.length) return null;
  const d = data
    .map((value, i) => `M${i + 0.5} ${50 - Math.max(3, value * 46)}V${50 + Math.max(3, value * 46)}`)
    .join("");
  return (
    <svg viewBox={`0 0 ${data.length} 100`} preserveAspectRatio="none" className="tl-wave" aria-hidden="true">
      <path d={d} />
    </svg>
  );
};

type OverlayTimingInfo = {
  intro: { durationMs: number; text: string } | null;
  outro: { durationMs: number; text: string } | null;
  ctaShowLastMs: number | null;
  watermark: boolean;
};

type DragState =
  | { kind: "move"; id: string; x0: number; dx: number; moved: boolean; to: number }
  | {
      kind: "resize-right";
      id: string;
      x0: number;
      moved: boolean;
      origDurationMs: number;
      origSourceInMs: number;
      origStartMs: number;
    };

export const Timeline: React.FC<{
  clips: ProjectClip[];
  durationMs: number;
  nowMs: number;
  cues: { startMs: number; endMs: number; text: string }[] | null;
  voiceUrl: string | null;
  musicName: string | null;
  selectedClipId: string | null;
  onSelectClip: (id: string | null) => void;
  onSeek: (ms: number) => void;
  onClipsChange: (next: ProjectClip[]) => void;
  onSplitAtPlayhead: () => void;
  splitDisabled: boolean;
  splitTitle: string;
  onAddFiles: (files: File[], insertIndex: number) => void;
  busy: boolean;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onRefresh: () => void;
  overlayTiming: OverlayTimingInfo;
  onOverlayTiming: (patch: {
    introDurationMs?: number;
    outroDurationMs?: number;
    ctaShowLastMs?: number;
  }) => void;
}> = ({
  clips,
  durationMs,
  nowMs,
  cues,
  voiceUrl,
  musicName,
  selectedClipId,
  onSelectClip,
  onSeek,
  onClipsChange,
  onSplitAtPlayhead,
  splitDisabled,
  splitTitle,
  onAddFiles,
  busy,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onRefresh,
  overlayTiming,
  onOverlayTiming,
}) => {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const labelsRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const skipClickRef = useRef(false);
  const [width, setWidth] = useState(900);
  const [zoom, setZoom] = useState(1);
  const [magnet, setMagnet] = useState<boolean>(() => {
    try {
      return localStorage.getItem("tl-magnet") !== "0";
    } catch {
      return true;
    }
  });
  const [previewClips, setPreviewClips] = useState<ProjectClip[] | null>(null);
  const [drag, setDrag] = useState<DragState | null>(null);
  const [snapMs, setSnapMs] = useState<number | null>(null);
  const [dropActive, setDropActive] = useState(false);
  const [openTrans, setOpenTrans] = useState<{
    index: number;
    rect: DOMRect;
  } | null>(null);
  const [transScope, setTransScope] = useState<"one" | "all" | "random">("one");
  const [pool, setPool] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem("tl-transition-pool");
      const parsed = raw ? (JSON.parse(raw) as string[]) : null;
      return parsed && parsed.length ? parsed : ["fade", "slide-left", "flip"];
    } catch {
      return ["fade", "slide-left", "flip"];
    }
  });
  const [overlayDrag, setOverlayDrag] = useState<{
    which: "intro" | "outro" | "cta";
    x0: number;
    origMs: number;
    previewMs: number;
  } | null>(null);

  const effectiveClips = previewClips ?? clips;
  const boxes = useMemo(() => layoutClips(effectiveClips), [effectiveClips]);
  const clipsEndMs = boxes.length ? boxes[boxes.length - 1].endMs : 0;
  const extentMs = Math.max(durationMs, clipsEndMs, 1000);
  const extentSec = extentMs / 1000;
  const pps = Math.max(2, ((width - 16) / Math.max(extentSec, 1)) * zoom);
  const innerWidth = extentMs / 1000 * pps + 16;

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const observer = new ResizeObserver(() => setWidth(el.clientWidth || 900));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem("tl-magnet", magnet ? "1" : "0");
    } catch {
      // Abaikan storage lokal tidak tersedia.
    }
  }, [magnet]);

  useEffect(() => {
    try {
      localStorage.setItem("tl-transition-pool", JSON.stringify(pool));
    } catch {
      // Abaikan.
    }
  }, [pool]);

  useEffect(() => {
    if (!openTrans) return;
    const onDown = (event: PointerEvent) => {
      const target = event.target as HTMLElement;
      if (target.closest(".tl-trans-pop") || target.closest(".tl-trans-btn")) return;
      setOpenTrans(null);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpenTrans(null);
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [openTrans]);

  const ticks = useMemo(() => {
    const step = TICK_STEPS.find((s) => s * pps >= 70) ?? 120;
    const list: number[] = [];
    for (let s = 0; s <= extentSec + 1e-3; s += step) list.push(s);
    return list;
  }, [pps, extentSec]);

  const snapPoints = (exceptId?: string): number[] => {
    if (!magnet) return [];
    const points = [0, nowMs];
    for (const box of boxes) {
      if (box.clip.id === exceptId) continue;
      points.push(box.startMs, box.endMs);
    }
    return points;
  };

  const snapTo = (valueMs: number, points: number[]): number | null => {
    const threshold = 8 / pps * 1000;
    let best: number | null = null;
    for (const point of points) {
      if (Math.abs(point - valueMs) <= threshold) {
        if (best === null || Math.abs(point - valueMs) < Math.abs(best - valueMs)) {
          best = point;
        }
      }
    }
    return best;
  };

  const seekFromClientX = (clientX: number) => {
    const el = scrollerRef.current;
    if (!el) return;
    const x = clientX - el.getBoundingClientRect().left + el.scrollLeft - 8;
    onSeek(Math.min(extentMs, Math.max(0, (x / pps) * 1000)));
  };

  const targetIndexOf = (id: string, dx: number): number => {
    const mine = boxes.find((box) => box.clip.id === id);
    if (!mine) return 0;
    const center = ((mine.startMs + mine.endMs) / 2 / 1000) * pps + dx;
    return boxes.filter(
      (box) =>
        box.clip.id !== id &&
        ((box.startMs + box.endMs) / 2 / 1000) * pps < center,
    ).length;
  };

  const onCardPointerDown = (event: ReactPointerEvent, box: ClipBox) => {
    if (busy || event.button !== 0) return;
    event.stopPropagation();
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    const x = event.clientX - rect.left;
    const widthPx = rect.width;
    if (x >= widthPx - EDGE_PX && box.index < boxes.length) {
      setDrag({
        kind: "resize-right",
        id: box.clip.id,
        x0: event.clientX,
        moved: false,
        origDurationMs: box.clip.durationMs,
        origSourceInMs: box.clip.sourceInMs,
        origStartMs: box.startMs,
      });
    } else {
      setDrag({
        kind: "move",
        id: box.clip.id,
        x0: event.clientX,
        dx: 0,
        moved: false,
        to: box.index,
      });
    }
  };

  const onCardPointerMove = (event: ReactPointerEvent, box: ClipBox) => {
    if (!drag || drag.id !== box.clip.id) return;
    const dx = event.clientX - drag.x0;
    if (!drag.moved && Math.abs(dx) < DRAG_PX) return;
    if (drag.kind === "move") {
      setDrag({ ...drag, moved: true, dx, to: targetIndexOf(box.clip.id, dx) });
      return;
    }
    const dtMs = (dx / pps) * 1000;
    const maxDuration = box.clip.sourceDurationMs - drag.origSourceInMs;
    let nextDuration = Math.round(
      Math.min(maxDuration, Math.max(1000, drag.origDurationMs + dtMs)) / 100,
    ) * 100;
    let guide: number | null = null;
    if (magnet) {
      const endCandidate = drag.origStartMs + nextDuration;
      const hit = snapTo(endCandidate, snapPoints(box.clip.id));
      if (hit !== null && hit > drag.origStartMs) {
        const snapped = hit - drag.origStartMs;
        if (snapped >= 1000 && snapped <= maxDuration) {
          nextDuration = snapped;
          guide = hit;
        }
      }
    }
    setDrag({ ...drag, moved: true });
    setSnapMs(guide);
    setPreviewClips(
      clampTransitions(
        effectiveClips.map((clip) =>
          clip.id === box.clip.id ? { ...clip, durationMs: nextDuration } : clip,
        ),
      ),
    );
  };

  const onCardPointerUp = (box: ClipBox) => {
    const currentDrag = drag;
    setDrag(null);
    setSnapMs(null);
    if (!currentDrag?.moved) {
      setPreviewClips(null);
      return;
    }
    skipClickRef.current = true;
    window.setTimeout(() => {
      skipClickRef.current = false;
    }, 0);
    if (currentDrag.kind === "move") {
      const from = effectiveClips.findIndex((clip) => clip.id === box.clip.id);
      if (from < 0) return;
      const next = [...effectiveClips];
      const [movedClip] = next.splice(from, 1);
      next.splice(Math.min(currentDrag.to, next.length), 0, movedClip);
      onClipsChange(clampTransitions(next));
    } else if (previewClips) {
      onClipsChange(previewClips);
    }
    setPreviewClips(null);
  };

  const applyClips = (next: ProjectClip[]) => {
    onClipsChange(clampTransitions(next));
  };

  const pickTransition = (type: ClipTransitionType) => {
    if (!openTrans) return;
    const index = openTrans.index;
    if (transScope === "random") {
      setPool((current) =>
        current.includes(type)
          ? current.filter((item) => item !== type)
          : [...current, type],
      );
      return;
    }
    if (transScope === "all") {
      applyClips(
        effectiveClips.map((clip, i) =>
          i < effectiveClips.length - 1
            ? {
                ...clip,
                transitionToNext: {
                  type,
                  durationMs:
                    type === "cut"
                      ? 0
                      : clip.transitionToNext.type === "cut"
                        ? 500
                        : clip.transitionToNext.durationMs,
                },
              }
            : clip,
        ),
      );
    } else {
      applyClips(
        effectiveClips.map((clip, i) =>
          i === index
            ? {
                ...clip,
                transitionToNext: {
                  type,
                  durationMs:
                    type === "cut"
                      ? 0
                      : clip.transitionToNext.type === "cut" ||
                          clip.transitionToNext.durationMs < 300
                        ? 500
                        : clip.transitionToNext.durationMs,
                },
              }
            : clip,
        ),
      );
    }
    setOpenTrans(null);
  };

  const shuffleTransitions = () => {
    if (!pool.length || effectiveClips.length < 2) return;
    const joints = effectiveClips.length - 1;
    const picks: string[] = [];
    for (let i = 0; i < joints; i++) {
      const choices =
        pool.length > 1 ? pool.filter((id) => id !== picks[i - 1]) : pool;
      picks.push(choices[Math.floor(Math.random() * choices.length)]);
    }
    applyClips(
      effectiveClips.map((clip, i) => {
        if (i >= joints) return clip;
        const type = picks[i] as ClipTransitionType;
        return {
          ...clip,
          transitionToNext: {
            type,
            durationMs:
              type === "cut"
                ? 0
                : clip.transitionToNext.type === "cut"
                  ? 500
                  : clip.transitionToNext.durationMs,
          },
        };
      }),
    );
    setOpenTrans(null);
  };

  const setTransitionDuration = (durationMs: number) => {
    if (!openTrans) return;
    const index = openTrans.index;
    if (transScope === "all") {
      applyClips(
        effectiveClips.map((clip, i) =>
          i < effectiveClips.length - 1 && clip.transitionToNext.type !== "cut"
            ? { ...clip, transitionToNext: { ...clip.transitionToNext, durationMs } }
            : clip,
        ),
      );
    } else {
      applyClips(
        effectiveClips.map((clip, i) =>
          i === index
            ? { ...clip, transitionToNext: { ...clip.transitionToNext, durationMs } }
            : clip,
        ),
      );
    }
  };

  const currentTransition = openTrans
    ? effectiveClips[openTrans.index]?.transitionToNext ?? { type: "cut" as ClipTransitionType, durationMs: 0 }
    : { type: "cut" as ClipTransitionType, durationMs: 0 };

  const onOverlayChipDown = (
    event: ReactPointerEvent,
    which: "intro" | "outro" | "cta",
    ms: number,
  ) => {
    if (busy || event.button !== 0) return;
    event.stopPropagation();
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    setOverlayDrag({ which, x0: event.clientX, origMs: ms, previewMs: ms });
  };

  const onOverlayChipMove = (event: ReactPointerEvent) => {
    if (!overlayDrag) return;
    const dtMs = ((event.clientX - overlayDrag.x0) / pps) * 1000;
    let next = overlayDrag.origMs;
    if (overlayDrag.which === "intro") {
      next = Math.min(5000, Math.max(800, Math.round((overlayDrag.origMs + dtMs) / 100) * 100));
    } else if (overlayDrag.which === "outro") {
      next = Math.min(5000, Math.max(800, Math.round((overlayDrag.origMs - dtMs) / 100) * 100));
    } else {
      next = Math.min(15000, Math.max(0, Math.round((overlayDrag.origMs - dtMs) / 100) * 100));
    }
    setOverlayDrag({ ...overlayDrag, previewMs: next });
  };

  const onOverlayChipUp = () => {
    if (!overlayDrag) return;
    const { which, previewMs } = overlayDrag;
    setOverlayDrag(null);
    if (which === "intro") onOverlayTiming({ introDurationMs: previewMs });
    else if (which === "outro") onOverlayTiming({ outroDurationMs: previewMs });
    else onOverlayTiming({ ctaShowLastMs: previewMs });
  };

  const introMs: number | null = overlayTiming.intro
    ? overlayDrag?.which === "intro"
      ? overlayDrag.previewMs
      : overlayTiming.intro.durationMs
    : null;
  const outroMs: number | null = overlayTiming.outro
    ? overlayDrag?.which === "outro"
      ? overlayDrag.previewMs
      : overlayTiming.outro.durationMs
    : null;
  const ctaMs: number | null = (() => {
    const base = overlayTiming.ctaShowLastMs;
    if (base === null || base === undefined) return null;
    return overlayDrag?.which === "cta" ? overlayDrag.previewMs : base;
  })();

  const dropInsertIndex = (clientX: number): number => {
    const el = scrollerRef.current;
    if (!el) return effectiveClips.length;
    const x = clientX - el.getBoundingClientRect().left + el.scrollLeft - 8;
    let index = 0;
    for (const box of boxes) {
      const center = ((box.startMs + box.endMs) / 2 / 1000) * pps;
      if (center < x) index = box.index + 1;
    }
    return index;
  };

  const toolBtn =
    "tl-tool-btn" as const;

  return (
    <section className={`tl${dropActive ? " is-drop" : ""}`}>
      <div className="tl-toolbar">
        <button
          type="button"
          className={toolBtn}
          aria-label="Batalkan"
          title="Batalkan (Ctrl+Z)"
          disabled={!canUndo || busy}
          onClick={onUndo}
        >
          <Undo2 size={15} />
        </button>
        <button
          type="button"
          className={toolBtn}
          aria-label="Ulangi"
          title="Ulangi (Ctrl+Y)"
          disabled={!canRedo || busy}
          onClick={onRedo}
        >
          <Redo2 size={15} />
        </button>
        <span className="tl-divider" />
        <button
          type="button"
          className="tl-tool-text"
          title={splitTitle}
          disabled={splitDisabled || busy}
          onClick={onSplitAtPlayhead}
        >
          <Scissors size={13} /> Potong
        </button>
        <button
          type="button"
          className={`tl-tool-text${magnet ? " is-on" : ""}`}
          aria-pressed={magnet}
          title={
            magnet
              ? "Magnet aktif: ujung klip menempel ke playhead dan sambungan klip."
              : "Magnet mati. Klik supaya ujung klip menempel ke playhead dan sambungan klip."
          }
          onClick={() => setMagnet((value) => !value)}
        >
          <Magnet size={13} /> Magnet
        </button>
        <span className="tl-spacer" />
        <span className="tl-hint">
          Seret klip untuk urutan · tarik ujung kanan untuk durasi · tombol bulat untuk transisi
        </span>
        <button
          type="button"
          className="tl-tool-text"
          title="Muat ulang data proyek dan media dari penyimpanan"
          onClick={onRefresh}
        >
          <RefreshCw size={13} /> Segarkan
        </button>
        <span className="tl-zoom">
          <span>Zoom</span>
          <button
            type="button"
            className={toolBtn}
            aria-label="Perkecil timeline"
            onClick={() => setZoom((value) => Math.max(1, value - 0.5))}
          >
            <Minus size={14} />
          </button>
          <input
            type="range"
            min={1}
            max={8}
            step={0.25}
            value={zoom}
            aria-label="Zoom timeline"
            onChange={(event) => setZoom(Number(event.target.value))}
          />
          <button
            type="button"
            className={toolBtn}
            aria-label="Perbesar timeline"
            onClick={() => setZoom((value) => Math.min(8, value + 0.5))}
          >
            <Plus size={14} />
          </button>
        </span>
      </div>

      <div className="tl-body">
        <div className="tl-labels" ref={labelsRef} style={{ gap: ROW_GAP }}>
          <span className="tl-label-row" style={{ height: ROW_H.ruler }} />
          <span className="tl-label-row" style={{ height: ROW_H.clips }}>
            <Film size={15} /> Klip
          </span>
          <span className="tl-label-row" style={{ height: ROW_H.caption }}>
            <Type size={15} /> Caption
          </span>
          <span className="tl-label-row" style={{ height: ROW_H.voice }}>
            <AudioLines size={15} /> Suara TTS
          </span>
          <span className="tl-label-row" style={{ height: ROW_H.music }}>
            <Music size={15} /> Musik
          </span>
          <span className="tl-label-row" style={{ height: ROW_H.overlay }}>
            <Layers size={15} /> Overlay
          </span>
        </div>

        <div
          className="tl-scroll"
          ref={scrollerRef}
          onScroll={(event) => {
            const labels = labelsRef.current;
            if (labels) labels.scrollTop = event.currentTarget.scrollTop;
          }}
          onPointerDown={(event) => {
            if (busy) return;
            const el = event.currentTarget;
            el.setPointerCapture(event.pointerId);
            seekFromClientX(event.clientX);
          }}
          onPointerMove={(event) => {
            if (event.buttons === 1 && !busy && !drag && !overlayDrag) {
              seekFromClientX(event.clientX);
            }
          }}
          onDragOver={(event) => {
            event.preventDefault();
            setDropActive(true);
          }}
          onDragLeave={() => setDropActive(false)}
          onDrop={(event) => {
            event.preventDefault();
            setDropActive(false);
            const files = Array.from(event.dataTransfer.files).filter(
              (file) =>
                file.type === "video/mp4" ||
                file.name.toLowerCase().endsWith(".mp4"),
            );
            if (files.length) {
              onAddFiles(files, dropInsertIndex(event.clientX));
            }
          }}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="video/mp4,.mp4"
            multiple
            hidden
            onChange={(event) => {
              const files = Array.from(event.target.files ?? []);
              if (files.length) onAddFiles(files, effectiveClips.length);
              event.target.value = "";
            }}
          />
          <div
            className="tl-content"
            style={{ width: innerWidth, gap: ROW_GAP }}
          >
            <div className="tl-ruler" style={{ height: ROW_H.ruler }}>
              {ticks.map((sec) => (
                <span
                  key={sec}
                  className="tl-tick"
                  style={{ left: sec * pps }}
                >
                  {formatTick(sec)}
                </span>
              ))}
            </div>

            <div className="tl-track" style={{ height: ROW_H.clips }}>
              {boxes.length === 0 && (
                <button
                  type="button"
                  className="tl-empty"
                  onClick={() => fileInputRef.current?.click()}
                >
                  <Plus size={16} /> Seret video MP4 ke sini atau klik untuk menambah klip
                </button>
              )}
              {boxes.map((box) => {
                const selected = box.clip.id === selectedClipId;
                const dragged =
                  drag?.kind === "move" && drag.id === box.clip.id && drag.moved;
                const overflowPct =
                  box.endMs > durationMs && durationMs > box.startMs
                    ? ((durationMs - box.startMs) / box.clip.durationMs) * 100
                    : box.startMs >= durationMs
                      ? 0
                      : null;
                const meta = transitionMeta(box.clip.transitionToNext.type);
                const TransIcon = meta.icon;
                return (
                  <div
                    key={box.clip.id}
                    role="button"
                    tabIndex={0}
                    aria-label={`Klip ${box.index + 1} ${box.clip.title}`}
                    aria-pressed={selected}
                    title="Klik untuk memilih, seret untuk memindah urutan, tarik ujung kanan untuk mengubah durasi"
                    className={`tl-card${selected ? " is-selected" : ""}${dragged ? " is-dragging" : ""}`}
                    style={{
                      left: (box.startMs / 1000) * pps + 1,
                      width: Math.max(28, (box.clip.durationMs / 1000) * pps - 3),
                      transform:
                        drag?.kind === "move" && drag.id === box.clip.id && drag.moved
                          ? `translateX(${drag.dx}px)`
                          : undefined,
                    }}
                    onPointerDown={(event) => onCardPointerDown(event, box)}
                    onPointerMove={(event) => onCardPointerMove(event, box)}
                    onPointerUp={() => onCardPointerUp(box)}
                    onPointerCancel={() => {
                      setDrag(null);
                      setPreviewClips(null);
                      setSnapMs(null);
                    }}
                    onClick={() => {
                      if (skipClickRef.current) return;
                      onSelectClip(box.clip.id);
                      onSeek(box.startMs);
                    }}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") {
                        onSelectClip(box.clip.id);
                        onSeek(box.startMs);
                      }
                    }}
                  >
                    <span
                      className="tl-thumb"
                      style={
                        box.clip.posterUrl
                          ? { backgroundImage: `url(${box.clip.posterUrl})` }
                          : undefined
                      }
                    >
                      {box.clip.hasAudio && (
                        <span className="tl-thumb-badge">
                          <Film size={10} />
                        </span>
                      )}
                    </span>
                    <span className="tl-card-meta">
                      <span className="tl-card-title">
                        <b>{String(box.index + 1).padStart(2, "0")}</b>
                        <span className="tl-card-name">{box.clip.title}</span>
                      </span>
                      <span className="tl-card-sub">
                        {`${(box.clip.durationMs / 1000).toFixed(1).replace(".", ",")} dtk`}
                        {box.clip.effect !== "none" && (
                          <span title={`Efek warna: ${EFFECT_LABELS[box.clip.effect]}`}>
                            <Sparkles size={12} />
                          </span>
                        )}
                        {box.clip.motionPreset !== "inherit" &&
                          box.clip.motionPreset !== "none" && (
                            <span title={`Kamera: ${box.clip.motionPreset} (${box.clip.motionStrength})`}>
                              <Camera size={12} />
                            </span>
                          )}
                        {box.clip.transitionToNext.type !== "cut" && (
                          <span title={`Transisi: ${meta.label}`}>
                            <TransIcon size={12} />
                          </span>
                        )}
                      </span>
                    </span>
                    {overflowPct !== null && (
                      <span
                        className="tl-hatch"
                        style={{ left: `${overflowPct}%` }}
                        title="Bagian ini melewati durasi VO dan tidak ikut masuk render"
                      />
                    )}
                    <span className="tl-card-edge" aria-hidden="true" />
                  </div>
                );
              })}
              {drag?.kind === "move" && drag.moved && (
                <span
                  className="tl-drop-line"
                  style={{
                    left:
                      ((drag.to < boxes.length
                        ? boxes[drag.to].startMs
                        : clipsEndMs) /
                        1000) *
                      pps,
                  }}
                />
              )}
              {!drag &&
                boxes.slice(1).map((box, i) => {
                  const prev = boxes[i];
                  const meta = transitionMeta(prev.clip.transitionToNext.type);
                  const Icon = meta.icon;
                  const x = ((prev.endMs + box.startMs) / 2 / 1000) * pps;
                  return (
                    <button
                      key={`tr-${prev.clip.id}`}
                      type="button"
                      className={`tl-trans-btn${prev.clip.transitionToNext.type !== "cut" ? " is-set" : ""}`}
                      style={{ left: x }}
                      aria-label={`Transisi dari "${prev.clip.title}" ke "${box.clip.title}": ${meta.label}`}
                      title={`Transisi: ${meta.label}`}
                      onPointerDown={(event) => event.stopPropagation()}
                      onClick={(event) => {
                        const rect = event.currentTarget.getBoundingClientRect();
                        setOpenTrans((current) =>
                          current?.index === i ? null : { index: i, rect },
                        );
                      }}
                    >
                      <Icon size={14} strokeWidth={2.4} />
                    </button>
                  );
                })}
              {boxes.length > 0 && (
                <button
                  type="button"
                  className="tl-add-clip"
                  style={{ left: (clipsEndMs / 1000) * pps + 10 }}
                  disabled={busy}
                  onClick={() => fileInputRef.current?.click()}
                >
                  <Plus size={14} /> Tambah klip
                </button>
              )}
            </div>

            <div className="tl-track" style={{ height: ROW_H.caption }}>
              {(cues ?? []).map((cue, index) => (
                <span
                  key={index}
                  className="tl-cue"
                  style={{
                    left: (cue.startMs / 1000) * pps + 1,
                    width: Math.max(4, ((cue.endMs - cue.startMs) / 1000) * pps - 2),
                  }}
                  title={cue.text}
                >
                  <span>{cue.text}</span>
                </span>
              ))}
              {(!cues || cues.length === 0) && (
                <span className="tl-track-empty">Caption belum dibuat</span>
              )}
            </div>

            <div className="tl-track" style={{ height: ROW_H.voice }}>
              {voiceUrl ? (
                <span
                  className="tl-voice"
                  style={{
                    width: Math.max(10, (durationMs / 1000) * pps - 2),
                  }}
                  title="Voiceover"
                >
                  <Waveform url={voiceUrl} />
                </span>
              ) : (
                <span className="tl-track-empty">VO belum dibuat</span>
              )}
            </div>

            <div className="tl-track" style={{ height: ROW_H.music }}>
              {musicName ? (
                <span
                  className="tl-music"
                  style={{
                    width: Math.max(10, (durationMs / 1000) * pps - 2),
                  }}
                  title={musicName}
                >
                  <Music size={13} />
                  <span>{musicName}</span>
                </span>
              ) : (
                <span className="tl-track-empty">Tanpa musik</span>
              )}
            </div>

            <div className="tl-track" style={{ height: ROW_H.overlay }}>
              {overlayTiming.watermark && (
                <span
                  className="tl-chip tl-chip-watermark"
                  style={{ width: Math.max(10, (durationMs / 1000) * pps - 2) }}
                  title="Watermark sepanjang video"
                >
                  Watermark
                </span>
              )}
              {overlayTiming.intro && introMs && (
                <span
                  className="tl-chip tl-chip-intro"
                  style={{ width: Math.max(12, (introMs / 1000) * pps - 2) }}
                  title={`Intro: ${overlayTiming.intro.text || "Selamat datang"} — tarik ujung kanan untuk durasi`}
                  onPointerDown={(event) =>
                    onOverlayChipDown(event, "intro", overlayTiming.intro!.durationMs)
                  }
                  onPointerMove={onOverlayChipMove}
                  onPointerUp={onOverlayChipUp}
                >
                  Intro
                </span>
              )}
              {overlayTiming.outro && outroMs && (
                <span
                  className="tl-chip tl-chip-outro"
                  style={{
                    left: Math.max(0, ((durationMs - outroMs) / 1000) * pps),
                    width: Math.max(12, (outroMs / 1000) * pps - 2),
                  }}
                  title={`Outro: ${overlayTiming.outro.text || "Terima kasih"} — tarik ujung kiri untuk durasi`}
                  onPointerDown={(event) =>
                    onOverlayChipDown(event, "outro", overlayTiming.outro!.durationMs)
                  }
                  onPointerMove={onOverlayChipMove}
                  onPointerUp={onOverlayChipUp}
                >
                  Outro
                </span>
              )}
              {ctaMs !== null && ctaMs !== undefined && ctaMs > 0 && (
                <span
                  className="tl-chip tl-chip-cta"
                  style={{
                    left: Math.max(0, ((durationMs - ctaMs) / 1000) * pps),
                    width: Math.max(12, (ctaMs / 1000) * pps - 2),
                  }}
                  title="CTA di akhir — tarik ujung kiri untuk lama tampil"
                  onPointerDown={(event) =>
                    onOverlayChipDown(event, "cta", overlayTiming.ctaShowLastMs ?? 0)
                  }
                  onPointerMove={onOverlayChipMove}
                  onPointerUp={onOverlayChipUp}
                >
                  CTA
                </span>
              )}
            </div>

            <div className="tl-playhead-wrap">
              <span
                className="tl-playhead"
                style={{ left: (nowMs / 1000) * pps }}
              >
                <span className="tl-playhead-handle" />
              </span>
              {snapMs !== null && (
                <span
                  className="tl-snap-guide"
                  style={{ left: (snapMs / 1000) * pps - 1 }}
                />
              )}
            </div>
          </div>
        </div>
      </div>

      {openTrans && (
        <div
          className="tl-trans-pop"
          style={{
            left: Math.max(
              8,
              Math.min(
                openTrans.rect.left + openTrans.rect.width / 2 - 170,
                window.innerWidth - 348,
              ),
            ),
            top: Math.min(openTrans.rect.bottom + 8, window.innerHeight - 460),
          }}
          role="dialog"
          aria-label="Pilih transisi"
        >
          <p className="tl-trans-pop-title">
            Transisi {effectiveClips[openTrans.index]?.title ?? ""} →{" "}
            {effectiveClips[openTrans.index + 1]?.title ?? ""}
          </p>
          <Segmented
            value={transScope}
            ariaLabel="Lingkup transisi"
            options={[
              { value: "one", label: "Sambungan ini" },
              { value: "all", label: "Semua" },
              { value: "random", label: "Acak" },
            ]}
            onChange={(value) => setTransScope(value)}
          />
          <p className="tl-trans-pop-hint">
            {transScope === "one"
              ? "Pilihan di bawah hanya untuk sambungan ini."
              : transScope === "all"
                ? `Pilihan di bawah mengganti ${Math.max(0, effectiveClips.length - 1)} sambungan sekaligus.`
                : "Centang transisi yang boleh dipakai. Sambungan berurutan tidak mendapat transisi yang sama."}
          </p>
          {transScope === "random" && (
            <button
              type="button"
              className="tl-trans-random"
              disabled={!pool.length}
              onClick={shuffleTransitions}
            >
              <Shuffle size={14} /> Acak {Math.max(0, effectiveClips.length - 1)}{" "}
              sambungan
            </button>
          )}
          <div className="tl-trans-list">
            {TRANSITIONS.map((item) => {
              const Icon = item.icon;
              const random = transScope === "random";
              const on = random
                ? pool.includes(item.id)
                : item.id === currentTransition.type;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`tl-trans-row${on ? " is-on" : ""}`}
                  aria-pressed={on}
                  onClick={() => pickTransition(item.id)}
                >
                  <span className="tl-trans-row-icon">
                    <Icon size={17} />
                  </span>
                  <span className="tl-trans-row-text">
                    <b>{item.label}</b>
                    <small>{item.note}</small>
                  </span>
                  {random ? (
                    <span className={`tl-trans-check${on ? " is-on" : ""}`}>
                      {on && <Check size={12} strokeWidth={3} />}
                    </span>
                  ) : (
                    <span className={`tl-trans-radio${on ? " is-on" : ""}`} />
                  )}
                </button>
              );
            })}
          </div>
          {transScope !== "random" && currentTransition.type !== "cut" && (
            <div className="tl-trans-duration">
              <label htmlFor="tl-trans-dur">Durasi transisi</label>
              <input
                id="tl-trans-dur"
                type="range"
                min={300}
                max={2000}
                step={100}
                value={currentTransition.durationMs || 500}
                onChange={(event) =>
                  setTransitionDuration(Number(event.target.value))
                }
              />
              <span className="mono">
                {((currentTransition.durationMs || 500) / 1000)
                  .toFixed(1)
                  .replace(".", ",")}{" "}
                dtk
              </span>
            </div>
          )}
        </div>
      )}

    </section>
  );
};
