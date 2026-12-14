from __future__ import annotations

from fastapi import APIRouter

from app.schemas import RenderRequest
from app.services import jobs as job_service
from app.services.projects import get_project_dir
from app.services.renders import (
    render_disk_preflight,
    render_meta_for,
    render_worker,
    validate_render_prerequisites,
)

router = APIRouter(tags=["render"])


@router.get("/api/projects/{project_id}/render/preflight")
def render_preflight(
    project_id: str, ratio: str | None = None, resolution: str | None = None
) -> dict[str, object]:
    meta = render_meta_for(project_id, ratio=ratio, resolution=resolution)
    return {
        "preflight": render_disk_preflight(get_project_dir(project_id), meta)
    }


@router.post("/api/projects/{project_id}/render", status_code=202)
def render_start(project_id: str, payload: RenderRequest | None = None) -> dict[str, object]:
    editor = payload.editor.model_dump() if payload and payload.editor else None
    validate_render_prerequisites(project_id, editor)
    job = job_service.create_and_start_job(
        project_id=project_id,
        job_type="render",
        payload={"editor": editor} if editor else {},
        worker=render_worker(project_id, editor),
    )
    return {"job": job}
