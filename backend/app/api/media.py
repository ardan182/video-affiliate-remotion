from __future__ import annotations

import mimetypes
from pathlib import Path
from typing import Iterator

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import FileResponse, StreamingResponse

from app.core.security import UnsafePathError, ensure_within
from app.services.projects import get_project_dir

router = APIRouter(prefix="/api/media", tags=["media"])

ALLOWED_TOP_LEVEL = {
    "input",
    "audio",
    "captions",
    "branding",
    "renders",
    "script",
    "logs",
}

CHUNK_SIZE = 256 * 1024


def _parse_range(value: str, file_size: int) -> tuple[int, int] | None:
    if not value.startswith("bytes="):
        return None
    raw = value.removeprefix("bytes=").split(",", 1)[0].strip()
    if "-" not in raw:
        return None
    start_raw, end_raw = raw.split("-", 1)
    try:
        if start_raw == "":
            length = int(end_raw)
            start = max(0, file_size - length)
            end = file_size - 1
        else:
            start = int(start_raw)
            end = int(end_raw) if end_raw else file_size - 1
    except ValueError:
        return None
    if start < 0 or start >= file_size or end < start:
        return None
    return start, min(end, file_size - 1)


def _iter_file(path: Path, start: int, length: int) -> Iterator[bytes]:
    remaining = length
    with path.open("rb") as handle:
        handle.seek(start)
        while remaining > 0:
            chunk = handle.read(min(CHUNK_SIZE, remaining))
            if not chunk:
                break
            remaining -= len(chunk)
            yield chunk


@router.get("/{project_id}/{asset_path:path}")
def media_file(project_id: str, asset_path: str, request: Request):
    project_dir = get_project_dir(project_id)
    normalized = asset_path.replace("\\", "/")
    parts = [part for part in normalized.split("/") if part]
    if not parts or parts[0] not in ALLOWED_TOP_LEVEL or any(
        part in {"..", "."} for part in parts
    ):
        raise HTTPException(status_code=404, detail="Aset tidak ditemukan.")

    try:
        target = ensure_within(project_dir, project_dir.joinpath(*parts))
    except UnsafePathError as error:
        raise HTTPException(status_code=404, detail="Aset tidak ditemukan.") from error

    if not target.is_file():
        raise HTTPException(status_code=404, detail="Aset tidak ditemukan.")

    media_type = mimetypes.guess_type(target.name)[0] or "application/octet-stream"
    file_size = target.stat().st_size
    range_header = request.headers.get("range")
    headers = {
        "Accept-Ranges": "bytes",
        "Cache-Control": "no-store",
    }

    if range_header:
        parsed = _parse_range(range_header, file_size)
        if parsed is None:
            raise HTTPException(
                status_code=416,
                detail="Rentang byte tidak valid.",
                headers={"Content-Range": f"bytes */{file_size}"},
            )
        start, end = parsed
        length = end - start + 1
        headers["Content-Range"] = f"bytes {start}-{end}/{file_size}"
        headers["Content-Length"] = str(length)
        return StreamingResponse(
            _iter_file(target, start, length),
            status_code=206,
            media_type=media_type,
            headers=headers,
        )

    return FileResponse(target, media_type=media_type, headers=headers)
