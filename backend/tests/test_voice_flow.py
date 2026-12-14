from __future__ import annotations

import time
import wave
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from tests.conftest import create_project


@pytest.fixture()
def isolated_secrets(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    from app.core import secrets_store

    monkeypatch.setattr(secrets_store, "SECRETS_PATH", tmp_path / "secrets.json")
    monkeypatch.setattr(secrets_store, "_keyring", lambda: None)
    return secrets_store


def _wait_job(client: TestClient, job_id: str, timeout: float = 180) -> dict:
    deadline = time.time() + timeout
    while time.time() < deadline:
        job = client.get(f"/api/jobs/{job_id}").json()["job"]
        if job["status"] in {"succeeded", "failed", "cancelled"}:
            return job
        time.sleep(0.5)
    raise AssertionError(f"Job {job_id} tidak selesai dalam {timeout} detik.")


def _project_with_script(client: TestClient, tmp_path: Path) -> dict:
    project = create_project(client, tmp_path / "projects")
    response = client.put(
        f"/api/projects/{project['id']}/script",
        json={
            "script": {
                "mode": "paste",
                "text": "Halo, ini tes voiceover untuk produk serum glow.",
                "language": "id",
                "targetDurationSeconds": 30,
            }
        },
    )
    assert response.status_code == 200, response.text
    return response.json()["project"]


def test_secret_set_status_and_delete_never_leaks_key(
    client: TestClient, isolated_secrets
) -> None:
    saved = client.put(
        "/api/settings/secrets/gemini", json={"apiKey": "AIza-rahasia-1234"}
    )
    assert saved.status_code == 200, saved.text
    assert "AIza-rahasia" not in saved.text
    assert saved.json()["provider"]["hasKey"] is True
    assert saved.json()["provider"]["hint"].endswith("1234")

    listing = client.get("/api/settings/secrets")
    assert listing.status_code == 200
    assert "AIza-rahasia-1234" not in listing.text

    assert isolated_secrets.get_secret("gemini") == "AIza-rahasia-1234"

    deleted = client.delete("/api/settings/secrets/gemini")
    assert deleted.json()["provider"]["hasKey"] is False
    assert isolated_secrets.get_secret("gemini") is None


def test_unknown_secret_provider_rejected(client: TestClient, isolated_secrets) -> None:
    response = client.put("/api/settings/secrets/aneh", json={"apiKey": "x"})
    assert response.status_code == 400


def test_chunk_text_splits_long_script() -> None:
    from app.services.tts import chunk_text

    text = " ".join(["Kalimat contoh untuk pengujian."] * 200)
    chunks = chunk_text(text, limit=200)
    assert len(chunks) > 5
    assert all(len(chunk) <= 200 for chunk in chunks)
    assert " ".join(chunks).split() == text.split()


def test_gemini_l16_part_written_as_wav(tmp_path: Path) -> None:
    import base64
    import struct

    from app.services.tts import _gemini_audio_part_to_file

    pcm = struct.pack("<800h", *([0] * 800))
    part = {
        "inline_data": {
            "data": base64.b64encode(pcm).decode(),
            "mime_type": "audio/L16;rate=16000",
        }
    }
    target = tmp_path / "sample.wav"
    _gemini_audio_part_to_file(part, target)
    with wave.open(str(target), "rb") as handle:
        assert handle.getframerate() == 16000
        assert handle.getnframes() == 800


def _install_fake_genai(monkeypatch: pytest.MonkeyPatch, captured: dict) -> None:
    """Pasang modul google.genai palsu agar tidak ada panggilan jaringan."""
    import struct
    import sys
    import types as pytypes
    from types import SimpleNamespace

    class _Kwargs:
        def __init__(self, **kwargs):
            self.__dict__.update(kwargs)
            self.kwargs = kwargs

    pcm = struct.pack("<800h", *([0] * 800))

    class _FakeModels:
        def generate_content(self, **kwargs):
            captured["generate"] = kwargs
            # SDK asli memberikan PCM mentah sebagai bytes (bukan base64).
            part = SimpleNamespace(
                inline_data=SimpleNamespace(
                    data=pcm,
                    mime_type="audio/L16;codec=pcm;rate=24000",
                )
            )
            return SimpleNamespace(
                candidates=[SimpleNamespace(content=SimpleNamespace(parts=[part]))]
            )

        def list(self):
            return [
                SimpleNamespace(name="models/gemini-2.5-flash-preview-tts"),
                SimpleNamespace(name="models/gemini-2.5-flash"),
            ]

    class _FakeClient:
        def __init__(self, **kwargs):
            captured["client_kwargs"] = kwargs
            self.models = _FakeModels()

    genai_mod = pytypes.ModuleType("google.genai")
    genai_mod.Client = _FakeClient
    types_mod = pytypes.ModuleType("google.genai.types")
    for name in (
        "HttpOptions",
        "GenerateContentConfig",
        "SpeechConfig",
        "VoiceConfig",
        "PrebuiltVoiceConfig",
    ):
        setattr(types_mod, name, type(name, (_Kwargs,), {}))
    google_mod = pytypes.ModuleType("google")
    google_mod.genai = genai_mod

    monkeypatch.setitem(sys.modules, "google", google_mod)
    monkeypatch.setitem(sys.modules, "google.genai", genai_mod)
    monkeypatch.setitem(sys.modules, "google.genai.types", types_mod)


def test_gemini_synthesize_uses_v1beta_api(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    from app.services import tts as tts_service

    captured: dict = {}
    _install_fake_genai(monkeypatch, captured)
    monkeypatch.setattr(tts_service, "get_secret", lambda provider: "kunci-uji")

    target = tmp_path / "chunk.wav"
    tts_service._synthesize_gemini_chunk(
        "Halo, ini tes.", "Kore", "id", "santai", "gemini-flash", target
    )

    client_kwargs = captured["client_kwargs"]
    assert client_kwargs["api_key"] == "kunci-uji"
    # Model TTS hanya ada di v1beta; default SDK v1 menolak speechConfig.
    assert client_kwargs["http_options"].api_version == "v1beta"
    assert client_kwargs["http_options"].api_version == tts_service.GEMINI_API_VERSION
    assert captured["generate"]["model"] == "gemini-2.5-flash-preview-tts"
    with wave.open(str(target), "rb") as handle:
        assert handle.getframerate() == 24000
        assert handle.getnframes() == 800


def test_gemini_connection_test_uses_v1beta_api(monkeypatch: pytest.MonkeyPatch) -> None:
    from app.services import tts as tts_service

    captured: dict = {}
    _install_fake_genai(monkeypatch, captured)
    monkeypatch.setattr(tts_service, "get_secret", lambda provider: "kunci-uji")

    result = tts_service.test_provider_connection("gemini")

    assert result["ok"] is True
    assert "tidak tampak" not in result["message"]
    assert captured["client_kwargs"]["http_options"].api_version == "v1beta"


def test_gemini_voice_catalog(client: TestClient) -> None:
    response = client.get("/api/tts/voices", params={"provider": "gemini", "language": "id"})
    assert response.status_code == 200
    voices = response.json()["voices"]
    assert any(voice["id"] == "Kore" for voice in voices)
    assert all(voice["provider"] == "gemini" for voice in voices)


def test_cloud_voices_curated_without_key(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    from app.services import tts as tts_service

    monkeypatch.setattr(tts_service, "get_secret", lambda provider: None)
    response = client.get("/api/tts/voices", params={"provider": "cloud", "language": "id"})
    assert response.status_code == 200
    payload = response.json()
    assert payload["meta"]["hasKey"] is False
    assert payload["voices"]
    assert all(voice["language"] == "id-ID" for voice in payload["voices"])


@pytest.mark.parametrize(
    "provider,language",
    [("edge", "id")],
)
def test_edge_voices_live(client: TestClient, provider: str, language: str) -> None:
    response = client.get(
        "/api/tts/voices", params={"provider": provider, "language": language}
    )
    assert response.status_code == 200, response.text
    voices = response.json()["voices"]
    assert len(voices) > 0
    assert all(voice["id"].startswith("id-ID") for voice in voices)


def test_edge_tts_generates_voiceover_and_saves_manifest(
    client: TestClient, tmp_path: Path
) -> None:
    from app.services import jobs as job_service

    project = _project_with_script(client, tmp_path)
    response = client.post(
        f"/api/projects/{project['id']}/voice",
        json={
            "provider": "edge",
            "voiceName": "id-ID-GadisNeural",
            "language": "id",
            "style": "santai",
            "modelTier": "gemini-flash",
        },
    )
    assert response.status_code == 202, response.text
    job = _wait_job(client, response.json()["job"]["id"])
    assert job["status"] == "succeeded", job

    folder = Path(project["folderPath"])
    audio_path = folder / "audio" / "voiceover.wav"
    assert audio_path.is_file()
    assert audio_path.stat().st_size > 1000

    detail = client.get(f"/api/projects/{project['id']}").json()["project"]
    assert detail["voice"]["provider"] == "edge"
    assert detail["voice"]["voiceName"] == "id-ID-GadisNeural"
    assert detail["voice"]["durationMs"] > 0
    assert detail["voice"]["audioUrl"].endswith("/audio/voiceover.wav")
    assert detail["hasVoice"] is True

    # Job lain harus ditolak selagi satu job berat aktif.
    job_service._run_lock.acquire()
    try:
        conflict = client.post(
            f"/api/projects/{project['id']}/voice",
            json={"provider": "edge", "voiceName": "id-ID-GadisNeural"},
        )
        assert conflict.status_code == 409
    finally:
        job_service._run_lock.release()


def test_import_voiceover_normalizes_audio(client: TestClient, tmp_path: Path) -> None:
    project = _project_with_script(client, tmp_path)
    folder = Path(project["folderPath"])

    source = tmp_path / "narasi.wav"
    with wave.open(str(source), "wb") as handle:
        handle.setnchannels(1)
        handle.setsampwidth(2)
        handle.setframerate(44100)
        handle.writeframes(b"\x00\x00" * 44100)

    with source.open("rb") as handle:
        response = client.post(
            f"/api/projects/{project['id']}/voice/import",
            files={"file": ("narasi.wav", handle, "audio/wav")},
        )
    assert response.status_code == 200, response.text

    detail = response.json()["project"]
    assert detail["voice"]["provider"] == "import"
    assert detail["voice"]["voiceName"] == "narasi.wav"
    assert (folder / "audio" / "voiceover.wav").is_file()

    with wave.open(str(folder / "audio" / "voiceover.wav"), "rb") as handle:
        assert handle.getframerate() == 48000
        assert handle.getnchannels() == 1


def test_import_rejects_non_audio(client: TestClient, tmp_path: Path) -> None:
    project = _project_with_script(client, tmp_path)
    response = client.post(
        f"/api/projects/{project['id']}/voice/import",
        files={"file": ("teks.txt", b"bukan audio", "text/plain")},
    )
    assert response.status_code == 400
