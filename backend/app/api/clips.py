from __future__ import annotations

import uuid
from pathlib import Path

from fastapi import APIRouter, File, Form, HTTPException, UploadFile

from app.core.config import MAX_VIDEO_BYTES
from app.schemas import ClipsUpdateRequest, ClipSplitRequest
from app.services import jobs as job_service
from app.services.clips import add_clip, delete_clip, save_clips, split_clip
from app.services.projects import get_project_dir

router = APIRouter(tags=["clips"])


def _spool_clip(file: UploadFile, directory: Path) -> Path:
    directory.mkdir(parents=True, exist_ok=True)
    temporary = directory / f".upload-{uuid.uuid4().hex}.mp4"
    total = 0
    try:
        with temporary.open("wb") as output:
            while True:
                chunk = file.file.read(1024 * 1024)
                if not chunk:
                    break
                total += len(chunk)
                if total > MAX_VIDEO_BYTES:
                    raise HTTPException(
                        status_code=400,
                        detail="Ukuran video melebihi batas 1 GB.",
                    )
                output.write(chunk)
        if total == 0:
            raise HTTPException(status_code=400, detail="File video kosong.")
        return temporary
    except Exception:
        temporary.unlink(missing_ok=True)
        raise
    finally:
        file.file.close()


@router.post("/api/projects/{project_id}/clips")
def clips_upload(
    project_id: str,
    file: UploadFile = File(...),
    afterId: str | None = Form(default=None),
) -> dict[str, object]:
    original_name = Path(file.filename or "klip.mp4").name
    if Path(original_name).suffix.lower() != ".mp4":
        raise HTTPException(status_code=400, detail="File harus berformat MP4.")
    job_service.require_no_active_job(project_id, "Menambah klip")
    project_dir = get_project_dir(project_id)
    temporary = _spool_clip(file, project_dir / "input" / "clips")
    try:
        return {"project": add_clip(project_id, temporary, original_name, afterId)}
    finally:
        temporary.unlink(missing_ok=True)


@router.put("/api/projects/{project_id}/clips")
def clips_update(project_id: str, payload: ClipsUpdateRequest) -> dict[str, object]:
    job_service.require_no_active_job(project_id, "Mengubah klip")
    return {
        "project": save_clips(
            project_id, [clip.model_dump() for clip in payload.clips]
        )
    }


@router.delete("/api/projects/{project_id}/clips/{clip_id}")
def clips_delete(project_id: str, clip_id: str) -> dict[str, object]:
    job_service.require_no_active_job(project_id, "Menghapus klip")
    return {"project": delete_clip(project_id, clip_id)}


@router.post("/api/projects/{project_id}/clips/{clip_id}/split")
def clips_split(
    project_id: str, clip_id: str, payload: ClipSplitRequest
) -> dict[str, object]:
    job_service.require_no_active_job(project_id, "Memotong klip")
    return {"project": split_clip(project_id, clip_id, payload.atMs)}
