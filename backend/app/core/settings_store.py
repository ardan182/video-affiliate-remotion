from __future__ import annotations

from pathlib import Path

from app.core.config import DEFAULT_PROJECTS_ROOT
from app.core.database import connect

DEFAULT_SETTINGS = {
    "projects_root": str(DEFAULT_PROJECTS_ROOT),
    "whisper_model": "small",
    "tts_provider": "gemini",
    "caption_language": "id",
    "gemini_model": "gemini-flash",
}


def get_setting(key: str, default: str | None = None) -> str | None:
    with connect() as connection:
        row = connection.execute(
            "SELECT value FROM settings WHERE key = ?", (key,)
        ).fetchone()
    if row is None:
        return default
    return str(row["value"])


def set_setting(key: str, value: str) -> None:
    with connect() as connection:
        connection.execute(
            """
            INSERT INTO settings (key, value) VALUES (?, ?)
            ON CONFLICT(key) DO UPDATE SET value = excluded.value
            """,
            (key, value),
        )


def get_projects_root() -> Path:
    raw = get_setting("projects_root", str(DEFAULT_PROJECTS_ROOT))
    root = Path(raw or str(DEFAULT_PROJECTS_ROOT)).expanduser().resolve()
    root.mkdir(parents=True, exist_ok=True)
    return root


def set_projects_root(raw_path: str) -> Path:
    path = Path(raw_path).expanduser()
    if not path.is_absolute():
        raise ValueError("Folder proyek harus berupa path absolut.")
    resolved = path.resolve()
    resolved.mkdir(parents=True, exist_ok=True)
    if not resolved.is_dir():
        raise ValueError("Path folder proyek tidak valid.")
    set_setting("projects_root", str(resolved))
    return resolved


def get_all_settings() -> dict[str, str]:
    values = dict(DEFAULT_SETTINGS)
    with connect() as connection:
        rows = connection.execute("SELECT key, value FROM settings").fetchall()
    for row in rows:
        values[str(row["key"])] = str(row["value"])
    return values
