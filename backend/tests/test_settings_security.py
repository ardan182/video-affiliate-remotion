from __future__ import annotations

from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.core.security import UnsafePathError, ensure_within, slugify, unique_folder_name


def test_slugify_indonesian_text() -> None:
    assert slugify("Serum Glow — Desember!") == "serum-glow-desember"
    assert slugify("  ...  ") == "proyek"


def test_unique_folder_name(tmp_path: Path) -> None:
    (tmp_path / "serum").mkdir()
    (tmp_path / "serum-2").mkdir()
    assert unique_folder_name(tmp_path, "serum") == "serum-3"


def test_ensure_within_rejects_escape(tmp_path: Path) -> None:
    root = tmp_path / "projects"
    root.mkdir()
    with pytest.raises(UnsafePathError):
        ensure_within(root, root / ".." / "outside.txt")


def test_settings_root_and_validation(client: TestClient, tmp_path: Path) -> None:
    response = client.put(
        "/api/settings",
        json={"projectsRoot": str(tmp_path / "root-baru")},
    )
    assert response.status_code == 200
    assert response.json()["settings"]["projectsRoot"] == str(
        (tmp_path / "root-baru").resolve()
    )

    relative = client.put("/api/settings", json={"projectsRoot": "folder-relatif"})
    assert relative.status_code == 400

    invalid_whisper = client.put("/api/settings", json={"whisperModel": "besar"})
    assert invalid_whisper.status_code == 400

    invalid_tts = client.put("/api/settings", json={"ttsProvider": "lainnya"})
    assert invalid_tts.status_code == 400

    saved = client.put("/api/settings", json={"whisperModel": "base"}).json()
    assert saved["settings"]["whisperModel"] == "base"
