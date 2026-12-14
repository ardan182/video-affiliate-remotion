import type { EditorConfig } from "../remotion/types";

export type { EditorConfig };

export type MusicMeta = {
  filename: string;
  storedName: string;
  durationMs?: number;
  sizeBytes?: number;
  uploadedAt?: string;
  url?: string;
};

export type WatermarkImageMeta = {
  filename: string;
  originalName?: string;
  sizeBytes?: number;
  uploadedAt?: string;
};

export type CustomPreset = {
  id: string;
  name: string;
  kind: "custom";
  config: EditorConfig;
  createdAt: string;
  updatedAt: string;
};

export type RenderMeta = {
  id: string;
  jobId?: string;
  filename: string;
  mp4Path?: string;
  srtPath?: string;
  width: number;
  height: number;
  fps: number;
  durationMs: number;
  sizeBytes: number;
  configHash?: string;
  presetId?: string;
  createdAt?: string;
  mp4Url?: string;
  srtUrl?: string;
};

export type ClipTransitionType =
  | "cut"
  | "fade"
  | "slide-left"
  | "slide-up"
  | "wipe-right"
  | "flip";

export type ClipEffect = "none" | "vivid" | "warm" | "cool" | "mono" | "vignette";

export type ClipMotionPreset =
  | "inherit"
  | "none"
  | "zoom-in"
  | "zoom-out"
  | "pan-left"
  | "pan-right";

export type ClipMotionStrength = "halus" | "sedang" | "kuat";

export type ProjectClip = {
  id: string;
  title: string;
  filename: string;
  storedName: string;
  posterName?: string | null;
  durationMs: number;
  sourceDurationMs: number;
  sourceInMs: number;
  width?: number;
  height?: number;
  fps?: number;
  codec?: string;
  audioCodec?: string;
  hasAudio?: boolean;
  sizeBytes?: number;
  rotation?: number;
  formatName?: string;
  uploadedAt?: string;
  sourceUrl?: string | null;
  posterUrl?: string | null;
  effect: ClipEffect;
  motionPreset: ClipMotionPreset;
  motionStrength: ClipMotionStrength;
  transitionToNext: { type: ClipTransitionType; durationMs: number };
};

/** Bentuk klip yang dikirim ke PUT /clips (field yang bisa diubah). */
export type ClipUpdate = {
  id: string;
  title: string;
  sourceInMs: number;
  durationMs: number;
  effect: ClipEffect;
  motionPreset: ClipMotionPreset;
  motionStrength: ClipMotionStrength;
  transitionToNext: { type: ClipTransitionType; durationMs: number };
};

export type ProjectVideo = {
  filename: string;
  durationMs: number;
  width: number;
  height: number;
  fps: number;
  codec: string;
  audioCodec: string;
  hasAudio: boolean;
  sizeBytes: number;
  rotation: number;
  formatName: string;
  uploadedAt: string;
  sourceUrl?: string;
  posterUrl?: string;
};

export type ProductInfo = {
  name: string;
  description: string;
  benefits: string;
  audience: string;
  price: string;
};

export type ScriptVariant = {
  id: string;
  text: string;
  source: string;
};

export type ScriptState = {
  mode: "paste" | "generate";
  text: string;
  variants: ScriptVariant[];
  selectedVariantId: string | null;
  variantCount: number;
  targetDurationSeconds: number;
  language: "id" | "en";
  updatedAt: string | null;
  wordCount?: number;
  estimatedDurationSeconds?: number;
};

export type ScriptWorkspacePayload = {
  product?: ProductInfo;
  script?: {
    mode: "paste" | "generate";
    text: string;
    variants: ScriptVariant[];
    selectedVariantId: string | null;
    variantCount: number;
    targetDurationSeconds: number;
    language: "id" | "en";
  };
};

export type VoiceMeta = {
  provider: string;
  voiceName: string;
  language: string;
  style: string;
  modelTier?: string;
  model?: string;
  generatedAt?: string;
  durationMs?: number;
  sampleRate?: number;
  channels?: number;
  audioCodec?: string;
  scriptHash?: string | null;
  source?: string;
  audioUrl?: string;
};

export type VoiceInfo = {
  id: string;
  name: string;
  provider: string;
  language: string;
  gender?: string;
  description?: string;
};

export type VoicesResponse = {
  voices: VoiceInfo[];
  meta: { source: string; hasKey: boolean | null; warning: string | null };
};

export type VoiceJob = {
  id: string;
  projectId: string | null;
  type: string;
  status: "queued" | "running" | "succeeded" | "failed" | "cancelled";
  stage: string | null;
  progress: number | null;
  message: string | null;
  error: string | null;
  payload: Record<string, unknown> | null;
  output: Record<string, unknown> | null;
  cancelRequested: boolean;
  workerPid?: number | null;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
};

export type SecretStatus = {
  provider: string;
  hasKey: boolean;
  hint: string | null;
};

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

export type ProjectCaptions = {
  language: string;
  languageProbability?: number;
  durationMs: number;
  words: CaptionWord[];
  cues: CaptionCue[];
  model?: string;
  generatedAt?: string;
  voiceHash?: string;
};

export type VoiceGeneratePayload = {
  provider: string;
  voiceName: string;
  language: "id" | "en";
  style: string;
  modelTier: string;
};

export type Project = {
  id: string;
  schemaVersion: number;
  name: string;
  slug: string;
  folderPath: string;
  createdAt: string;
  updatedAt: string;
  missing: boolean;
  product: ProductInfo;
  video: ProjectVideo | null;
  clips: ProjectClip[];
  script: ScriptState | null;
  voice: VoiceMeta | null;
  captions: ProjectCaptions | null;
  editor: EditorConfig | null;
  music: MusicMeta | null;
  watermarkImage: WatermarkImageMeta | null;
  renders: RenderMeta[];
  hasScript: boolean;
  hasVoice: boolean;
  hasCaptions: boolean;
};

export type RuntimeCheck = {
  ok: boolean;
  detail: string;
};

export type Health = {
  status: "ok" | "degraded";
  app: string;
  port: number;
  projectsRoot: string;
  checks: Record<string, RuntimeCheck>;
};

export type AppSettings = {
  projectsRoot: string;
  whisperModel: string;
  ttsProvider: string;
  captionLanguage: string;
  geminiModel: string;
};

export type ProjectListResponse = { projects: Project[] };
export type ProjectResponse = { project: Project };
export type SettingsResponse = { settings: AppSettings };

export type UploadProgress = (percent: number) => void;

export type RenderPreflight = {
  freeBytes: number;
  requiredBytes: number;
  estimatedBytes: number;
  marginBytes: number;
  ok: boolean;
  width: number;
  height: number;
  durationMs: number;
  ratio: string;
  resolution: string;
};
