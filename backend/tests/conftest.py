from __future__ import annotations

from pathlib import Path

import pytest
from fastapi.testclient import TestClient

SAMPLE_VIDEO = (
    Path(__file__).resolve().parents[2] / "frontend" / "public" / "spike" / "test.mp4"
)


@pytest.fixture()
def client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    from app.core import database

    monkeypatch.setattr(database, "DATABASE_PATH", tmp_path / "studio.db")
    database.init_db()

    from app.main import app

    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture()
def sample_video() -> Path:
    assert SAMPLE_VIDEO.exists(), "Aset video spike tidak ditemukan."
    return SAMPLE_VIDEO


def create_project(client: TestClient, root: Path, name: str = "Serum Glow") -> dict:
    response = client.post(
        "/api/projects",
        json={"name": name, "rootPath": str(root)},
    )
    assert response.status_code == 201, response.text
    return response.json()["project"]
