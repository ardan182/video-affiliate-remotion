from __future__ import annotations

import time
from pathlib import Path

from fastapi.testclient import TestClient

from tests.conftest import create_project
from tests.test_voice_flow import _wait_job


def _word(text: str, start: int, end: int) -> dict:
    return {"text": text, "startMs": start, "endMs": end, "probability": 0.99}


def test_build_cues_splits_by_sentence_and_gap() -> None:
    from app.services.captions import build_cues

    words = [
        _word("Halo,", 0, 400),
        _word("apa", 450, 700),
        _word("kabar?", 750, 1200),
        _word("Ini", 1300, 1600),
        _word("lanjutannya.", 1650, 2200),
        _word("Jeda", 4000, 4400),
        _word("panjang.", 4450, 4900),
    ]
    cues = build_cues(words)
    assert [cue["text"] for cue in cues] == [
        "Halo, apa kabar?",
        "Ini lanjutannya.",
        "Jeda panjang.",
    ]
    assert cues[0]["wordIndexes"] == [0, 1, 2]
    assert cues[0]["startMs"] == 0
    assert cues[0]["endMs"] == 1200


def test_build_cues_limits_words() -> None:
    from app.services.captions import build_cues

    words = [_word(f"k{i}", i * 300, i * 300 + 200) for i in range(14)]
    cues = build_cues(words)
    assert all(len(cue["wordIndexes"]) <= 6 for cue in cues)
    assert sum(len(cue["wordIndexes"]) for cue in cues) == 14


def test_build_srt_format() -> None:
    from app.services.captions import build_srt

    captions = {
        "cues": [
            {"startMs": 0, "endMs": 1500, "text": "Halo dunia", "wordIndexes": [0, 1]},
            {
                "startMs": 61001,
                "endMs": 64000,
                "text": "Baris kedua",
                "wordIndexes": [2, 3],
            },
        ]
    }
    srt = build_srt(captions)
    assert "1\n00:00:00,000 --> 00:00:01,500\nHalo dunia" in srt
    assert "2\n00:01:01,001 --> 00:01:04,000\nBaris kedua" in srt


def test_whisper_caption_flow_and_correction(
    client: TestClient, tmp_path: Path
) -> None:
    settings = client.put("/api/settings", json={"whisperModel": "tiny"})
    assert settings.status_code == 200, settings.text

    project = create_project(client, tmp_path / "projects")
    folder = Path(project["folderPath"])
    script_response = client.put(
        f"/api/projects/{project['id']}/script",
        json={
            "script": {
                "mode": "paste",
                "text": "Halo, ini tes caption untuk serum glow.",
                "language": "id",
            },
            "product": {"name": "Serum Glow"},
        },
    )
    assert script_response.status_code == 200, script_response.text

    voice_response = client.post(
        f"/api/projects/{project['id']}/voice",
        json={
            "provider": "edge",
            "voiceName": "id-ID-GadisNeural",
            "language": "id",
            "style": "santai",
        },
    )
    assert voice_response.status_code == 202, voice_response.text
    voice_job = _wait_job(client, voice_response.json()["job"]["id"])
    assert voice_job["status"] == "succeeded", voice_job

    caption_response = client.post(
        f"/api/projects/{project['id']}/captions", json={"language": "id"}
    )
    assert caption_response.status_code == 202, caption_response.text
    caption_job = _wait_job(client, caption_response.json()["job"]["id"], timeout=300)
    assert caption_job["status"] == "succeeded", caption_job

    detail = client.get(f"/api/projects/{project['id']}").json()["project"]
    captions = detail["captions"]
    assert detail["hasCaptions"] is True
    assert captions["language"] == "id"
    assert captions["model"] == "tiny"
    assert len(captions["words"]) >= 3
    assert len(captions["cues"]) >= 1
    # Kata berurutan dan cue menunjuk indeks kata yang valid.
    covered = [i for cue in captions["cues"] for i in cue["wordIndexes"]]
    assert covered == list(range(len(captions["words"])))
    assert (folder / "captions" / "captions.json").is_file()

    # Koreksi teks: jumlah kata sama, teks pertama diganti.
    original_words = [word["text"] for word in captions["words"]]
    start_ms = captions["words"][0]["startMs"]
    corrected = list(original_words)
    corrected[0] = "Haloo,"
    update = client.put(
        f"/api/projects/{project['id']}/captions/words", json={"texts": corrected}
    )
    assert update.status_code == 200, update.text
    updated_words = update.json()["project"]["captions"]["words"]
    assert updated_words[0]["text"] == "Haloo,"
    assert updated_words[0]["startMs"] == start_ms

    # Jumlah kata berbeda harus ditolak agar timing tetap cocok.
    wrong_count = client.put(
        f"/api/projects/{project['id']}/captions/words",
        json={"texts": corrected[:-1]},
    )
    assert wrong_count.status_code == 400
