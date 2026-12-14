from __future__ import annotations

import uuid
from pathlib import Path

from fastapi import APIRouter, File, HTTPException, UploadFile

from app.schemas import CustomPresetRequest, EditorConfigInput
from app.services.editor import (
    ALLOWED_IMAGE_EXTENSIONS,
    ALLOWED_MUSIC_EXTENSIONS,
    MAX_MEDIA_BYTES,
    MAX_MUSIC_BYTES,
    create_custom_preset,
    delete_custom_preset,
    delete_music,
    delete_watermark_image,
    list_custom_presets,
    save_music_upload,
    save_watermark_image,
    update_editor,
)
from app.services.projects import get_project_dir

router = APIRouter(tags=["editor", "presets"])


def _spool_upload(file: UploadFile, directory: Path, suffix: str, max_bytes: int) -> Path:
    directory.mkdir(parents=True, exist_ok=True)
    temporary = directory / f".upload-{uuid.uuid4().hex}{suffix}"
    total = 0
    try:
        with temporary.open("wb") as output:
            while True:
                chunk = file.file.read(1024 * 1024)
                if not chunk:
                    break
                total += len(chunk)
                if total > max_bytes:
                    raise HTTPException(
                        status_code=400,
                        detail="Ukuran file melebihi batas yang diizinkan.",
                    )
                output.write(chunk)
        if total == 0:
            raise HTTPException(status_code=400, detail="File kosong.")
        return temporary
    except Exception:
        temporary.unlink(missing_ok=True)
        raise
    finally:
        file.file.close()


@router.put("/api/projects/{project_id}/editor")
def editor_update(project_id: str, payload: EditorConfigInput) -> dict[str, object]:
    return {"project": update_editor(project_id, payload.model_dump())}


@router.post("/api/projects/{project_id}/music")
def music_upload(project_id: str, file: UploadFile = File(...)) -> dict[str, object]:
    original_name = Path(file.filename or "music.mp3").name
    extension = Path(original_name).suffix.lower()
    if extension not in ALLOWED_MUSIC_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail="Musik harus berformat MP3, WAV, M4A, OGG, OPUS, atau FLAC.",
        )
    project_dir = get_project_dir(project_id)
    temporary = _spool_upload(
        file, project_dir / "audio" / "music", extension, MAX_MUSIC_BYTES
    )
    try:
        return {"project": save_music_upload(project_id, original_name, temporary)}
    finally:
        temporary.unlink(missing_ok=True)


@router.delete("/api/projects/{project_id}/music")
def music_delete(project_id: str) -> dict[str, object]:
    return {"project": delete_music(project_id)}


@router.post("/api/projects/{project_id}/watermark-image")
def watermark_upload(project_id: str, file: UploadFile = File(...)) -> dict[str, object]:
    original_name = Path(file.filename or "logo.png").name
    extension = Path(original_name).suffix.lower()
    if extension not in ALLOWED_IMAGE_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail="Logo harus berformat PNG, JPG, atau WebP.",
        )
    project_dir = get_project_dir(project_id)
    temporary = _spool_upload(
        file, project_dir / "branding", extension, MAX_MEDIA_BYTES
    )
    try:
        return {"project": save_watermark_image(project_id, original_name, temporary)}
    finally:
        temporary.unlink(missing_ok=True)


@router.delete("/api/projects/{project_id}/watermark-image")
def watermark_delete(project_id: str) -> dict[str, object]:
    return {"project": delete_watermark_image(project_id)}


@router.get("/api/presets/custom")
def presets_list() -> dict[str, object]:
    return {"presets": list_custom_presets()}


@router.post("/api/presets/custom", status_code=201)
def presets_create(payload: CustomPresetRequest) -> dict[str, object]:
    return {"preset": create_custom_preset(payload.name, payload.config.model_dump())}


@router.delete("/api/presets/custom/{preset_id}")
def presets_delete(preset_id: str) -> dict[str, object]:
    return delete_custom_preset(preset_id)
