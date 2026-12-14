from __future__ import annotations

import re
import unicodedata
from pathlib import Path


class UnsafePathError(ValueError):
    pass


def slugify(value: str) -> str:
    normalized = unicodedata.normalize("NFKD", value)
    ascii_value = normalized.encode("ascii", "ignore").decode("ascii")
    slug = re.sub(r"[^a-zA-Z0-9]+", "-", ascii_value).strip("-").lower()
    return slug or "proyek"


def unique_folder_name(root: Path, base_slug: str) -> str:
    candidate = base_slug
    index = 2
    while (root / candidate).exists():
        candidate = f"{base_slug}-{index}"
        index += 1
    return candidate


def ensure_within(base: Path, target: Path) -> Path:
    base_resolved = base.resolve()
    target_resolved = target.resolve()
    try:
        target_resolved.relative_to(base_resolved)
    except ValueError as error:
        raise UnsafePathError("Path berada di luar folder proyek.") from error
    return target_resolved


def safe_join(base: Path, *parts: str) -> Path:
    candidate = base.joinpath(*parts)
    return ensure_within(base, candidate)


def ensure_project_dir(project_dir: Path) -> Path:
    resolved = project_dir.resolve()
    if not resolved.is_dir():
        raise UnsafePathError("Folder proyek tidak ditemukan.")
    if resolved.parent == resolved:
        raise UnsafePathError("Folder proyek tidak valid.")
    return resolved
