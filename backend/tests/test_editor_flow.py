from __future__ import annotations

import struct
import wave
import zlib
from pathlib import Path

from fastapi.testclient import TestClient

from tests.conftest import create_project


def _make_png(width: int = 8, height: int = 8) -> bytes:
    def chunk(kind: bytes, data: bytes) -> bytes:
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))

    raw = b"".join(b"\x00" + b"\xff\x00\x00\xff" * width for _ in range(height))
    return (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0))
        + chunk(b"IDAT", zlib.compress(raw))
        + chunk(b"IEND", b"")
    )


TINY_PNG = _make_png()


def valid_editor() -> dict:
    return {
        "presetId": "clean-bold",
        "ratio": "9:16",
        "resolution": "720p",
        "video": {
            "fit": "cover",
            "focusX": 50,
            "focusY": 50,
            "shortVideoBehavior": "freeze",
        },
        "captions": {
            "fontSize": 58,
            "fontWeight": 800,
            "letterSpacing": 0,
            "color": "#ffffff",
            "highlightColor": "#ffc93c",
            "highlightTextColor": "#1f1d1a",
            "strokeColor": "#1f1d1a",
            "strokeWidth": 4,
            "position": "bottom",
            "offsetPercent": 12,
            "uppercase": False,
            "maxWidthPercent": 86,
            "background": "transparent",
            "cornerRadius": 12,
            "paddingX": 10,
            "paddingY": 4,
        },
        "cta": {
            "enabled": True,
            "text": "Cek keranjang kuning",
            "backgroundColor": "#ffc93c",
            "textColor": "#1f1d1a",
            "borderColor": "#1f1d1a",
            "position": "bottom",
            "offsetPercent": 24,
            "showLastMs": 4000,
        },
        "watermark": {
            "enabled": True,
            "text": "@toko",
            "opacity": 0.8,
            "position": "top-right",
            "sizePercent": 10,
        },
        "audio": {
            "sourceVolume": 0.15,
            "musicVolume": 0.18,
            "ducking": True,
            "voiceoverVolume": 1,
        },
    }


def test_save_editor_config_persists(client: TestClient, tmp_path: Path) -> None:
    project = create_project(client, tmp_path / "projects")
    config = valid_editor()
    config["ratio"] = "16:9"
    config["resolution"] = "1080p"
    config["captions"]["fontSize"] = 44

    response = client.put(f"/api/projects/{project['id']}/editor", json=config)
    assert response.status_code == 200, response.text
    editor = response.json()["project"]["editor"]
    assert editor["ratio"] == "16:9"
    assert editor["resolution"] == "1080p"
    assert editor["captions"]["fontSize"] == 44

    reloaded = client.get(f"/api/projects/{project['id']}").json()["project"]
    assert reloaded["editor"]["ratio"] == "16:9"


def test_editor_validation_rejects_bad_values(client: TestClient, tmp_path: Path) -> None:
    project = create_project(client, tmp_path / "projects")

    bad_ratio = valid_editor()
    bad_ratio["ratio"] = "1:1"
    assert (
        client.put(f"/api/projects/{project['id']}/editor", json=bad_ratio).status_code
        == 422
    )

    bad_color = valid_editor()
    bad_color["captions"]["color"] = "bukan-warna"
    assert (
        client.put(f"/api/projects/{project['id']}/editor", json=bad_color).status_code
        == 422
    )

    bad_focus = valid_editor()
    bad_focus["video"]["focusX"] = 150
    assert (
        client.put(f"/api/projects/{project['id']}/editor", json=bad_focus).status_code
        == 422
    )


def test_editor_effects_default_when_omitted(client: TestClient, tmp_path: Path) -> None:
    project = create_project(client, tmp_path / "projects")
    config = valid_editor()
    assert "effects" not in config

    response = client.put(f"/api/projects/{project['id']}/editor", json=config)
    assert response.status_code == 200, response.text
    effects = response.json()["project"]["editor"]["effects"]
    assert effects["captionAnimation"] == "pop"
    assert effects["ctaAnimation"] == "pop"
    assert effects["cameraMotion"] == "none"
    assert effects["intensity"] == 60
    assert effects["intro"] == {
        "enabled": False,
        "text": "",
        "durationMs": 2000,
        "transition": "fade",
    }
    assert effects["outro"] == {
        "enabled": False,
        "text": "",
        "durationMs": 3000,
        "transition": "fade",
    }


def test_editor_effects_round_trip(client: TestClient, tmp_path: Path) -> None:
    project = create_project(client, tmp_path / "projects")
    config = valid_editor()
    config["effects"] = {
        "captionAnimation": "karaoke-bounce",
        "ctaAnimation": "slide-up",
        "cameraMotion": "zoom-in",
        "intensity": 80,
        "intro": {
            "enabled": True,
            "text": "Promo hari ini!",
            "durationMs": 2500,
            "transition": "slide-left",
        },
        "outro": {
            "enabled": True,
            "text": "Cek keranjang kuning",
            "durationMs": 3500,
            "transition": "flip",
        },
    }

    response = client.put(f"/api/projects/{project['id']}/editor", json=config)
    assert response.status_code == 200, response.text
    assert response.json()["project"]["editor"]["effects"] == config["effects"]

    reloaded = client.get(f"/api/projects/{project['id']}").json()["project"]
    assert reloaded["editor"]["effects"]["intro"]["text"] == "Promo hari ini!"
    assert reloaded["editor"]["effects"]["cameraMotion"] == "zoom-in"


def test_editor_effects_validation_rejects_bad_values(
    client: TestClient, tmp_path: Path
) -> None:
    project = create_project(client, tmp_path / "projects")
    url = f"/api/projects/{project['id']}/editor"

    bad_caption = valid_editor()
    bad_caption["effects"] = {"captionAnimation": "tidak-ada"}
    assert client.put(url, json=bad_caption).status_code == 422

    bad_transition = valid_editor()
    bad_transition["effects"] = {"intro": {"transition": "putar"}}
    assert client.put(url, json=bad_transition).status_code == 422

    bad_intensity = valid_editor()
    bad_intensity["effects"] = {"intensity": 150}
    assert client.put(url, json=bad_intensity).status_code == 422

    bad_duration = valid_editor()
    bad_duration["effects"] = {"outro": {"durationMs": 100}}
    assert client.put(url, json=bad_duration).status_code == 422


def _write_wav(path: Path, seconds: int = 1) -> Path:
    with wave.open(str(path), "wb") as handle:
        handle.setnchannels(1)
        handle.setsampwidth(2)
        handle.setframerate(22050)
        handle.writeframes(b"\x00\x00" * 22050 * seconds)
    return path


def test_music_upload_and_delete(client: TestClient, tmp_path: Path) -> None:
    project = create_project(client, tmp_path / "projects")
    folder = Path(project["folderPath"])
    source = _write_wav(tmp_path / "musik.wav")

    with source.open("rb") as handle:
        response = client.post(
            f"/api/projects/{project['id']}/music",
            files={"file": ("musik-latar.wav", handle, "audio/wav")},
        )
    assert response.status_code == 200, response.text
    music = response.json()["project"]["music"]
    assert music["filename"] == "musik-latar.wav"
    assert music["url"].endswith("/audio/music/track.wav")
    assert (folder / "audio" / "music" / "track.wav").is_file()

    deleted = client.delete(f"/api/projects/{project['id']}/music")
    assert deleted.status_code == 200, deleted.text
    assert deleted.json()["project"]["music"] is None
    assert not (folder / "audio" / "music" / "track.wav").exists()

    wrong = client.post(
        f"/api/projects/{project['id']}/music",
        files={"file": ("teks.txt", b"halo", "text/plain")},
    )
    assert wrong.status_code == 400


def test_watermark_image_upload_enriches_editor(client: TestClient, tmp_path: Path) -> None:
    project = create_project(client, tmp_path / "projects")
    folder = Path(project["folderPath"])
    client.put(f"/api/projects/{project['id']}/editor", json=valid_editor())

    response = client.post(
        f"/api/projects/{project['id']}/watermark-image",
        files={"file": ("logo.png", TINY_PNG, "image/png")},
    )
    assert response.status_code == 200, response.text
    assert (folder / "branding" / "watermark.png").is_file()

    detail = response.json()["project"]
    assert detail["watermarkImage"]["filename"] == "watermark.png"
    assert detail["editor"]["watermark"]["imageSrc"].endswith(
        "/branding/watermark.png"
    )


def test_custom_preset_crud(client: TestClient, tmp_path: Path) -> None:
    create_project(client, tmp_path / "projects")
    created = client.post(
        "/api/presets/custom",
        json={"name": "Toko Ku", "config": valid_editor()},
    )
    assert created.status_code == 201, created.text
    preset = created.json()["preset"]
    assert preset["name"] == "Toko Ku"
    assert preset["config"]["presetId"] == preset["id"]

    listing = client.get("/api/presets/custom").json()["presets"]
    assert [item["id"] for item in listing] == [preset["id"]]

    deleted = client.delete(f"/api/presets/custom/{preset['id']}")
    assert deleted.status_code == 200
    assert client.get("/api/presets/custom").json()["presets"] == []
