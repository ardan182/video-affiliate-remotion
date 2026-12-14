from __future__ import annotations

from pathlib import Path

from fastapi import APIRouter, HTTPException

from app.core.settings_store import get_projects_root
from app.schemas import PickFolderRequest

router = APIRouter(prefix="/api/fs", tags=["filesystem"])


@router.post("/pick-folder")
def pick_folder(payload: PickFolderRequest) -> dict[str, object]:
    initial = payload.initialPath or str(get_projects_root())
    initial_path = Path(initial).expanduser()
    if not initial_path.is_dir():
        initial_path = initial_path.parent if initial_path.parent.is_dir() else get_projects_root()

    try:
        import tkinter as tk
        from tkinter import filedialog
    except Exception as error:  # pragma: no cover - depends on local Python build
        raise HTTPException(
            status_code=501,
            detail="Dialog folder tidak tersedia. Isi path secara manual.",
        ) from error

    try:
        root = tk.Tk()
        root.withdraw()
        root.attributes("-topmost", True)
        selected = filedialog.askdirectory(
            initialdir=str(initial_path),
            mustexist=False,
            title="Pilih folder proyek",
        )
        root.destroy()
    except Exception as error:  # pragma: no cover
        raise HTTPException(
            status_code=500,
            detail=f"Gagal membuka dialog folder: {error}",
        ) from error

    return {"path": selected or ""}
