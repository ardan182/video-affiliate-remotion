from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from tests.conftest import create_project

JPEG_SIGNATURE = b"\xff\xd8\xff"


def _upload(client: TestClient, project_id: str, source: Path, name: str = "source.mp4"):
    with source.open("rb") as handle:
        return client.post(
            f"/api/projects/{project_id}/video",
            files={"file": (name, handle, "video/mp4")},
        )


def test_upload_video_reads_metadata_and_poster(
    client: TestClient, tmp_path: Path, sample_video: Path
) -> None:
    project = create_project(client, tmp_path / "projects")
    response = _upload(client, project["id"], sample_video)
    assert response.status_code == 200, response.text

    payload = response.json()
    video = payload["video"]
    assert video["durationMs"] == 6000
    assert video["width"] == 720
    assert video["height"] == 1280
    assert video["hasAudio"] is True
    assert video["filename"] == "source.mp4"

    detail = payload["project"]
    assert detail["video"]["sourceUrl"].endswith("/input/source.mp4")
    assert detail["video"]["posterUrl"].endswith("/input/poster.jpg")

    folder = Path(project["folderPath"])
    assert (folder / "input" / "source.mp4").is_file()
    poster = folder / "input" / "poster.jpg"
    assert poster.is_file()
    assert poster.read_bytes()[:3] == JPEG_SIGNATURE


def test_media_range_and_poster_headers(
    client: TestClient, tmp_path: Path, sample_video: Path
) -> None:
    project = create_project(client, tmp_path / "projects")
    _upload(client, project["id"], sample_video)

    ranged = client.get(
        f"/api/media/{project['id']}/input/source.mp4",
        headers={"Range": "bytes=0-99"},
    )
    assert ranged.status_code == 206
    assert len(ranged.content) == 100
    assert ranged.headers["content-range"].startswith("bytes 0-99/")

    poster = client.get(f"/api/media/{project['id']}/input/poster.jpg")
    assert poster.status_code == 200
    assert poster.headers["content-type"] == "image/jpeg"

    missing = client.get(f"/api/media/{project['id']}/input/nope.mp4")
    assert missing.status_code == 404


def test_replacing_video_archives_previous_source(
    client: TestClient, tmp_path: Path, sample_video: Path
) -> None:
    project = create_project(client, tmp_path / "projects")
    assert _upload(client, project["id"], sample_video, "first.mp4").status_code == 200
    assert _upload(client, project["id"], sample_video, "second.mp4").status_code == 200

    folder = Path(project["folderPath"])
    archived = list((folder / "input" / "archive").glob("source-*.mp4"))
    assert len(archived) == 1
    assert (folder / "input" / "source.mp4").is_file()


def test_rejects_non_mp4_and_invalid_video(client: TestClient, tmp_path: Path) -> None:
    project = create_project(client, tmp_path / "projects")
    folder = Path(project["folderPath"])

    wrong_extension = client.post(
        f"/api/projects/{project['id']}/video",
        files={"file": ("clip.mov", b"data", "video/quicktime")},
    )
    assert wrong_extension.status_code == 400
    assert not (folder / "input" / "source.mp4").exists()

    invalid = client.post(
        f"/api/projects/{project['id']}/video",
        files={"file": ("broken.mp4", b"bukan video", "video/mp4")},
    )
    assert invalid.status_code == 400
    assert not (folder / "input" / "source.mp4").exists()
    assert not list((folder / "input").glob(".upload-*"))


def test_delete_project_requires_confirmation_and_removes_files(
    client: TestClient, tmp_path: Path
) -> None:
    project = create_project(client, tmp_path / "projects")
    folder = Path(project["folderPath"])

    unconfirmed = client.delete(f"/api/projects/{project['id']}")
    assert unconfirmed.status_code == 400
    assert folder.is_dir()

    keep_files = client.delete(
        f"/api/projects/{project['id']}",
        params={"confirm": "true", "deleteFiles": "false"},
    )
    assert keep_files.status_code == 200
    assert folder.is_dir()
    assert client.get(f"/api/projects/{project['id']}").status_code == 400

    second = create_project(client, tmp_path / "projects", "Hapus Total")
    second_folder = Path(second["folderPath"])
    removed = client.delete(
        f"/api/projects/{second['id']}",
        params={"confirm": "true", "deleteFiles": "true"},
    )
    assert removed.status_code == 200
    assert not second_folder.exists()
