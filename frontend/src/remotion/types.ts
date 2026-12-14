export type CaptionWord = {
  text: string;
  startMs: number;
  endMs: number;
  probability?: number;
};

export type CaptionCue = {
  startMs: number;
  endMs: number;
  text: string;
  wordIndexes: number[];
};

export type CaptionsData = {
  language: string;
  durationMs: number;
  words: CaptionWord[];
  cues: CaptionCue[];
};

export type PresetId =
  | "clean-bold"
  | "karaoke-highlight"
  | "neon-promo"
  | "minimal-product";

export type CaptionStyle = {
  fontSize: number;
  fontWeight: number;
  letterSpacing: number;
  color: string;
  highlightColor: string;
  highlightTextColor: string;
  strokeColor: string;
  strokeWidth: number;
  position: "top" | "center" | "bottom";
  offsetPercent: number;
  uppercase: boolean;
  maxWidthPercent: number;
  background: string;
  cornerRadius: number;
  paddingX: number;
  paddingY: number;
};

export type CtaStyle = {
  enabled: boolean;
  text: string;
  backgroundColor: string;
  textColor: string;
  borderColor: string;
  position: "top" | "bottom";
  offsetPercent: number;
  showLastMs: number;
};

export type WatermarkStyle = {
  enabled: boolean;
  text: string;
  imageSrc?: string;
  opacity: number;
  position: "top-left" | "top-right" | "bottom-left" | "bottom-right";
  sizePercent: number;
};

export type AudioSettings = {
  sourceVolume: number;
  musicVolume: number;
  ducking: boolean;
  voiceoverVolume: number;
};

export type VideoSettings = {
  fit: "cover" | "contain" | "blur";
  focusX: number;
  focusY: number;
  shortVideoBehavior: "loop" | "freeze";
};

export type CaptionAnimation =
  | "none"
  | "pop"
  | "slide-up"
  | "typewriter"
  | "karaoke-bounce";

export type CtaAnimation = "none" | "pop" | "slide-up";

export type CameraMotion =
  | "none"
  | "zoom-in"
  | "zoom-out"
  | "pan-left"
  | "pan-right";

export type CardTransition =
  | "fade"
  | "slide-left"
  | "slide-up"
  | "wipe-right"
  | "flip";

export type CardStyle = {
  enabled: boolean;
  text: string;
  durationMs: number;
  transition: CardTransition;
};

export type EffectsSettings = {
  captionAnimation: CaptionAnimation;
  ctaAnimation: CtaAnimation;
  cameraMotion: CameraMotion;
  intensity: number;
  intro: CardStyle;
  outro: CardStyle;
};

export type EditorConfig = {
  presetId: PresetId | string;
  ratio: "9:16" | "16:9";
  resolution: "720p" | "1080p";
  video: VideoSettings;
  captions: CaptionStyle;
  cta: CtaStyle;
  watermark: WatermarkStyle;
  audio: AudioSettings;
  effects: EffectsSettings;
};

export type ClipEffectName =
  | "none"
  | "vivid"
  | "warm"
  | "cool"
  | "mono"
  | "vignette";

export type ClipMotionPresetName =
  | "inherit"
  | "none"
  | "zoom-in"
  | "zoom-out"
  | "pan-left"
  | "pan-right";

export type ClipMotionStrengthName = "halus" | "sedang" | "kuat";

export type ClipScene = {
  src: string;
  durationMs: number;
  sourceInMs: number;
  effect: ClipEffectName;
  motionPreset: ClipMotionPresetName;
  motionStrength: ClipMotionStrengthName;
  hasAudio: boolean;
  transitionToNext: {
    type: "cut" | "fade" | "slide-left" | "slide-up" | "wipe-right" | "flip";
    durationMs: number;
  };
};

export type AffiliateVideoProps = {
  /** Absolute URL served by the local backend, or a staticFile() path during the spike. */
  videoSrc: string;
  /** Susunan klip multi-video (M9). Kosong/null = jalur video tunggal lama. */
  clips?: ClipScene[] | null;
  voiceSrc: string;
  musicSrc?: string | null;
  width: number;
  height: number;
  fps: number;
  durationMs: number;
  sourceDurationMs: number;
  captions: CaptionsData | null;
  editor: EditorConfig;
};
