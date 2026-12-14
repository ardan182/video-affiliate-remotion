import React from "react";
import {
  AbsoluteFill,
  Audio,
  Freeze,
  Loop,
  OffthreadVideo,
  Video,
  getRemotionEnvironment,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import type { AffiliateVideoProps, CaptionCue } from "./types";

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

export const AffiliateVideo: React.FC<AffiliateVideoProps> = ({
  videoSrc,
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
  const { fps } = useVideoConfig();
  const timeMs = (frame / fps) * 1000;
  const isRendering = getRemotionEnvironment().isRendering;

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

  return (
    <AbsoluteFill style={{ backgroundColor: "#141210" }}>
      <AbsoluteFill>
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
            opacity: editor.watermark.opacity,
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
            {activeCue.wordIndexes.map((wordIndex) => {
                const word = captions?.words[wordIndex];
                if (!word) return null;
                const isActive = wordIndex === activeWordIndex;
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
                    }}
                  >
                    {word.text}
                  </span>
                );
              })}
          </div>
        )}
      </AbsoluteFill>

      <Audio src={voiceSrc} volume={editor.audio.voiceoverVolume} />
      {musicSrc && (
        <Audio src={musicSrc} volume={musicVolumeAt} loop />
      )}
    </AbsoluteFill>
  );
};
