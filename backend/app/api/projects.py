from __future__ import annotations

import os
import shutil
import uuid
from datetime import datetime
from pathlib import Path

from fastapi import APIRouter, File, HTTPException, UploadFile

from app.core.config import MAX_VIDEO_BYTES
from app.core.json_store import read_json
from app.schemas import (
    CreateProjectRequest,
    MoveProjectRequest,
    UpdateProjectRequest,
    UpdateScriptWorkspaceRequest,
)
from app.services import jobs as job_service
from app.services.ffprobe import MediaValidationError, extract_poster, probe_video
from app.services.projects import (
    create_project,
    delete_project,
    get_project,
    get_project_dir,
    list_projects,
    move_project,
    open_project_folder,
    save_manifest,
    update_project,
    update_script_workspace,
)

router = APIRouter(prefix="/api/projects", tags=["projects"])


@router.get("")
def projects_index() -> dict[str, object]:
    return {"projects": list_projects()}


@router.post("", status_code=201)
def projects_create(payload: CreateProjectRequest) -> dict[str, object]:
    project = create_project(payload.name, payload.rootPath)
    return {"project": project}


@router.get("/{project_id}")
def projects_show(project_id: str) -> dict[str, object]:
    return {"project": get_project(project_id)}


@router.patch("/{project_id}")
def projects_update(project_id: str, payload: UpdateProjectRequest) -> dict[str, object]:
    project = update_project(project_id, payload.name)
    return {"project": project}


@router.delete("/{project_id}")
def projects_delete(
    project_id: str,
    confirm: bool = False,
    deleteFiles: bool = True,
) -> dict[str, object]:
    if not confirm:
        raise HTTPException(
            status_code=400,
            detail="Penghapusan proyek membutuhkan konfirmasi.",
        )
    return delete_project(project_id, deleteFiles)


@router.put("/{project_id}/script")
def projects_update_script(
    project_id: str, payload: UpdateScriptWorkspaceRequest
) -> dict[str, object]:
    project = update_script_workspace(
        project_id,
        product=payload.product.model_dump() if payload.product else None,
        script=payload.script.model_dump() if payload.script else None,
    )
    return {"project": project}


@router.post("/{project_id}/move")
def projects_move(project_id: str, payload: MoveProjectRequest) -> dict[str, object]:
    project = move_project(project_id, payload.rootPath)
    return {"project": project}


@router.post("/{project_id}/open-folder")
def projects_open_folder(project_id: str) -> dict[str, object]:
    return open_project_folder(project_id)


@router.post("/{project_id}/video")
def projects_upload_video(
    project_id: str,
    file: UploadFile = File(...),
) -> dict[str, object]:
    original_name = Path(file.filename or "video.mp4").name
    extension = Path(original_name).suffix.lower()
    if extension != ".mp4":
        raise HTTPException(status_code=400, detail="File harus berformat MP4.")

    job_service.require_no_active_job(project_id, "Mengganti video")
    project_dir = get_project_dir(project_id)
    input_dir = project_dir / "input"
    input_dir.mkdir(parents=True, exist_ok=True)
    temporary = input_dir / f".upload-{uuid.uuid4().hex}.mp4"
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

        metadata = probe_video(temporary)
        metadata["filename"] = original_name
        metadata["uploadedAt"] = datetime.now().astimezone().isoformat(timespec="seconds")

        source = input_dir / "source.mp4"
        if source.exists():
            archive_dir = input_dir / "archive"
            archive_dir.mkdir(parents=True, exist_ok=True)
            stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
            archived = archive_dir / f"source-{stamp}.mp4"
            counter = 2
            while archived.exists():
                archived = archive_dir / f"source-{stamp}-{counter}.mp4"
                counter += 1
            shutil.move(str(source), str(archived))

        os.replace(temporary, source)

        try:
            extract_poster(source, input_dir / "poster.jpg", metadata)
        except MediaValidationError:
            # Thumbnail failure must not invalidate a valid source video.
            (input_dir / "poster.jpg").unlink(missing_ok=True)

        manifest = read_json(project_dir / "project.json")
        manifest["video"] = metadata
        # Unggahan video tunggal menggantikan susunan klip lama.
        manifest.pop("clips", None)
        save_manifest(project_id, manifest)

        return {"project": get_project(project_id), "video": metadata}
    finally:
        temporary.unlink(missing_ok=True)
        file.file.close()
