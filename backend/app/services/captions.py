from __future__ import annotations

from pathlib import Path
from typing import Any, Callable

from app.core.json_store import read_json, write_json_atomic
from app.services.projects import ProjectError, get_project_dir, save_manifest

MAX_CUE_WORDS = 6
MAX_CUE_DURATION_MS = 3500
MAX_CUE_CHARS = 42
SENTENCE_END = (".", "!", "?", "…", "。")
SPLIT_GAP_MS = 600


class CaptionError(ValueError):
    pass


def build_cues(words: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Kelompokkan kata ber-timestamp menjadi cue baca yang pendek & stabil."""
    cues: list[dict[str, Any]] = []
    current: list[int] = []

    def flush() -> None:
        if not current:
            return
        start = int(words[current[0]]["startMs"])
        end = int(words[current[-1]]["endMs"])
        cues.append(
            {
                "startMs": start,
                "endMs": end,
                "text": " ".join(str(words[i]["text"]) for i in current),
                "wordIndexes": list(current),
            }
        )
        current.clear()

    for index, word in enumerate(words):
        if current:
            first = words[current[0]]
            duration = int(word["endMs"]) - int(first["startMs"])
            chars = sum(len(str(words[i]["text"])) for i in current) + len(str(word["text"]))
            gap = int(word["startMs"]) - int(words[current[-1]]["endMs"])
            prev_text = str(words[current[-1]]["text"])
            if (
                len(current) >= MAX_CUE_WORDS
                or duration > MAX_CUE_DURATION_MS
                or chars > MAX_CUE_CHARS
                or gap > SPLIT_GAP_MS
                or prev_text.endswith(SENTENCE_END)
            ):
                flush()
        current.append(index)
    flush()
    return cues


def _clean_words(raw_words: list[dict[str, Any]]) -> list[dict[str, Any]]:
    cleaned: list[dict[str, Any]] = []
    previous_start = 0
    for raw in raw_words:
        text = str(raw.get("text") or "").strip()
        if not text:
            continue
        start = max(round(float(raw.get("startMs") or 0)), previous_start)
        end = max(round(float(raw.get("endMs") or 0)), start + 1)
        probability = raw.get("probability")
        word: dict[str, Any] = {"text": text, "startMs": start, "endMs": end}
        if probability is not None:
            word["probability"] = round(float(probability), 4)
        cleaned.append(word)
        previous_start = start
    return cleaned


def format_srt_timestamp(ms: int) -> str:
    total_seconds, millis = divmod(int(ms), 1000)
    hours, remainder = divmod(total_seconds, 3600)
    minutes, seconds = divmod(remainder, 60)
    return f"{hours:02d}:{minutes:02d}:{seconds:02d},{millis:03d}"


def build_srt(captions: dict[str, Any]) -> str:
    """SRT dibangun dari cue kanonis yang sama dengan preview/render (M6)."""
    blocks: list[str] = []
    for index, cue in enumerate(captions.get("cues") or [], start=1):
        blocks.append(
            f"{index}\n"
            f"{format_srt_timestamp(int(cue['startMs']))} --> "
            f"{format_srt_timestamp(int(cue['endMs']))}\n"
            f"{cue['text']}\n"
        )
    return "\n".join(blocks)


def transcribe_voiceover(
    audio_path: Path,
    *,
    language_setting: str,
    model_size: str,
    product_name: str = "",
    is_cancelled: Callable[[], bool] | None = None,
    on_stage: Callable[[str, str], None] | None = None,
) -> dict[str, Any]:
    """Transkripsi lokal faster-whisper (int8 CPU) dengan word timestamps."""
    from faster_whisper import WhisperModel

    def stage(name: str, message: str) -> None:
        if on_stage is not None:
            on_stage(name, message)

    def cancelled() -> bool:
        return is_cancelled is not None and is_cancelled()

    stage(
        "Menyiapkan model Whisper",
        f"Memuat model {model_size} di perangkat ini. "
        "Unduhan pertama (±466 MB untuk Small) hanya terjadi sekali.",
    )
    if cancelled():
        raise CaptionError("Batalkan")
    try:
        model = WhisperModel(
            model_size,
            device="cpu",
            compute_type="int8",
            cpu_threads=4,
        )
    except Exception as error:
        raise CaptionError(
            f"Model Whisper {model_size} gagal dimuat. Periksa koneksi internet untuk "
            f"unduhan pertama. Detail: {error}"
        ) from error

    stage("Membuat caption lokal", "Mentranskripsikan voiceover di perangkat ini…")
    language = None if language_setting == "auto" else language_setting or None
    initial_prompt = (
        f"Nama produk: {product_name.strip()}." if product_name.strip() else None
    )
    try:
        segments, info = model.transcribe(
            str(audio_path),
            language=language,
            task="transcribe",
            beam_size=5,
            word_timestamps=True,
            vad_filter=True,
            initial_prompt=initial_prompt,
        )
        raw_words: list[dict[str, Any]] = []
        for segment in segments:
            if cancelled():
                raise CaptionError("Batalkan")
            for word in segment.words or []:
                raw_words.append(
                    {
                        "text": word.word.strip(),
                        "startMs": round(word.start * 1000),
                        "endMs": round(word.end * 1000),
                        "probability": round(word.probability, 4),
                    }
                )
            if raw_words:
                stage(
                    "Membuat caption lokal",
                    f"Mendeteksi ucapan… {len(raw_words)} kata sejauh ini.",
                )
    except CaptionError:
        raise
    except Exception as error:
        raise CaptionError(
            f"Transkripsi gagal. Pastikan file voiceover dapat dibaca. Detail: {error}"
        ) from error

    if cancelled():
        raise CaptionError("Batalkan")

    words = _clean_words(raw_words)
    if not words:
        raise CaptionError(
            "Whisper tidak menemukan ucapan yang jelas di voiceover ini. "
            "Coba buat ulang voiceover atau periksa audionya."
        )

    return {
        "language": str(info.language or language_setting),
        "languageProbability": round(float(info.language_probability or 0), 4),
        "durationMs": round(float(info.duration or 0) * 1000),
        "words": words,
        "cues": build_cues(words),
    }


def save_captions(project_id: str, captions: dict[str, Any]) -> None:
    project_dir = get_project_dir(project_id)
    captions_dir = project_dir / "captions"
    captions_dir.mkdir(parents=True, exist_ok=True)
    write_json_atomic(captions_dir / "captions.json", captions)
    manifest = read_json(project_dir / "project.json")
    manifest["captions"] = captions
    save_manifest(project_id, manifest)


def update_caption_word_texts(project_id: str, texts: list[str]) -> dict[str, Any]:
    """Koreksi teks kata; timing & jumlah kata tidak berubah (tanpa edit timing)."""
    project_dir = get_project_dir(project_id)
    manifest = read_json(project_dir / "project.json")
    captions = manifest.get("captions")
    if not isinstance(captions, dict) or not captions.get("words"):
        raise ProjectError("Caption belum dibuat. Buat caption dulu di tahap VO & Caption.")

    words = captions["words"]
    if len(texts) != len(words):
        raise ProjectError(
            f"Jumlah kata harus tetap {len(words)} agar timing caption cocok. "
            f"Kamu mengirim {len(texts)} kata."
        )

    cleaned_texts: list[str] = []
    for text in texts:
        value = str(text or "").strip()
        if not value:
            raise ProjectError("Teks kata caption tidak boleh kosong.")
        if len(value) > 80:
            raise ProjectError("Satu kata caption maksimal 80 karakter.")
        cleaned_texts.append(value)

    updated_words = [
        {**word, "text": text} for word, text in zip(words, cleaned_texts, strict=True)
    ]
    updated = {
        **captions,
        "words": updated_words,
        "cues": build_cues(updated_words),
    }
    save_captions(project_id, updated)

    from app.services.projects import get_project

    return get_project(project_id)

