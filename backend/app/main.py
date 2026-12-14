from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api import captions, clips, editor, fs, media, projects, render, settings, voice
from app.core.secrets_store import SecretError
from app.core.config import API_PORT, FRONTEND_DEV_ORIGINS
from app.core.database import init_db
from app.core.runtime import runtime_checks
from app.core.security import UnsafePathError
from app.core.settings_store import get_projects_root
from app.services.ffprobe import MediaValidationError
from app.services.captions import CaptionError
from app.services.jobs import JobError, fail_stale_jobs
from app.services.projects import ProjectError
from app.services.renders import RenderError, cleanup_orphaned_render_temps
from app.services.tts import TtsError


@asynccontextmanager
async def lifespan(_: FastAPI):
    init_db()
    fail_stale_jobs()
    try:
        cleanup_orphaned_render_temps()
    except Exception:
        pass
    get_projects_root()
    yield


app = FastAPI(
    title="Affiliate Video Studio API",
    version="0.1.0",
    description="Layanan lokal untuk proyek, VO, caption, dan render video affiliate.",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=FRONTEND_DEV_ORIGINS,
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(ProjectError)
async def project_error_handler(_: Request, error: ProjectError) -> JSONResponse:
    return JSONResponse(status_code=400, content={"detail": str(error)})


@app.exception_handler(MediaValidationError)
async def media_error_handler(_: Request, error: MediaValidationError) -> JSONResponse:
    return JSONResponse(status_code=400, content={"detail": str(error)})


@app.exception_handler(JobError)
async def job_error_handler(_: Request, error: JobError) -> JSONResponse:
    return JSONResponse(status_code=409, content={"detail": str(error)})


@app.exception_handler(TtsError)
async def tts_error_handler(_: Request, error: TtsError) -> JSONResponse:
    return JSONResponse(status_code=400, content={"detail": str(error)})


@app.exception_handler(SecretError)
async def secret_error_handler(_: Request, error: SecretError) -> JSONResponse:
    return JSONResponse(status_code=400, content={"detail": str(error)})


@app.exception_handler(CaptionError)
async def caption_error_handler(_: Request, error: CaptionError) -> JSONResponse:
    return JSONResponse(status_code=400, content={"detail": str(error)})


@app.exception_handler(RenderError)
async def render_error_handler(_: Request, error: RenderError) -> JSONResponse:
    return JSONResponse(status_code=400, content={"detail": str(error)})


@app.exception_handler(UnsafePathError)
async def unsafe_path_handler(_: Request, error: UnsafePathError) -> JSONResponse:
    return JSONResponse(status_code=400, content={"detail": str(error)})


app.include_router(projects.router)
app.include_router(media.router)
app.include_router(settings.router)
app.include_router(fs.router)
app.include_router(voice.router)
app.include_router(captions.router)
app.include_router(editor.router)
app.include_router(render.router)
app.include_router(clips.router)


@app.get("/api/health")
def health() -> dict[str, object]:
    checks = runtime_checks()
    healthy = all(bool(check["ok"]) for check in checks.values())
    return {
        "status": "ok" if healthy else "degraded",
        "app": "Affiliate Video Studio",
        "port": API_PORT,
        "projectsRoot": str(get_projects_root()),
        "checks": checks,
    }


@app.get("/api")
def api_info() -> dict[str, str]:
    return {
        "name": "Affiliate Video Studio API",
        "docs": "/docs",
        "health": "/api/health",
    }


if __name__ == "__main__":  # pragma: no cover
    import uvicorn

    uvicorn.run(
        "app.main:app",
        host="127.0.0.1",
        port=API_PORT,
        reload=False,
    )
