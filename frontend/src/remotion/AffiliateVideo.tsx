import React from "react";
import {
  AbsoluteFill,
  Audio,
  Freeze,
  Loop,
  OffthreadVideo,
  Sequence,
  Video,
  getRemotionEnvironment,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import {
  TransitionSeries,
  springTiming,
  type TransitionPresentation,
} from "@remotion/transitions";
import { fade } from "@remotion/transitions/fade";
import { slide } from "@remotion/transitions/slide";
import { wipe } from "@remotion/transitions/wipe";
import { flip } from "@remotion/transitions/flip";
import type {
  AffiliateVideoProps,
  CameraMotion,
  CaptionCue,
  CardStyle,
  CardTransition,
  ClipEffectName,
  ClipScene,
  EffectsSettings,
} from "./types";

const findActiveCue = (
  cues: CaptionCue[],
  timeMs: number,
): CaptionCue | null => {
  for (const cue of cues) {
    if (timeMs >= cue.startMs && timeMs < cue.endMs) {
      return cue;
    }
  }
  return null;
};

const findActiveWordIndex = (
  words: AffiliateVideoProps["captions"],
  cue: CaptionCue,
  timeMs: number,
): number => {
  if (!words) return -1;
  for (const wordIndex of cue.wordIndexes) {
    const word = words.words[wordIndex];
    if (word && timeMs >= word.startMs && timeMs < word.endMs) {
      return wordIndex;
    }
  }
  return -1;
};

const DEFAULT_EFFECTS: EffectsSettings = {
  captionAnimation: "pop",
  ctaAnimation: "pop",
  cameraMotion: "none",
  intensity: 60,
  intro: { enabled: false, text: "", durationMs: 2000, transition: "fade" },
  outro: { enabled: false, text: "", durationMs: 3000, transition: "fade" },
};

const normalizeCard = (
  card: Partial<CardStyle> | undefined,
  fallbackDurationMs: number,
): CardStyle => ({
  enabled: false,
  text: "",
  durationMs: fallbackDurationMs,
  transition: "fade",
  ...(card ?? {}),
});

const normalizeEffects = (
  effects: Partial<EffectsSettings> | undefined,
): EffectsSettings => ({
  ...DEFAULT_EFFECTS,
  ...(effects ?? {}),
  intro: normalizeCard(effects?.intro, 2000),
  outro: normalizeCard(effects?.outro, 3000),
});

const presentationFor = (
  transition: CardTransition | "cut",
): TransitionPresentation<Record<string, unknown>> => {
  switch (transition) {
    case "slide-left":
      return slide({ direction: "from-left" }) as TransitionPresentation<
        Record<string, unknown>
      >;
    case "slide-up":
      return slide({ direction: "from-bottom" }) as TransitionPresentation<
        Record<string, unknown>
      >;
    case "wipe-right":
      return wipe({ direction: "from-left" }) as TransitionPresentation<
        Record<string, unknown>
      >;
    case "flip":
      return flip({ direction: "from-right" }) as TransitionPresentation<
        Record<string, unknown>
      >;
    case "fade":
    default:
      return fade() as TransitionPresentation<Record<string, unknown>>;
  }
};

const CardScene: React.FC<{
  text: string;
  accent: string;
  width: number;
}> = ({ text, accent, width }) => (
  <AbsoluteFill
    style={{
      background: `radial-gradient(circle at 18% 12%, ${accent}40, transparent 48%), radial-gradient(circle at 85% 88%, ${accent}2e, transparent 50%), linear-gradient(160deg, #262019 0%, #171310 55%, #100d0b 100%)`,
      justifyContent: "center",
      alignItems: "center",
      padding: "0 9%",
    }}
  >
    <div
      style={{
        width: "18%",
        height: Math.max(5, Math.round(width * 0.012)),
        borderRadius: 999,
        background: accent,
        marginBottom: Math.round(width * 0.045),
      }}
    />
    <div
      style={{
        fontFamily: "'Plus Jakarta Sans', sans-serif",
        fontWeight: 800,
        fontSize: Math.round(width * 0.088),
        lineHeight: 1.15,
        color: "#ffffff",
        textAlign: "center",
        textShadow: "0 4px 18px rgba(0,0,0,0.5)",
      }}
    >
      {text}
    </div>
  </AbsoluteFill>
);

const TransparentScene: React.FC = () => (
  <AbsoluteFill style={{ backgroundColor: "transparent" }} />
);

/**
 * Kartu intro/outro sebagai overlay di atas footage. Tidak mengubah durasi
 * total: kartu menempati awal/akhir komposisi dan bertransisi keluar/masuk
 * ke scene transparan yang menampakkan lapisan di bawahnya.
 */
const CardOverlay: React.FC<{
  side: "intro" | "outro";
  cardFrames: number;
  text: string;
  card: CardStyle;
  accent: string;
  width: number;
  totalFrames: number;
}> = ({ side, cardFrames, text, card, accent, width, totalFrames }) => {
  if (cardFrames < 18) return null;
  const transitionFrames = Math.max(
    3,
    Math.min(Math.round(cardFrames / 3), 15),
  );
  const presentation = presentationFor(card.transition);
  const timing = springTiming({ durationInFrames: transitionFrames });
  const cardScene = <CardScene text={text} accent={accent} width={width} />;
  const transparentScene = <TransparentScene />;

  return (
    <Sequence
      from={side === "intro" ? 0 : totalFrames - cardFrames}
      durationInFrames={cardFrames}
    >
      <TransitionSeries>
        {side === "intro" ? (
          <>
            <TransitionSeries.Sequence durationInFrames={cardFrames - 1}>
              {cardScene}
            </TransitionSeries.Sequence>
            <TransitionSeries.Transition
              presentation={presentation}
              timing={timing}
            />
            <TransitionSeries.Sequence
              durationInFrames={transitionFrames + 1}
            >
              {transparentScene}
            </TransitionSeries.Sequence>
          </>
        ) : (
          <>
            <TransitionSeries.Sequence
              durationInFrames={transitionFrames + 1}
            >
              {transparentScene}
            </TransitionSeries.Sequence>
            <TransitionSeries.Transition
              presentation={presentation}
              timing={timing}
            />
            <TransitionSeries.Sequence durationInFrames={cardFrames - 1}>
              {cardScene}
            </TransitionSeries.Sequence>
          </>
        )}
      </TransitionSeries>
    </Sequence>
  );
};

const EFFECT_FILTERS: Record<ClipEffectName, string | undefined> = {
  none: undefined,
  vivid: "saturate(1.35) contrast(1.08)",
  warm: "sepia(0.28) saturate(1.12) hue-rotate(-10deg) brightness(1.03)",
  cool: "hue-rotate(14deg) saturate(1.05) brightness(1.02)",
  mono: "grayscale(1) contrast(1.12)",
  vignette: undefined,
};

const STRENGTH_AMOUNT: Record<string, number> = {
  halus: 0.045,
  sedang: 0.09,
  kuat: 0.16,
};

const ClipSceneLayer: React.FC<{
  clip: ClipScene;
  sceneFrames: number;
  extendFrames: number;
  fit: "cover" | "contain" | "blur";
  focusX: number;
  focusY: number;
  sourceVolume: number;
  isRendering: boolean;
  globalPreset: CameraMotion;
  globalIntensityK: number;
  shortBehavior: "loop" | "freeze";
}> = ({
  clip,
  sceneFrames,
  extendFrames,
  fit,
  focusX,
  focusY,
  sourceVolume,
  isRendering,
  globalPreset,
  globalIntensityK,
  shortBehavior,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const VideoComponent = isRendering ? OffthreadVideo : Video;

  const startFrom = Math.max(0, Math.round((clip.sourceInMs / 1000) * fps));
  const clipFrames = Math.max(1, Math.round((clip.durationMs / 1000) * fps));
  const effectFilter = EFFECT_FILTERS[clip.effect];

  const preset: CameraMotion =
    clip.motionPreset === "inherit" ? globalPreset : clip.motionPreset;
  const amount =
    clip.motionPreset === "inherit"
      ? 0.08 * globalIntensityK
      : (STRENGTH_AMOUNT[clip.motionStrength] ?? 0.09);
  const progress = sceneFrames > 1 ? Math.min(1, Math.max(0, frame / (sceneFrames - 1))) : 0;
  let camScale = 1;
  let camTranslateX = 0;
  switch (preset) {
    case "zoom-in":
      camScale = 1 + amount * progress;
      break;
    case "zoom-out":
      camScale = 1 + amount * (1 - progress);
      break;
    case "pan-left":
      camScale = 1 + amount * 0.875;
      camTranslateX = -3 * (amount / 0.08) * progress;
      break;
    case "pan-right":
      camScale = 1 + amount * 0.875;
      camTranslateX = 3 * (amount / 0.08) * progress;
      break;
    default:
      break;
  }
  const transform =
    preset === "none" ? undefined : `scale(${camScale}) translateX(${camTranslateX}%)`;

  const fitStyle = (mode: "cover" | "contain"): React.CSSProperties => ({
    width: "100%",
    height: "100%",
    objectFit: mode,
    objectPosition: `${focusX}% ${focusY}%`,
  });

  const videoNode = (
    <>
      {fit === "blur" ? (
        <>
          <VideoComponent
            src={clip.src}
            startFrom={startFrom}
            muted={false}
            volume={0}
            style={{
              ...fitStyle("cover"),
              filter: `blur(28px) brightness(0.65)${effectFilter ? ` ${effectFilter}` : ""}`,
              transform: "scale(1.18)",
            }}
          />
          <VideoComponent
            src={clip.src}
            startFrom={startFrom}
            muted={false}
            volume={sourceVolume}
            style={{ ...fitStyle("contain"), filter: effectFilter }}
          />
        </>
      ) : (
        <VideoComponent
          src={clip.src}
          startFrom={startFrom}
          muted={false}
          volume={sourceVolume}
          style={{ ...fitStyle(fit), filter: effectFilter }}
        />
      )}
      {clip.effect === "vignette" && (
        <AbsoluteFill
          style={{
            background:
              "radial-gradient(ellipse at center, transparent 52%, rgba(0,0,0,0.5) 100%)",
            pointerEvents: "none",
          }}
        />
      )}
    </>
  );

  const extended =
    extendFrames > 0 ? (
      shortBehavior === "loop" ? (
        <Loop durationInFrames={clipFrames}>{videoNode}</Loop>
      ) : (
        <Freeze frame={clipFrames - 1} active={(f) => f >= clipFrames}>
          {videoNode}
        </Freeze>
      )
    ) : (
      videoNode
    );

  return (
    <AbsoluteFill style={transform ? { transform } : undefined}>
      {extended}
    </AbsoluteFill>
  );
};

const ClipsLayer: React.FC<{
  clips: ClipScene[];
  totalFrames: number;
  fit: "cover" | "contain" | "blur";
  focusX: number;
  focusY: number;
  sourceVolume: number;
  isRendering: boolean;
  globalPreset: CameraMotion;
  globalIntensityK: number;
  shortBehavior: "loop" | "freeze";
}> = ({
  clips,
  totalFrames,
  fit,
  focusX,
  focusY,
  sourceVolume,
  isRendering,
  globalPreset,
  globalIntensityK,
  shortBehavior,
}) => {
  const { fps } = useVideoConfig();
  const frames = clips.map((clip) =>
    Math.max(1, Math.round((clip.durationMs / 1000) * fps)),
  );
  const transFrames = clips.map((clip, index) =>
    index < clips.length - 1 && clip.transitionToNext.type !== "cut"
      ? Math.max(1, Math.round((clip.transitionToNext.durationMs / 1000) * fps))
      : 0,
  );
  const totalClips =
    frames.reduce((sum, value) => sum + value, 0) -
    transFrames.reduce((sum, value) => sum + value, 0);
  const deficit = totalFrames - totalClips;
  const sceneFrames = [...frames];
  let extendFrames = 0;
  if (deficit > 0 && sceneFrames.length > 0) {
    sceneFrames[sceneFrames.length - 1] += deficit;
    extendFrames = deficit;
  }

  const children: React.ReactNode[] = [];
  clips.forEach((clip, index) => {
    children.push(
      <TransitionSeries.Sequence
        key={`scene-${index}`}
        durationInFrames={sceneFrames[index]}
      >
        <ClipSceneLayer
          clip={clip}
          sceneFrames={sceneFrames[index]}
          extendFrames={index === clips.length - 1 ? extendFrames : 0}
          fit={fit}
          focusX={focusX}
          focusY={focusY}
          sourceVolume={sourceVolume}
          isRendering={isRendering}
          globalPreset={globalPreset}
          globalIntensityK={globalIntensityK}
          shortBehavior={shortBehavior}
        />
      </TransitionSeries.Sequence>,
    );
    if (index < clips.length - 1 && transFrames[index] > 0) {
      children.push(
        <TransitionSeries.Transition
          key={`trans-${index}`}
          presentation={presentationFor(clip.transitionToNext.type)}
          timing={springTiming({ durationInFrames: transFrames[index] })}
        />,
      );
    }
  });

  return <TransitionSeries>{children}</TransitionSeries>;
};

export const AffiliateVideo: React.FC<AffiliateVideoProps> = ({
  videoSrc,
  clips,
  voiceSrc,
  musicSrc,
  width,
  height,
  durationMs,
  sourceDurationMs,
  captions,
  editor,
}) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames: totalFrames } = useVideoConfig();
  const timeMs = (frame / fps) * 1000;
  const isRendering = getRemotionEnvironment().isRendering;

  const effects = normalizeEffects(editor.effects);
  const intensityK = Math.min(1, Math.max(0, effects.intensity / 100));

  const activeCue = captions
    ? findActiveCue(captions.cues, timeMs)
    : null;
  const activeWordIndex = captions && activeCue
    ? findActiveWordIndex(captions, activeCue, timeMs)
    : -1;

  const sourceFrames = Math.max(
    1,
    Math.round((sourceDurationMs / 1000) * fps),
  );
  const needsAdjustment = durationMs > sourceDurationMs + 50;
  const VideoComponent = isRendering ? OffthreadVideo : Video;

  const captionPosition = editor.captions.position;
  const captionJustify =
    captionPosition === "top"
      ? "flex-start"
      : captionPosition === "center"
        ? "center"
        : "flex-end";

  const showCta =
    editor.cta.enabled &&
    durationMs - timeMs <= editor.cta.showLastMs &&
    editor.cta.text.trim().length > 0;

  // Ukuran caption di preset ditulis untuk lebar 720p; skala ke resolusi output.
  const captionScale = width / 720;
  const captionFontSize = Math.round(editor.captions.fontSize * captionScale);
  const captionStroke = Math.max(
    0,
    Math.round(editor.captions.strokeWidth * captionScale),
  );

  const speechFactorAt = (time: number): number => {
    if (!captions) return 0;
    let hits = 0;
    for (const offset of [-120, 0, 120]) {
      const t = time + offset;
      if (captions.words.some((w) => t >= w.startMs && t <= w.endMs)) hits += 1;
    }
    return hits / 3;
  };

  const musicVolumeAt = (f: number): number => {
    const base = editor.audio.musicVolume;
    if (!base) return 0;
    if (!editor.audio.ducking) return base;
    const t = (f / fps) * 1000;
    const factor = speechFactorAt(t);
    return base * (1 - 0.65 * factor);
  };

  const videoStyle = (fit: "cover" | "contain"): React.CSSProperties => ({
    width: "100%",
    height: "100%",
    objectFit: fit,
    objectPosition: `${editor.video.focusX}% ${editor.video.focusY}%`,
  });

  // --- Gerakan kamera (Fase 1) -------------------------------------------
  const camProgress = totalFrames > 1 ? frame / (totalFrames - 1) : 0;
  let camScale = 1;
  let camTranslateX = 0;
  switch (effects.cameraMotion) {
    case "zoom-in":
      camScale = 1 + 0.08 * intensityK * camProgress;
      break;
    case "zoom-out":
      camScale = 1 + 0.08 * intensityK * (1 - camProgress);
      break;
    case "pan-left":
      camScale = 1 + 0.07 * intensityK;
      camTranslateX = -3 * intensityK * camProgress;
      break;
    case "pan-right":
      camScale = 1 + 0.07 * intensityK;
      camTranslateX = 3 * intensityK * camProgress;
      break;
    default:
      break;
  }
  const cameraTransform =
    effects.cameraMotion === "none"
      ? undefined
      : `scale(${camScale}) translateX(${camTranslateX}%)`;

  const renderVideo = () => {
    if (editor.video.fit === "blur") {
      return (
        <>
          <VideoComponent
            src={videoSrc}
            muted={false}
            volume={0}
            style={{
              ...videoStyle("cover"),
              filter: "blur(28px) brightness(0.65)",
              transform: "scale(1.18)",
            }}
          />
          <VideoComponent
            src={videoSrc}
            muted={false}
            volume={editor.audio.sourceVolume}
            style={videoStyle("contain")}
          />
        </>
      );
    }
    return (
      <VideoComponent
        src={videoSrc}
        muted={false}
        volume={editor.audio.sourceVolume}
        style={videoStyle(editor.video.fit)}
      />
    );
  };

  // --- Animasi caption (Fase 1) ------------------------------------------
  const cueStartFrame = activeCue
    ? Math.round((activeCue.startMs / 1000) * fps)
    : 0;
  const cueAge = Math.max(0, frame - cueStartFrame);
  const cueSpring = spring({
    frame: cueAge,
    fps,
    config: { damping: 14, stiffness: 160, mass: 0.7 },
  });
  const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

  let captionContainerStyle: React.CSSProperties = {};
  if (effects.captionAnimation === "pop") {
    captionContainerStyle = {
      transform: `scale(${1 + (cueSpring - 1) * 0.25 * intensityK})`,
      opacity: clamp01(cueSpring),
    };
  } else if (effects.captionAnimation === "slide-up") {
    captionContainerStyle = {
      transform: `translateY(${(1 - cueSpring) * 36 * captionScale * intensityK}px)`,
      opacity: clamp01(cueSpring),
    };
  }

  const visibleWordIndexes = activeCue
    ? effects.captionAnimation === "typewriter"
      ? activeCue.wordIndexes.filter((wordIndex) => {
          const word = captions?.words[wordIndex];
          return word ? timeMs >= word.startMs : false;
        })
      : activeCue.wordIndexes
    : [];

  // --- Animasi CTA (Fase 1) ----------------------------------------------
  const ctaStartFrame = Math.max(
    0,
    totalFrames - Math.round((editor.cta.showLastMs / 1000) * fps),
  );
  const ctaAge = Math.max(0, frame - ctaStartFrame);
  const ctaSpring = spring({
    frame: ctaAge,
    fps,
    config: { damping: 12, stiffness: 170, mass: 0.8 },
  });
  let ctaTransform: string | undefined;
  if (effects.ctaAnimation === "pop") {
    ctaTransform = `scale(${1 + (ctaSpring - 1) * 0.35 * intensityK})`;
  } else if (effects.ctaAnimation === "slide-up") {
    ctaTransform = `translateY(${(1 - ctaSpring) * 44 * captionScale * intensityK}px)`;
  }
  const ctaOpacity =
    effects.ctaAnimation === "none" ? 1 : clamp01(ctaSpring);
  // Denyut halus setelah animasi masuk selesai.
  const ctaPulse =
    ctaAge > 18 && effects.ctaAnimation !== "none"
      ? 1 + 0.015 * intensityK * Math.sin((ctaAge - 18) / 12)
      : 1;

  // --- Kartu intro/outro (Fase 2, overlay — durasi VO tidak berubah) ---
  const maxCardFrames = Math.floor(totalFrames / 3);
  const cardFramesFor = (card: CardStyle): number =>
    card.enabled
      ? Math.min(
          Math.round((card.durationMs / 1000) * fps),
          maxCardFrames,
        )
      : 0;
  const introFrames = cardFramesFor(effects.intro);
  const outroFrames = cardFramesFor(effects.outro);
  const introText =
    effects.intro.text.trim().length > 0
      ? effects.intro.text
      : "Selamat datang";
  const outroText =
    effects.outro.text.trim().length > 0
      ? effects.outro.text
      : editor.cta.text.trim().length > 0
        ? editor.cta.text
        : "Terima kasih";

  // Watermark masuk perlahan di awal video.
  const watermarkFade = interpolate(
    frame,
    [0, Math.max(1, Math.round(fps * 0.5))],
    [0, 1],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
  );

  return (
    <AbsoluteFill style={{ backgroundColor: "#141210" }}>
      {clips && clips.length > 0 ? (
        <ClipsLayer
          clips={clips}
          totalFrames={totalFrames}
          fit={editor.video.fit}
          focusX={editor.video.focusX}
          focusY={editor.video.focusY}
          sourceVolume={editor.audio.sourceVolume}
          isRendering={isRendering}
          globalPreset={effects.cameraMotion}
          globalIntensityK={intensityK}
          shortBehavior={editor.video.shortVideoBehavior}
        />
      ) : (
        <AbsoluteFill style={cameraTransform ? { transform: cameraTransform } : undefined}>
          {needsAdjustment && editor.video.shortVideoBehavior === "loop" ? (
            <Loop durationInFrames={sourceFrames}>{renderVideo()}</Loop>
          ) : needsAdjustment &&
            editor.video.shortVideoBehavior === "freeze" ? (
            <Freeze frame={sourceFrames - 1} active={(f) => f >= sourceFrames}>
              {renderVideo()}
            </Freeze>
          ) : (
            renderVideo()
          )}
        </AbsoluteFill>
      )}

      <AbsoluteFill
        style={{
          background:
            "linear-gradient(180deg, rgba(0,0,0,0.18) 0%, transparent 28%, transparent 62%, rgba(0,0,0,0.42) 100%)",
          pointerEvents: "none",
        }}
      />

      {editor.watermark.enabled && (
        <div
          style={{
            position: "absolute",
            top: editor.watermark.position.startsWith("top") ? 36 : undefined,
            bottom: editor.watermark.position.startsWith("bottom")
              ? 36
              : undefined,
            left: editor.watermark.position.endsWith("left") ? 32 : undefined,
            right: editor.watermark.position.endsWith("right") ? 32 : undefined,
            opacity: editor.watermark.opacity * watermarkFade,
            fontSize: Math.round(width * (editor.watermark.sizePercent / 100) * 0.32),
            fontWeight: 800,
            color: "#ffffff",
            textShadow: "0 2px 6px rgba(0,0,0,0.55)",
            letterSpacing: 0.5,
          }}
        >
          {editor.watermark.imageSrc ? (
            <img
              src={editor.watermark.imageSrc}
              alt=""
              style={{
                width: width * (editor.watermark.sizePercent / 100),
                height: "auto",
              }}
            />
          ) : (
            editor.watermark.text
          )}
        </div>
      )}

      {showCta && (
        <div
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            top: editor.cta.position === "top"
              ? `${editor.cta.offsetPercent}%`
              : undefined,
            bottom: editor.cta.position === "bottom"
              ? `${editor.cta.offsetPercent}%`
              : undefined,
            display: "flex",
            justifyContent: "center",
            padding: "0 24px",
          }}
        >
          <div
            style={{
              background: editor.cta.backgroundColor,
              color: editor.cta.textColor,
              border: `2px solid ${editor.cta.borderColor}`,
              borderRadius: 999,
              padding: "14px 28px",
              fontFamily: "'Plus Jakarta Sans', sans-serif",
              fontWeight: 800,
              fontSize: Math.round(Math.min(width, height) * 0.035),
              boxShadow: "0 6px 0 rgba(0,0,0,0.28)",
              textAlign: "center",
              opacity: ctaOpacity,
              transform: ctaTransform
                ? `${ctaTransform} scale(${ctaPulse})`
                : `scale(${ctaPulse})`,
            }}
          >
            {editor.cta.text}
          </div>
        </div>
      )}

      <AbsoluteFill
        style={{
          justifyContent: captionJustify,
          alignItems: "center",
          paddingTop: captionPosition === "top" ? `${editor.captions.offsetPercent}%` : 0,
          paddingBottom: captionPosition === "bottom" ? `${editor.captions.offsetPercent}%` : 0,
          pointerEvents: "none",
        }}
      >
        {activeCue && (
          <div
            style={{
              ...captionContainerStyle,
              maxWidth: `${editor.captions.maxWidthPercent}%`,
              background: editor.captions.background,
              borderRadius: editor.captions.cornerRadius,
              padding: `${Math.round(editor.captions.paddingY * captionScale)}px ${Math.round(editor.captions.paddingX * captionScale)}px`,
              textAlign: "center",
              fontFamily: "'Plus Jakarta Sans', sans-serif",
              fontSize: captionFontSize,
              fontWeight: editor.captions.fontWeight,
              letterSpacing: editor.captions.letterSpacing,
              lineHeight: 1.18,
              color: editor.captions.color,
              textTransform: editor.captions.uppercase ? "uppercase" : "none",
              textShadow:
                captionStroke > 0
                  ? `0 ${captionStroke}px 0 ${editor.captions.strokeColor}, ${captionStroke}px 0 0 ${editor.captions.strokeColor}, -${captionStroke}px 0 0 ${editor.captions.strokeColor}, 0 -${captionStroke}px 0 ${editor.captions.strokeColor}`
                  : "none",
            }}
          >
            {visibleWordIndexes.map((wordIndex) => {
                const word = captions?.words[wordIndex];
                if (!word) return null;
                const isActive = wordIndex === activeWordIndex;
                let wordTransform: string | undefined;
                if (isActive && effects.captionAnimation === "karaoke-bounce") {
                  const wordAge = Math.max(
                    0,
                    frame - Math.round((word.startMs / 1000) * fps),
                  );
                  const wordSpring = spring({
                    frame: wordAge,
                    fps,
                    config: { damping: 10, stiffness: 200, mass: 0.6 },
                  });
                  wordTransform = `scale(${1 + 0.22 * intensityK * wordSpring})`;
                }
                return (
                  <span
                    key={`${wordIndex}-${word.startMs}`}
                    style={{
                      display: "inline-block",
                      margin: "0 0.16em",
                      background: isActive
                        ? editor.captions.highlightColor
                        : "transparent",
                      color: isActive
                        ? editor.captions.highlightTextColor
                        : "inherit",
                      borderRadius: isActive ? 8 : 0,
                      padding: isActive ? "0 0.18em" : 0,
                      transform: wordTransform,
                    }}
                  >
                    {word.text}
                  </span>
                );
              })}
          </div>
        )}
      </AbsoluteFill>

      <CardOverlay
        side="intro"
        cardFrames={introFrames}
        text={introText}
        card={effects.intro}
        accent={editor.captions.highlightColor}
        width={width}
        totalFrames={totalFrames}
      />
      <CardOverlay
        side="outro"
        cardFrames={outroFrames}
        text={outroText}
        card={effects.outro}
        accent={editor.captions.highlightColor}
        width={width}
        totalFrames={totalFrames}
      />

      <Audio src={voiceSrc} volume={editor.audio.voiceoverVolume} />
      {musicSrc && (
        <Audio src={musicSrc} volume={musicVolumeAt} loop />
      )}
    </AbsoluteFill>
  );
};
