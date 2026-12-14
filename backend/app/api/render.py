from __future__ import annotations

from fastapi import APIRouter

from app.schemas import RenderRequest
from app.services import jobs as job_service
from app.services.renders import render_worker, validate_render_prerequisites

router = APIRouter(tags=["render"])


@router.post("/api/projects/{project_id}/render", status_code=202)
def render_start(project_id: str, payload: RenderRequest | None = None) -> dict[str, object]:
    validate_render_prerequisites(project_id)
    editor = payload.editor.model_dump() if payload and payload.editor else None
    job = job_service.create_and_start_job(
        project_id=project_id,
        job_type="render",
        payload={"editor": editor} if editor else {},
        worker=render_worker(project_id, editor),
    )
    return {"job": job}
