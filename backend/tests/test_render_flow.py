from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from tests.conftest import create_project
from tests.test_editor_flow import valid_editor
from tests.test_video_flow import _upload
from tests.test_voice_flow import _wait_job


def test_render_requires_video_voice_and_captions(
    client: TestClient, tmp_path: Path
) -> None:
    project = create_project(client, tmp_path / "projects")
    response = client.post(
        f"/api/projects/{project['id']}/render", json={"editor": valid_editor()}
    )
    assert response.status_code == 400
    assert "Video" in response.json()["detail"]


def test_full_render_produces_mp4_and_srt(
    client: TestClient, tmp_path: Path, sample_video: Path
) -> None:
    settings = client.put("/api/settings", json={"whisperModel": "tiny"})
    assert settings.status_code == 200

    project = create_project(client, tmp_path / "projects")
    folder = Path(project["folderPath"])

    upload = _upload(client, project["id"], sample_video)
    assert upload.status_code == 200, upload.text

    script = client.put(
        f"/api/projects/{project['id']}/script",
        json={
            "script": {
                "mode": "paste",
                "text": "Halo, ini tes render untuk serum glow.",
                "language": "id",
            },
            "product": {"name": "Serum Glow"},
        },
    )
    assert script.status_code == 200, script.text

    voice = client.post(
        f"/api/projects/{project['id']}/voice",
        json={
            "provider": "edge",
            "voiceName": "id-ID-GadisNeural",
            "language": "id",
            "style": "santai",
        },
    )
    assert voice.status_code == 202, voice.text
    assert _wait_job(client, voice.json()["job"]["id"])["status"] == "succeeded"

    captions = client.post(
        f"/api/projects/{project['id']}/captions", json={"language": "id"}
    )
    assert captions.status_code == 202, captions.text
    caption_job = _wait_job(client, captions.json()["job"]["id"], timeout=300)
    assert caption_job["status"] == "succeeded", caption_job

    editor_response = client.put(
        f"/api/projects/{project['id']}/editor", json=valid_editor()
    )
    assert editor_response.status_code == 200, editor_response.text

    render = client.post(
        f"/api/projects/{project['id']}/render", json={"editor": valid_editor()}
    )
    assert render.status_code == 202, render.text
    render_job = _wait_job(client, render.json()["job"]["id"], timeout=900)
    assert render_job["status"] == "succeeded", render_job
    assert render_job["output"]["width"] == 720
    assert render_job["output"]["height"] == 1280

    detail = client.get(f"/api/projects/{project['id']}").json()["project"]
    assert len(detail["renders"]) == 1
    entry = detail["renders"][0]
    assert entry["width"] == 720
    assert entry["height"] == 1280
    mp4_path = folder / entry["mp4Path"]
    srt_path = folder / entry["srtPath"]
    assert mp4_path.is_file()
    assert srt_path.is_file()
    assert "-->" in srt_path.read_text(encoding="utf-8")

    # Media MP4 dapat dialirkan (Range) dan SRT dapat diunduh.
    ranged = client.get(
        entry["mp4Url"], headers={"Range": "bytes=0-99"}
    )
    assert ranged.status_code == 206
    srt_response = client.get(entry["srtUrl"])
    assert srt_response.status_code == 200
    assert "-->" in srt_response.text

    # Tidak ada file temporer render yang tertinggal.
    assert not list((folder / "renders").glob(".render-*"))
    assert not list((folder / "renders").glob(".props-*"))
