import type {
  CaptionStyle,
  CtaStyle,
  EditorConfig,
  EffectsSettings,
  PresetId,
  WatermarkStyle,
} from "../types";

export type PresetDefinition = {
  id: PresetId;
  name: string;
  description: string;
  caption: CaptionStyle;
  cta: Omit<CtaStyle, "text"> & { text: string };
  watermark: WatermarkStyle;
  effects: EffectsSettings;
};

const baseEffects = (): EffectsSettings => ({
  captionAnimation: "pop",
  ctaAnimation: "pop",
  cameraMotion: "none",
  intensity: 60,
  intro: {
    enabled: false,
    text: "",
    durationMs: 2000,
    transition: "fade",
  },
  outro: {
    enabled: false,
    text: "",
    durationMs: 3000,
    transition: "fade",
  },
});

const baseCaption: CaptionStyle = {
  fontSize: 58,
  fontWeight: 800,
  letterSpacing: 0,
  color: "#ffffff",
  highlightColor: "#ffc93c",
  highlightTextColor: "#1f1d1a",
  strokeColor: "#1f1d1a",
  strokeWidth: 4,
  position: "bottom",
  offsetPercent: 12,
  uppercase: false,
  maxWidthPercent: 86,
  background: "transparent",
  cornerRadius: 12,
  paddingX: 10,
  paddingY: 4,
};

export const PRESETS: PresetDefinition[] = [
  {
    id: "clean-bold",
    name: "Clean Bold",
    description: "Caption tegas, bersih, mudah dibaca",
    caption: { ...baseCaption },
    cta: {
      enabled: true,
      text: "Cek keranjang kuning",
      backgroundColor: "#ffc93c",
      textColor: "#1f1d1a",
      borderColor: "#1f1d1a",
      position: "bottom",
      offsetPercent: 24,
      showLastMs: 4000,
    },
    watermark: {
      enabled: true,
      text: "@affiliate",
      opacity: 0.8,
      position: "top-right",
      sizePercent: 10,
    },
    effects: baseEffects(),
  },
  {
    id: "karaoke-highlight",
    name: "Karaoke Highlight",
    description: "Kata aktif disorot seperti karaoke",
    caption: {
      ...baseCaption,
      fontSize: 62,
      fontWeight: 900,
      color: "#ffffff",
      highlightColor: "#ff3d6e",
      highlightTextColor: "#ffffff",
      strokeColor: "#141216",
      strokeWidth: 5,
      background: "rgba(14, 12, 16, 0.42)",
      paddingX: 18,
      paddingY: 10,
      cornerRadius: 16,
    },
    cta: {
      enabled: true,
      text: "Promo terbatas",
      backgroundColor: "#ff3d6e",
      textColor: "#ffffff",
      borderColor: "#ff3d6e",
      position: "bottom",
      offsetPercent: 25,
      showLastMs: 4000,
    },
    watermark: {
      enabled: true,
      text: "@affiliate",
      opacity: 0.75,
      position: "top-right",
      sizePercent: 10,
    },
    effects: {
      ...baseEffects(),
      captionAnimation: "karaoke-bounce",
      intensity: 75,
    },
  },
  {
    id: "neon-promo",
    name: "Neon Promo",
    description: "Warna pop, kontras tinggi, CTA kuat",
    caption: {
      ...baseCaption,
      fontSize: 60,
      fontWeight: 900,
      color: "#f5f3ff",
      highlightColor: "#41f5ff",
      highlightTextColor: "#10121f",
      strokeColor: "#10121f",
      strokeWidth: 6,
      uppercase: true,
      background: "rgba(16, 18, 31, 0.55)",
      paddingX: 16,
      paddingY: 8,
      cornerRadius: 10,
    },
    cta: {
      enabled: true,
      text: "Diskon hari ini",
      backgroundColor: "#41f5ff",
      textColor: "#10121f",
      borderColor: "#10121f",
      position: "bottom",
      offsetPercent: 24,
      showLastMs: 4500,
    },
    watermark: {
      enabled: true,
      text: "@affiliate",
      opacity: 0.8,
      position: "top-right",
      sizePercent: 10,
    },
    effects: {
      ...baseEffects(),
      ctaAnimation: "slide-up",
      cameraMotion: "zoom-in",
      intensity: 80,
      intro: {
        enabled: true,
        text: "Promo hari ini!",
        durationMs: 2000,
        transition: "slide-left",
      },
      outro: {
        enabled: true,
        text: "",
        durationMs: 3000,
        transition: "fade",
      },
    },
  },
  {
    id: "minimal-product",
    name: "Minimal Product",
    description: "Fokus ke produk, caption tenang",
    caption: {
      ...baseCaption,
      fontSize: 52,
      fontWeight: 700,
      color: "#ffffff",
      highlightColor: "#f4e9d4",
      highlightTextColor: "#1f1d1a",
      strokeColor: "#2a2621",
      strokeWidth: 3,
      position: "bottom",
      offsetPercent: 10,
      background: "rgba(31, 29, 26, 0.28)",
      paddingX: 14,
      paddingY: 8,
      cornerRadius: 14,
    },
    cta: {
      enabled: true,
      text: "Lihat produk",
      backgroundColor: "#faf7f2",
      textColor: "#1f1d1a",
      borderColor: "#1f1d1a",
      position: "bottom",
      offsetPercent: 23,
      showLastMs: 3500,
    },
    watermark: {
      enabled: true,
      text: "@affiliate",
      opacity: 0.7,
      position: "top-right",
      sizePercent: 9,
    },
    effects: {
      ...baseEffects(),
      captionAnimation: "slide-up",
      intensity: 40,
    },
  },
];

export const getPreset = (id: string): PresetDefinition =>
  PRESETS.find((preset) => preset.id === id) ?? PRESETS[0];

export const buildDefaultEditorConfig = (
  presetId: PresetId = "clean-bold",
): EditorConfig => {
  const preset = getPreset(presetId);
  return {
    presetId: preset.id,
    ratio: "9:16",
    resolution: "720p",
    video: {
      fit: "cover",
      focusX: 50,
      focusY: 50,
      shortVideoBehavior: "freeze",
    },
    captions: { ...preset.caption },
    cta: { ...preset.cta },
    watermark: { ...preset.watermark },
    audio: {
      sourceVolume: 0.15,
      musicVolume: 0.18,
      ducking: true,
      voiceoverVolume: 1,
    },
    effects: {
      ...preset.effects,
      intro: { ...preset.effects.intro },
      outro: { ...preset.effects.outro },
    },
  };
};
