from __future__ import annotations

import json
import os
import shutil
import subprocess
import uuid
from pathlib import Path
from typing import Any

from app.core.database import connect, utc_now
from app.core.json_store import read_json
from app.services.ffprobe import MediaValidationError, probe_audio
from app.services.projects import ProjectError, get_project, get_project_dir, save_manifest

CREATE_NO_WINDOW = 0x08000000
MAX_MUSIC_BYTES = 100 * 1024 * 1024
MAX_MEDIA_BYTES = 10 * 1024 * 1024
ALLOWED_MUSIC_EXTENSIONS = {".mp3", ".wav", ".m4a", ".ogg", ".opus", ".flac"}
ALLOWED_IMAGE_EXTENSIONS = {".png", ".jpg", ".jpeg", ".webp"}
MAX_MUSIC_DURATION_MS = 30 * 60 * 1000


def _manifest(project_id: str) -> tuple[Path, dict[str, Any]]:
    project_dir = get_project_dir(project_id)
    return project_dir, read_json(project_dir / "project.json")


def update_editor(project_id: str, editor: dict[str, Any]) -> dict[str, Any]:
    _, manifest = _manifest(project_id)
    clean = dict(editor)
    watermark = dict(clean.get("watermark") or {})
    # imageSrc selalu diturunkan dari file logo di folder proyek, bukan disimpan mentah.
    watermark.pop("imageSrc", None)
    clean["watermark"] = watermark
    manifest["editor"] = clean
    save_manifest(project_id, manifest)
    return get_project(project_id)


def save_music_upload(
    project_id: str, original_name: str, temporary: Path
) -> dict[str, Any]:
    project_dir, manifest = _manifest(project_id)
    meta = probe_audio(temporary)
    if meta.get("durationMs", 0) > MAX_MUSIC_DURATION_MS:
        raise MediaValidationError("Musik lebih dari 30 menit. Pilih track yang lebih pendek.")

    extension = Path(original_name).suffix.lower()
    music_dir = project_dir / "audio" / "music"
    music_dir.mkdir(parents=True, exist_ok=True)
    stored_name = f"track{extension}"
    target = music_dir / stored_name

    previous = manifest.get("music") or {}
    previous_name = str(previous.get("storedName") or "") if isinstance(previous, dict) else ""
    os.replace(temporary, target)
    if previous_name and previous_name != stored_name:
        (music_dir / previous_name).unlink(missing_ok=True)

    manifest["music"] = {
        "filename": original_name,
        "storedName": stored_name,
        "durationMs": meta.get("durationMs"),
        "sizeBytes": target.stat().st_size,
        "uploadedAt": utc_now(),
    }
    save_manifest(project_id, manifest)
    return get_project(project_id)


def delete_music(project_id: str) -> dict[str, Any]:
    project_dir, manifest = _manifest(project_id)
    music = manifest.get("music") or {}
    if isinstance(music, dict):
        stored = str(music.get("storedName") or "")
        if stored:
            (project_dir / "audio" / "music" / stored).unlink(missing_ok=True)
    manifest["music"] = None
    save_manifest(project_id, manifest)
    return get_project(project_id)


def _convert_image_to_png(source: Path, target: Path) -> None:
    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg:
        raise MediaValidationError("FFmpeg tidak ditemukan untuk memproses logo.")
    target.parent.mkdir(parents=True, exist_ok=True)
    temporary = target.with_suffix(".tmp.png")
    completed = subprocess.run(
        [
            ffmpeg,
            "-y",
            "-hide_banner",
            "-loglevel",
            "error",
            "-i",
            str(source),
            str(temporary),
        ],
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        timeout=120,
        creationflags=CREATE_NO_WINDOW,
    )
    if completed.returncode != 0 or not temporary.exists():
        temporary.unlink(missing_ok=True)
        raise MediaValidationError("File logo tidak dapat dibaca sebagai gambar.")
    os.replace(temporary, target)


def save_watermark_image(
    project_id: str, original_name: str, temporary: Path
) -> dict[str, Any]:
    project_dir, manifest = _manifest(project_id)
    branding_dir = project_dir / "branding"
    target = branding_dir / "watermark.png"
    _convert_image_to_png(temporary, target)
    manifest["watermarkImage"] = {
        "filename": "watermark.png",
        "originalName": original_name,
        "sizeBytes": target.stat().st_size,
        "uploadedAt": utc_now(),
    }
    save_manifest(project_id, manifest)
    return get_project(project_id)


def delete_watermark_image(project_id: str) -> dict[str, Any]:
    project_dir, manifest = _manifest(project_id)
    (project_dir / "branding" / "watermark.png").unlink(missing_ok=True)
    manifest["watermarkImage"] = None
    save_manifest(project_id, manifest)
    return get_project(project_id)


def list_custom_presets() -> list[dict[str, Any]]:
    with connect() as connection:
        rows = connection.execute(
            "SELECT * FROM presets WHERE kind = 'custom' ORDER BY created_at DESC"
        ).fetchall()
    presets: list[dict[str, Any]] = []
    for row in rows:
        try:
            config = json.loads(str(row["config_json"]))
        except ValueError:
            continue
        presets.append(
            {
                "id": str(row["id"]),
                "name": str(row["name"]),
                "kind": "custom",
                "config": config,
                "createdAt": row["created_at"],
                "updatedAt": row["updated_at"],
            }
        )
    return presets


def create_custom_preset(name: str, config: dict[str, Any]) -> dict[str, Any]:
    clean_name = name.strip()
    if not clean_name:
        raise ProjectError("Nama preset wajib diisi.")
    if len(clean_name) > 60:
        raise ProjectError("Nama preset maksimal 60 karakter.")
    preset_id = f"custom-{uuid.uuid4().hex[:8]}"
    clean_config = dict(config)
    clean_config["presetId"] = preset_id
    watermark = dict(clean_config.get("watermark") or {})
    watermark.pop("imageSrc", None)
    clean_config["watermark"] = watermark
    now = utc_now()
    with connect() as connection:
        connection.execute(
            """
            INSERT INTO presets (id, name, kind, config_json, created_at, updated_at)
            VALUES (?, ?, 'custom', ?, ?, ?)
            """,
            (preset_id, clean_name, json.dumps(clean_config, ensure_ascii=False), now, now),
        )
    return {
        "id": preset_id,
        "name": clean_name,
        "kind": "custom",
        "config": clean_config,
        "createdAt": now,
        "updatedAt": now,
    }


def delete_custom_preset(preset_id: str) -> dict[str, Any]:
    with connect() as connection:
        cursor = connection.execute(
            "DELETE FROM presets WHERE id = ? AND kind = 'custom'", (preset_id,)
        )
        deleted = cursor.rowcount
    if not deleted:
        raise ProjectError("Preset kustom tidak ditemukan.")
    return {"ok": True}
