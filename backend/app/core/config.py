from __future__ import annotations

import os
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[2]
ROOT_DIR = BACKEND_DIR.parent
FRONTEND_DIR = ROOT_DIR / "frontend"
DATA_DIR = BACKEND_DIR / "data"
SECRETS_PATH = DATA_DIR / "secrets.json"
DATABASE_PATH = DATA_DIR / "studio.db"
LOG_DIR = DATA_DIR / "logs"
RENDER_LOG_DIR = LOG_DIR / "renders"

DEFAULT_PROJECTS_ROOT = Path(
    os.environ.get("AFFILIATE_PROJECTS_ROOT", r"D:\AffiliateProjects")
).expanduser()

API_HOST = "127.0.0.1"
API_PORT = int(os.environ.get("AFFILIATE_API_PORT", "8420"))
FRONTEND_DEV_ORIGINS = [
    "http://127.0.0.1:5173",
    "http://localhost:5173",
]

MAX_VIDEO_DURATION_MS = 3 * 60 * 1000
MAX_VIDEO_BYTES = 1024 * 1024 * 1024
ALLOWED_VIDEO_EXTENSIONS = {".mp4"}

WHISPER_MODEL_DEFAULT = os.environ.get("AFFILIATE_WHISPER_MODEL", "small")

for directory in (DATA_DIR, LOG_DIR, RENDER_LOG_DIR):
    directory.mkdir(parents=True, exist_ok=True)
