from __future__ import annotations

import json
import os
import tempfile
from pathlib import Path

from app.core.config import SECRETS_PATH

KEYRING_SERVICE = "AffiliateVideoStudio"
KNOWN_PROVIDERS = ("gemini", "google_cloud")


class SecretError(ValueError):
    pass


def _fallback_path() -> Path:
    return SECRETS_PATH


def _read_fallback() -> dict[str, str]:
    path = _fallback_path()
    if not path.exists():
        return {}
    try:
        payload = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    if not isinstance(payload, dict):
        return {}
    return {str(key): str(value) for key, value in payload.items() if value}


def _write_fallback(values: dict[str, str]) -> None:
    path = _fallback_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    handle = tempfile.NamedTemporaryFile(
        mode="w",
        encoding="utf-8",
        dir=path.parent,
        prefix=f".{path.name}.",
        suffix=".tmp",
        delete=False,
    )
    temporary = Path(handle.name)
    try:
        with handle:
            json.dump(values, handle, ensure_ascii=False, indent=2)
            handle.write("\n")
        os.replace(temporary, path)
        try:
            os.chmod(path, 0o600)
        except OSError:
            pass
    finally:
        if temporary.exists():
            temporary.unlink(missing_ok=True)


def _keyring():
    try:
        import keyring  # type: ignore[import-untyped]
    except Exception:  # pragma: no cover - depends on environment
        return None
    return keyring


def get_secret(provider: str) -> str | None:
    """Ambil kunci dari keyring OS; fallback file lokal privat (backend/data)."""
    if provider not in KNOWN_PROVIDERS:
        raise SecretError("Penyedia tidak dikenal.")
    keyring = _keyring()
    if keyring is not None:
        try:
            value = keyring.get_password(KEYRING_SERVICE, provider)
            if value:
                return value
        except Exception:
            pass
    return _read_fallback().get(provider)


def set_secret(provider: str, value: str) -> None:
    if provider not in KNOWN_PROVIDERS:
        raise SecretError("Penyedia tidak dikenal.")
    cleaned = value.strip()
    if not cleaned:
        raise SecretError("API key wajib diisi.")
    if len(cleaned) > 500:
        raise SecretError("API key terlalu panjang.")
    keyring = _keyring()
    if keyring is not None:
        try:
            keyring.set_password(KEYRING_SERVICE, provider, cleaned)
            # Bersihkan salinan fallback bila ada agar hanya satu tempat penyimpanan.
            fallback = _read_fallback()
            if provider in fallback:
                fallback.pop(provider, None)
                _write_fallback(fallback)
            return
        except Exception:
            pass
    fallback = _read_fallback()
    fallback[provider] = cleaned
    _write_fallback(fallback)


def delete_secret(provider: str) -> None:
    if provider not in KNOWN_PROVIDERS:
        raise SecretError("Penyedia tidak dikenal.")
    keyring = _keyring()
    if keyring is not None:
        try:
            keyring.delete_password(KEYRING_SERVICE, provider)
        except Exception:
            pass
    fallback = _read_fallback()
    if provider in fallback:
        fallback.pop(provider, None)
        _write_fallback(fallback)


def secret_status(provider: str) -> dict[str, object]:
    value = get_secret(provider)
    if not value:
        return {"provider": provider, "hasKey": False, "hint": None}
    hint = f"••••{value[-4:]}" if len(value) >= 4 else "••••"
    return {"provider": provider, "hasKey": True, "hint": hint}
