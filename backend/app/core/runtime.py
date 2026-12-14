from __future__ import annotations

import importlib.metadata
import json
import platform
import shutil
import subprocess
import sys
from functools import lru_cache
from pathlib import Path

from app.core.config import FRONTEND_DIR

CREATE_NO_WINDOW = 0x08000000


def _run(command: list[str], timeout: int = 20) -> tuple[bool, str]:
    executable = shutil.which(command[0])
    if not executable:
        return False, f"{command[0]} tidak ditemukan di PATH"

    try:
        completed = subprocess.run(
            [executable, *command[1:]],
            capture_output=True,
            text=True,
            timeout=timeout,
            encoding="utf-8",
            errors="replace",
            creationflags=CREATE_NO_WINDOW,
        )
    except Exception as error:  # pragma: no cover - environment dependent
        return False, f"Gagal menjalankan {command[0]}: {error}"

    output = (completed.stdout or completed.stderr or "").strip()
    first_line = output.splitlines()[0] if output else ""
    if completed.returncode != 0:
        return False, first_line or f"{command[0]} keluar dengan kode {completed.returncode}"
    return True, first_line


def _version_of(package: str) -> str:
    try:
        return importlib.metadata.version(package)
    except importlib.metadata.PackageNotFoundError:
        return "tidak terpasang"


def _remotion_version() -> tuple[bool, str]:
    package_json = FRONTEND_DIR / "package.json"
    if not package_json.exists():
        return False, "frontend/package.json tidak ditemukan"

    try:
        payload = json.loads(package_json.read_text(encoding="utf-8"))
    except Exception as error:
        return False, f"Gagal membaca package.json: {error}"

    version = (
        payload.get("dependencies", {}).get("remotion")
        or payload.get("devDependencies", {}).get("remotion")
        or "tidak tercantum"
    )
    cli_present = (FRONTEND_DIR / "node_modules" / "@remotion" / "cli").exists()
    if not cli_present:
        return False, f"Remotion {version}; @remotion/cli belum terpasang"
    return True, f"Remotion {version}"


def _whisper_model_status() -> tuple[bool, str]:
    cache = Path.home() / ".cache" / "huggingface" / "hub"
    candidates = list(cache.glob("models--Systran--faster-whisper-small")) if cache.exists() else []
    if candidates:
        return True, "Model Small sudah ada di cache"
    return True, "Model Small belum diunduh (otomatis saat transkripsi pertama)"


@lru_cache(maxsize=1)
def runtime_checks() -> dict[str, dict[str, object]]:
    checks: dict[str, dict[str, object]] = {}

    for name, command in (
        ("Node.js", ["node", "-v"]),
        ("npm", ["npm", "-v"]),
        ("FFmpeg", ["ffmpeg", "-version"]),
        ("FFprobe", ["ffprobe", "-version"]),
    ):
        ok, detail = _run(command)
        if command[0] in {"ffmpeg", "ffprobe"} and ok:
            detail = " | ".join(detail.split(" | ")[:2])
        checks[name] = {"ok": ok, "detail": detail}

    checks["Remotion"] = {
        "ok": _remotion_version()[0],
        "detail": _remotion_version()[1],
    }
    checks["Python"] = {
        "ok": True,
        "detail": f"{platform.python_version()} · {sys.executable}",
    }
    checks["faster-whisper"] = {
        "ok": _version_of("faster-whisper") != "tidak terpasang",
        "detail": (
            f"faster-whisper {_version_of('faster-whisper')} · "
            f"ctranslate2 {_version_of('ctranslate2')} · "
            f"int8 CPU"
        ),
    }
    checks["Model Whisper"] = {
        "ok": _whisper_model_status()[0],
        "detail": _whisper_model_status()[1],
    }
    checks["Chromium Remotion"] = {
        "ok": True,
        "detail": "Diunduh otomatis saat render pertama",
    }
    return checks
