from __future__ import annotations

import re
from typing import Literal

from pydantic import BaseModel, Field, field_validator

_HEX_OR_RGBA = (
    r"^(#[0-9a-fA-F]{6}$|#[0-9a-fA-F]{8}$|transparent$|"
    r"rgba\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*(0|1|0?\.\d+)\s*\))$"
)


def _validate_color(value: str) -> str:
    if not re.match(_HEX_OR_RGBA, value.strip()):
        raise ValueError("Warna harus format #RRGGBB, rgba(), atau transparent.")
    return value.strip()


class CreateProjectRequest(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    rootPath: str | None = None


class UpdateProjectRequest(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=80)


class MoveProjectRequest(BaseModel):
    rootPath: str


class SettingsUpdateRequest(BaseModel):
    projectsRoot: str | None = None
    whisperModel: str | None = None
    ttsProvider: str | None = None
    captionLanguage: str | None = None
    geminiModel: str | None = None


class PickFolderRequest(BaseModel):
    initialPath: str | None = None


class ProductInput(BaseModel):
    name: str = Field(default="", max_length=120)
    description: str = Field(default="", max_length=1000)
    benefits: str = Field(default="", max_length=500)
    audience: str = Field(default="", max_length=300)
    price: str = Field(default="", max_length=120)


class ScriptVariantInput(BaseModel):
    id: str = Field(min_length=1, max_length=40)
    text: str = Field(default="", max_length=10_000)
    source: str = Field(default="manual", max_length=40)


class ScriptInput(BaseModel):
    mode: str = "paste"
    text: str = Field(default="", max_length=10_000)
    variants: list[ScriptVariantInput] = Field(default_factory=list, max_length=10)
    selectedVariantId: str | None = None
    variantCount: int = Field(default=3, ge=1, le=10)
    targetDurationSeconds: int = Field(default=30, ge=5, le=180)
    language: str = "id"


class UpdateScriptWorkspaceRequest(BaseModel):
    product: ProductInput | None = None
    script: ScriptInput | None = None


class VoiceGenerateRequest(BaseModel):
    provider: str = "gemini"
    voiceName: str = Field(default="", max_length=120)
    language: str = "id"
    style: str = "santai"
    modelTier: str = "gemini-flash"


class SecretInputRequest(BaseModel):
    apiKey: str = Field(min_length=1, max_length=500)


class ProviderTestRequest(BaseModel):
    provider: str = "gemini"


class CaptionGenerateRequest(BaseModel):
    language: str = "auto"


class CaptionWordsRequest(BaseModel):
    texts: list[str] = Field(default_factory=list, max_length=2000)


class EditorVideoInput(BaseModel):
    fit: Literal["cover", "contain", "blur"] = "cover"
    focusX: float = Field(default=50, ge=0, le=100)
    focusY: float = Field(default=50, ge=0, le=100)
    shortVideoBehavior: Literal["loop", "freeze"] = "freeze"


class EditorCaptionInput(BaseModel):
    fontSize: float = Field(default=58, ge=20, le=140)
    fontWeight: int = Field(default=800, ge=400, le=900)
    letterSpacing: float = Field(default=0, ge=-2, le=10)
    color: str = "#ffffff"
    highlightColor: str = "#ffc93c"
    highlightTextColor: str = "#1f1d1a"
    strokeColor: str = "#1f1d1a"
    strokeWidth: float = Field(default=4, ge=0, le=14)
    position: Literal["top", "center", "bottom"] = "bottom"
    offsetPercent: float = Field(default=12, ge=0, le=45)
    uppercase: bool = False
    maxWidthPercent: float = Field(default=86, ge=40, le=98)
    background: str = "transparent"
    cornerRadius: float = Field(default=12, ge=0, le=40)
    paddingX: float = Field(default=10, ge=0, le=60)
    paddingY: float = Field(default=4, ge=0, le=40)

    _colors = field_validator(
        "color", "highlightColor", "highlightTextColor", "strokeColor", "background"
    )(_validate_color)


class EditorCtaInput(BaseModel):
    enabled: bool = True
    text: str = Field(default="", max_length=80)
    backgroundColor: str = "#ffc93c"
    textColor: str = "#1f1d1a"
    borderColor: str = "#1f1d1a"
    position: Literal["top", "bottom"] = "bottom"
    offsetPercent: float = Field(default=24, ge=0, le=70)
    showLastMs: int = Field(default=4000, ge=0, le=15000)

    _colors = field_validator("backgroundColor", "textColor", "borderColor")(
        _validate_color
    )


class EditorWatermarkInput(BaseModel):
    enabled: bool = True
    text: str = Field(default="@affiliate", max_length=40)
    imageSrc: str | None = Field(default=None, max_length=500)
    opacity: float = Field(default=0.8, ge=0, le=1)
    position: Literal["top-left", "top-right", "bottom-left", "bottom-right"] = (
        "top-right"
    )
    sizePercent: float = Field(default=10, ge=4, le=30)


class EditorAudioInput(BaseModel):
    sourceVolume: float = Field(default=0.15, ge=0, le=1.5)
    musicVolume: float = Field(default=0.18, ge=0, le=1.5)
    ducking: bool = True
    voiceoverVolume: float = Field(default=1, ge=0, le=1.5)


class EditorCardInput(BaseModel):
    enabled: bool = False
    text: str = Field(default="", max_length=80)
    durationMs: int = Field(default=2000, ge=800, le=5000)
    transition: Literal["fade", "slide-left", "slide-up", "wipe-right", "flip"] = "fade"


class EditorEffectsInput(BaseModel):
    captionAnimation: Literal[
        "none", "pop", "slide-up", "typewriter", "karaoke-bounce"
    ] = "pop"
    ctaAnimation: Literal["none", "pop", "slide-up"] = "pop"
    cameraMotion: Literal[
        "none", "zoom-in", "zoom-out", "pan-left", "pan-right"
    ] = "none"
    intensity: float = Field(default=60, ge=0, le=100)
    intro: EditorCardInput = Field(default_factory=EditorCardInput)
    outro: EditorCardInput = Field(
        default_factory=lambda: EditorCardInput(durationMs=3000)
    )


class EditorConfigInput(BaseModel):
    presetId: str = Field(default="clean-bold", max_length=60)
    ratio: Literal["9:16", "16:9"] = "9:16"
    resolution: Literal["720p", "1080p"] = "720p"
    video: EditorVideoInput = Field(default_factory=EditorVideoInput)
    captions: EditorCaptionInput = Field(default_factory=EditorCaptionInput)
    cta: EditorCtaInput = Field(default_factory=EditorCtaInput)
    watermark: EditorWatermarkInput = Field(default_factory=EditorWatermarkInput)
    audio: EditorAudioInput = Field(default_factory=EditorAudioInput)
    effects: EditorEffectsInput = Field(default_factory=EditorEffectsInput)


class CustomPresetRequest(BaseModel):
    name: str = Field(min_length=1, max_length=60)
    config: EditorConfigInput


class RenderRequest(BaseModel):
    editor: EditorConfigInput | None = None


class ClipTransitionInput(BaseModel):
    type: Literal["cut", "fade", "slide-left", "slide-up", "wipe-right", "flip"] = "cut"
    durationMs: int = Field(default=0, ge=0, le=2000)


class ClipInput(BaseModel):
    id: str = Field(min_length=1, max_length=40)
    title: str = Field(default="", max_length=120)
    sourceInMs: int = Field(default=0, ge=0)
    durationMs: int = Field(default=1000, ge=1000)
    effect: Literal["none", "vivid", "warm", "cool", "mono", "vignette"] = "none"
    motionPreset: Literal[
        "inherit", "none", "zoom-in", "zoom-out", "pan-left", "pan-right"
    ] = "inherit"
    motionStrength: Literal["halus", "sedang", "kuat"] = "sedang"
    transitionToNext: ClipTransitionInput = Field(default_factory=ClipTransitionInput)


class ClipsUpdateRequest(BaseModel):
    clips: list[ClipInput] = Field(default_factory=list, max_length=50)


class ClipSplitRequest(BaseModel):
    atMs: int = Field(ge=1000)
