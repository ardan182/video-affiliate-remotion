from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from tests.conftest import create_project


def _upload_clip(
    client: TestClient,
    project_id: str,
    source: Path,
    name: str,
    after_id: str | None = None,
) -> object:
    data: dict[str, str] = {}
    if after_id:
        data["afterId"] = after_id
    with open(source, "rb") as handle:
        return client.post(
            f"/api/projects/{project_id}/clips",
            files={"file": (name, handle, "video/mp4")},
            data=data,
        )


def _clip_payload(clip: dict, **overrides: object) -> dict:
    payload = {
        "id": clip["id"],
        "title": clip.get("title") or "",
        "sourceInMs": clip.get("sourceInMs") or 0,
        "durationMs": clip.get("durationMs"),
        "effect": clip.get("effect") or "none",
        "motionPreset": clip.get("motionPreset") or "inherit",
        "motionStrength": clip.get("motionStrength") or "sedang",
        "transitionToNext": clip.get("transitionToNext")
        or {"type": "cut", "durationMs": 0},
    }
    payload.update(overrides)
    return payload


def test_legacy_video_migrates_to_single_clip(
    client: TestClient, tmp_path: Path, sample_video: Path
) -> None:
    project = create_project(client, tmp_path / "projects")
    with open(sample_video, "rb") as handle:
        upload = client.post(
            f"/api/projects/{project['id']}/video",
            files={"file": ("source.mp4", handle, "video/mp4")},
        )
    assert upload.status_code == 200, upload.text

    detail = client.get(f"/api/projects/{project['id']}").json()["project"]
    assert len(detail["clips"]) == 1
    clip = detail["clips"][0]
    assert clip["sourceUrl"].endswith("/input/source.mp4")
    assert clip["durationMs"] == clip["sourceDurationMs"] > 0
    assert clip["transitionToNext"] == {"type": "cut", "durationMs": 0}
    assert detail["video"]["sourceUrl"].endswith("/input/source.mp4")

    # ID migrasi stabil antar-baca.
    again = client.get(f"/api/projects/{project['id']}").json()["project"]
    assert again["clips"][0]["id"] == clip["id"]


def test_upload_and_insert_clips(
    client: TestClient, tmp_path: Path, sample_video: Path
) -> None:
    project = create_project(client, tmp_path / "projects")
    first = _upload_clip(client, project["id"], sample_video, "satu.mp4")
    assert first.status_code == 200, first.text  # type: ignore[attr-defined]
    clips = first.json()["project"]["clips"]  # type: ignore[attr-defined]
    assert len(clips) == 1
    assert clips[0]["filename"] == "satu.mp4"
    assert clips[0]["sourceUrl"].endswith(".mp4")
    assert not clips[0]["sourceUrl"].endswith("/input/source.mp4")

    second = _upload_clip(client, project["id"], sample_video, "dua.mp4")
    assert second.status_code == 200, second.text  # type: ignore[attr-defined]
    clips = second.json()["project"]["clips"]  # type: ignore[attr-defined]
    assert [clip["filename"] for clip in clips] == ["satu.mp4", "dua.mp4"]

    folder = Path(second.json()["project"]["folderPath"])  # type: ignore[attr-defined]
    assert (folder / "input" / clips[1]["storedName"]).is_file()


def test_save_clips_reorder_trim_and_transition(
    client: TestClient, tmp_path: Path, sample_video: Path
) -> None:
    project = create_project(client, tmp_path / "projects")
    _upload_clip(client, project["id"], sample_video, "satu.mp4")
    _upload_clip(client, project["id"], sample_video, "dua.mp4")
    clips = client.get(f"/api/projects/{project['id']}").json()["project"]["clips"]

    swapped = [
        _clip_payload(
            clips[1],
            effect="vivid",
            motionPreset="zoom-in",
            motionStrength="kuat",
            transitionToNext={"type": "fade", "durationMs": 400},
        ),
        _clip_payload(clips[0], sourceInMs=500, durationMs=2000),
    ]
    response = client.put(
        f"/api/projects/{project['id']}/clips", json={"clips": swapped}
    )
    assert response.status_code == 200, response.text
    saved = response.json()["project"]["clips"]
    assert saved[0]["id"] == clips[1]["id"]
    assert saved[0]["effect"] == "vivid"
    assert saved[0]["transitionToNext"] == {"type": "fade", "durationMs": 400}
    assert saved[1]["sourceInMs"] == 500
    assert saved[1]["durationMs"] == 2000
    # Transisi klip terakhir selalu cut.
    assert saved[1]["transitionToNext"]["type"] == "cut"


def test_save_clips_validation(
    client: TestClient, tmp_path: Path, sample_video: Path
) -> None:
    project = create_project(client, tmp_path / "projects")
    _upload_clip(client, project["id"], sample_video, "satu.mp4")
    _upload_clip(client, project["id"], sample_video, "dua.mp4")
    clips = client.get(f"/api/projects/{project['id']}").json()["project"]["clips"]
    url = f"/api/projects/{project['id']}/clips"

    # ID tidak cocok.
    unknown = [_clip_payload(clips[0]), _clip_payload(clips[1], id="clip_hantu")]
    assert client.put(url, json={"clips": unknown}).status_code == 400

    # Bagian klip melewati akhir sumber.
    beyond = [
        _clip_payload(clips[0], sourceInMs=clips[0]["sourceDurationMs"] - 500, durationMs=2000),
        _clip_payload(clips[1]),
    ]
    assert client.put(url, json={"clips": beyond}).status_code == 400

    # Transisi terlalu panjang untuk klip pendek (2000ms pada klip 2000ms).
    too_long = [
        _clip_payload(
            clips[0],
            durationMs=2000,
            transitionToNext={"type": "fade", "durationMs": 2000},
        ),
        _clip_payload(clips[1]),
    ]
    assert client.put(url, json={"clips": too_long}).status_code == 400

    # Klip terlalu pendek ditolak skema (422).
    too_short = [
        _clip_payload(clips[0], durationMs=500),
        _clip_payload(clips[1]),
    ]
    assert client.put(url, json={"clips": too_short}).status_code == 422


def test_split_and_delete_clip(
    client: TestClient, tmp_path: Path, sample_video: Path
) -> None:
    project = create_project(client, tmp_path / "projects")
    _upload_clip(client, project["id"], sample_video, "satu.mp4")
    clips = client.get(f"/api/projects/{project['id']}").json()["project"]["clips"]
    clip = clips[0]

    split = client.post(
        f"/api/projects/{project['id']}/clips/{clip['id']}/split",
        json={"atMs": 2000},
    )
    assert split.status_code == 200, split.text
    parts = split.json()["project"]["clips"]
    assert len(parts) == 2
    assert parts[0]["durationMs"] == 2000
    assert parts[1]["sourceInMs"] == 2000
    assert parts[0]["storedName"] == parts[1]["storedName"]
    folder = Path(split.json()["project"]["folderPath"])
    stored = folder / "input" / parts[0]["storedName"]

    # Hapus satu bagian: berkas bersama tidak ikut terhapus.
    removed = client.delete(
        f"/api/projects/{project['id']}/clips/{parts[0]['id']}"
    )
    assert removed.status_code == 200, removed.text
    assert stored.is_file()

    # Hapus bagian terakhir: berkas ikut bersih.
    last_id = removed.json()["project"]["clips"][0]["id"]
    deleted = client.delete(f"/api/projects/{project['id']}/clips/{last_id}")
    assert deleted.status_code == 200, deleted.text
    assert deleted.json()["project"]["clips"] == []
    assert not stored.exists()


def test_render_props_include_all_clips(
    client: TestClient, tmp_path: Path, sample_video: Path
) -> None:
    from app.services.clips import normalize_clips
    from app.services.renders import build_render_props
    from app.core.json_store import read_json
    from app.services.projects import get_project_dir

    project = create_project(client, tmp_path / "projects")
    _upload_clip(client, project["id"], sample_video, "satu.mp4")
    _upload_clip(client, project["id"], sample_video, "dua.mp4")

    manifest = read_json(get_project_dir(project["id"]) / "project.json")
    manifest["voice"] = {"durationMs": 5000}
    props, meta = build_render_props(
        project["id"], manifest, {"ratio": "9:16", "resolution": "720p"}, "http://x"
    )
    assert meta["clipCount"] == 2
    assert len(props["clips"]) == 2
    assert props["clips"][0]["src"].startswith("http://x/input/clips/")
    assert len(normalize_clips(manifest)) == 2
