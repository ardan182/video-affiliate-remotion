from __future__ import annotations

import json
import sys
import time
from pathlib import Path

from faster_whisper import WhisperModel


def main() -> int:
    audio_path = Path(sys.argv[1]) if len(sys.argv) > 1 else Path("../samples/whisper-id.wav")
    model_size = sys.argv[2] if len(sys.argv) > 2 else "tiny"

    if not audio_path.exists():
        print(f"Audio tidak ditemukan: {audio_path}", file=sys.stderr)
        return 1

    started = time.perf_counter()
    print(f"Memuat model {model_size} (int8, CPU)...", file=sys.stderr)
    model = WhisperModel(
        model_size,
        device="cpu",
        compute_type="int8",
        cpu_threads=4,
        download_root=str(Path.home() / ".cache" / "huggingface" / "hub"),
    )
    load_seconds = time.perf_counter() - started

    transcribe_started = time.perf_counter()
    segments, info = model.transcribe(
        str(audio_path),
        language="id",
        task="transcribe",
        beam_size=5,
        word_timestamps=True,
        vad_filter=True,
    )

    words: list[dict[str, object]] = []
    for segment in segments:
        for word in segment.words or []:
            words.append(
                {
                    "text": word.word.strip(),
                    "startMs": round(word.start * 1000),
                    "endMs": round(word.end * 1000),
                    "probability": round(word.probability, 4),
                }
            )

    payload = {
        "language": info.language,
        "languageProbability": round(info.language_probability, 4),
        "durationMs": round(info.duration * 1000),
        "loadSeconds": round(load_seconds, 2),
        "transcribeSeconds": round(time.perf_counter() - transcribe_started, 2),
        "words": words,
    }
    print(json.dumps(payload, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
