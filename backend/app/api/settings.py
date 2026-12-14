from __future__ import annotations

from pathlib import Path

from fastapi import APIRouter, HTTPException

from app.core.settings_store import (
    get_all_settings,
    get_projects_root,
    set_projects_root,
    set_setting,
)
from app.core.secrets_store import (
    KNOWN_PROVIDERS,
    SecretError,
    delete_secret,
    secret_status,
    set_secret,
)
from app.schemas import ProviderTestRequest, SecretInputRequest, SettingsUpdateRequest
from app.services.tts import TtsError, test_provider_connection

router = APIRouter(prefix="/api/settings", tags=["settings"])


@router.get("")
def settings_show() -> dict[str, object]:
    settings = get_all_settings()
    return {
        "settings": {
            "projectsRoot": str(get_projects_root()),
            "whisperModel": settings.get("whisper_model", "small"),
            "ttsProvider": settings.get("tts_provider", "gemini"),
            "captionLanguage": settings.get("caption_language", "id"),
            "geminiModel": settings.get("gemini_model", "gemini-flash"),
        }
    }


@router.put("")
def settings_update(payload: SettingsUpdateRequest) -> dict[str, object]:
    if payload.projectsRoot is not None:
        raw = payload.projectsRoot.strip()
        if not raw:
            raise HTTPException(status_code=400, detail="Folder proyek wajib diisi.")
        path = Path(raw).expanduser()
        if not path.is_absolute():
            raise HTTPException(
                status_code=400,
                detail="Folder proyek harus berupa path absolut.",
            )
        set_projects_root(raw)

    if payload.whisperModel is not None:
        allowed = {"tiny", "base", "small", "medium"}
        if payload.whisperModel not in allowed:
            raise HTTPException(status_code=400, detail="Model Whisper tidak dikenal.")
        set_setting("whisper_model", payload.whisperModel)

    if payload.ttsProvider is not None:
        allowed = {"gemini", "cloud", "edge", "import"}
        if payload.ttsProvider not in allowed:
            raise HTTPException(status_code=400, detail="Provider TTS tidak dikenal.")
        set_setting("tts_provider", payload.ttsProvider)

    if payload.captionLanguage is not None:
        if payload.captionLanguage not in {"id", "en", "auto"}:
            raise HTTPException(status_code=400, detail="Bahasa caption tidak dikenal.")
        set_setting("caption_language", payload.captionLanguage)

    if payload.geminiModel is not None:
        if payload.geminiModel not in {"gemini-flash", "gemini-pro"}:
            raise HTTPException(status_code=400, detail="Model Gemini tidak dikenal.")
        set_setting("gemini_model", payload.geminiModel)

    return settings_show()


@router.get("/secrets")
def secrets_show() -> dict[str, object]:
    return {"providers": [secret_status(provider) for provider in KNOWN_PROVIDERS]}


@router.put("/secrets/{provider}")
def secrets_update(provider: str, payload: SecretInputRequest) -> dict[str, object]:
    if provider not in KNOWN_PROVIDERS:
        raise HTTPException(status_code=400, detail="Penyedia tidak dikenal.")
    try:
        set_secret(provider, payload.apiKey)
    except SecretError as error:
        raise HTTPException(status_code=400, detail=str(error)) from error
    return {"provider": secret_status(provider)}


@router.delete("/secrets/{provider}")
def secrets_delete(provider: str) -> dict[str, object]:
    if provider not in KNOWN_PROVIDERS:
        raise HTTPException(status_code=400, detail="Penyedia tidak dikenal.")
    delete_secret(provider)
    return {"provider": secret_status(provider)}


@router.post("/secrets/{provider}/test")
def secrets_test(provider: str, payload: ProviderTestRequest | None = None) -> dict[str, object]:
    target = (payload.provider if payload else provider) or provider
    try:
        result = test_provider_connection(target)
    except TtsError as error:
        raise HTTPException(status_code=400, detail=str(error)) from error
    return {"provider": target, **result}
