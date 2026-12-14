from __future__ import annotations

import json
import os
import shutil
import subprocess
from pathlib import Path
from typing import Any

from app.core.config import MAX_VIDEO_DURATION_MS

CREATE_NO_WINDOW = 0x08000000
ALLOWED_VIDEO_CODECS = {"h264", "vp9", "av1"}


class MediaValidationError(ValueError):
    pass


def _executable(name: str) -> str:
    resolved = shutil.which(name)
    if not resolved:
        raise MediaValidationError(f"{name} tidak ditemukan. Pastikan FFmpeg terpasang.")
    return resolved


def _fraction_to_float(value: str | None) -> float:
    if not value or value == "0/0":
        return 0.0
    if "/" in value:
        numerator, denominator = value.split("/", 1)
        try:
            denominator_value = float(denominator)
            return round(float(numerator) / denominator_value, 3) if denominator_value else 0.0
        except ValueError:
            return 0.0
    try:
        return round(float(value), 3)
    except ValueError:
        return 0.0


def _rotation_of(stream: dict[str, Any]) -> int:
    tags = stream.get("tags") or {}
    raw = tags.get("rotate")
    if raw is not None:
        try:
            return int(float(raw))
        except (TypeError, ValueError):
            pass
    for side_data in stream.get("side_data_list") or []:
        if "rotation" in side_data:
            try:
                return int(float(side_data["rotation"]))
            except (TypeError, ValueError):
                pass
    return 0


def probe_video(path: Path) -> dict[str, Any]:
    completed = subprocess.run(
        [
            _executable("ffprobe"),
            "-v",
            "error",
            "-print_format",
            "json",
            "-show_format",
            "-show_streams",
            str(path),
        ],
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        timeout=60,
        creationflags=CREATE_NO_WINDOW,
    )
    if completed.returncode != 0:
        raise MediaValidationError("File tidak dapat dibaca sebagai video yang valid.")

    try:
        payload = json.loads(completed.stdout)
    except json.JSONDecodeError as error:
        raise MediaValidationError("Metadata video tidak dapat dibaca.") from error

    streams = payload.get("streams") or []
    video_stream = next(
        (stream for stream in streams if stream.get("codec_type") == "video"),
        None,
    )
    if video_stream is None:
        raise MediaValidationError("File tidak memiliki track video.")

    audio_stream = next(
        (stream for stream in streams if stream.get("codec_type") == "audio"),
        None,
    )
    format_info = payload.get("format") or {}
    format_name = str(format_info.get("format_name") or "")
    if "mp4" not in format_name and "mov" not in format_name:
        raise MediaValidationError("Format harus MP4.")

    codec = str(video_stream.get("codec_name") or "").lower()
    if codec not in ALLOWED_VIDEO_CODECS:
        raise MediaValidationError(
            f"Codec video {codec or 'tidak dikenal'} belum didukung. Gunakan MP4 H.264."
        )

    duration_raw = format_info.get("duration") or video_stream.get("duration")
    try:
        duration_ms = round(float(duration_raw) * 1000)
    except (TypeError, ValueError):
        raise MediaValidationError("Durasi video tidak dapat dibaca.")

    if duration_ms <= 0:
        raise MediaValidationError("Durasi video tidak valid.")
    if duration_ms > MAX_VIDEO_DURATION_MS:
        raise MediaValidationError(
            "Video lebih dari 3 menit. Pilih video yang lebih pendek."
        )

    width = int(video_stream.get("width") or 0)
    height = int(video_stream.get("height") or 0)
    rotation = _rotation_of(video_stream)
    if abs(rotation) % 180 == 90:
        width, height = height, width

    fps = _fraction_to_float(
        video_stream.get("avg_frame_rate") or video_stream.get("r_frame_rate")
    )

    return {
        "filename": path.name,
        "durationMs": duration_ms,
        "width": width,
        "height": height,
        "fps": fps,
        "codec": codec,
        "audioCodec": str(audio_stream.get("codec_name") or "") if audio_stream else "",
        "hasAudio": audio_stream is not None,
        "sizeBytes": path.stat().st_size,
        "rotation": rotation,
        "formatName": format_name,
    }


def extract_poster(
    source: Path,
    target: Path,
    video_metadata: dict[str, Any],
) -> None:
    target.parent.mkdir(parents=True, exist_ok=True)
    temporary = target.with_suffix(".tmp.jpg")
    duration_ms = int(video_metadata.get("durationMs") or 0)
    seek_seconds = min(1.0, max(0.05, duration_ms / 1000 * 0.1))
    width = int(video_metadata.get("width") or 720)
    poster_width = min(720, max(240, width))
    scale_height = -2

    command = [
        _executable("ffmpeg"),
        "-y",
        "-hide_banner",
        "-loglevel",
        "error",
        "-ss",
        f"{seek_seconds:.3f}",
        "-i",
        str(source),
        "-frames:v",
        "1",
        "-vf",
        f"scale={poster_width}:{scale_height}",
        "-q:v",
        "3",
        str(temporary),
    ]
    completed = subprocess.run(
        command,
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        timeout=120,
        creationflags=CREATE_NO_WINDOW,
    )
    if completed.returncode != 0 or not temporary.exists():
        fallback = [
            _executable("ffmpeg"),
            "-y",
            "-hide_banner",
            "-loglevel",
            "error",
            "-i",
            str(source),
            "-frames:v",
            "1",
            "-vf",
            f"scale={poster_width}:{scale_height}",
            "-q:v",
            "3",
            str(temporary),
        ]
        fallback_result = subprocess.run(
            fallback,
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=120,
            creationflags=CREATE_NO_WINDOW,
        )
        if fallback_result.returncode != 0 or not temporary.exists():
            raise MediaValidationError("Gagal membuat thumbnail video.")

    os.replace(temporary, target)


def probe_audio(path: Path) -> dict[str, Any]:
    completed = subprocess.run(
        [
            _executable("ffprobe"),
            "-v",
            "error",
            "-print_format",
            "json",
            "-show_format",
            "-show_streams",
            str(path),
        ],
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        timeout=60,
        creationflags=CREATE_NO_WINDOW,
    )
    if completed.returncode != 0:
        raise MediaValidationError("File audio tidak dapat dibaca.")
    try:
        payload = json.loads(completed.stdout)
    except json.JSONDecodeError as error:
        raise MediaValidationError("Metadata audio tidak dapat dibaca.") from error

    streams = payload.get("streams") or []
    audio_stream = next(
        (stream for stream in streams if stream.get("codec_type") == "audio"),
        None,
    )
    if audio_stream is None:
        raise MediaValidationError("File tidak memiliki track audio.")
    format_info = payload.get("format") or {}
    duration_raw = format_info.get("duration") or audio_stream.get("duration")
    try:
        duration_ms = round(float(duration_raw) * 1000)
    except (TypeError, ValueError):
        raise MediaValidationError("Durasi audio tidak dapat dibaca.")
    if duration_ms <= 0:
        raise MediaValidationError("Durasi audio tidak valid.")
    return {
        "durationMs": duration_ms,
        "codec": str(audio_stream.get("codec_name") or "").lower(),
        "sampleRate": int(audio_stream.get("sample_rate") or 0),
        "channels": int(audio_stream.get("channels") or 0),
        "sizeBytes": path.stat().st_size,
    }


def normalize_audio(source: Path, target: Path) -> dict[str, Any]:
    """Normalisasi semua provider/import ke WAV mono 48 kHz (kanonis proyek)."""
    target.parent.mkdir(parents=True, exist_ok=True)
    temporary = target.with_suffix(".tmp.wav")
    command = [
        _executable("ffmpeg"),
        "-y",
        "-hide_banner",
        "-loglevel",
        "error",
        "-i",
        str(source),
        "-vn",
        "-ac",
        "1",
        "-ar",
        "48000",
        "-c:a",
        "pcm_s16le",
        str(temporary),
    ]
    completed = subprocess.run(
        command,
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        timeout=300,
        creationflags=CREATE_NO_WINDOW,
    )
    if completed.returncode != 0 or not temporary.exists():
        temporary.unlink(missing_ok=True)
        raise MediaValidationError("Audio gagal disiapkan. File sumber mungkin rusak.")
    os.replace(temporary, target)
    return probe_audio(target)


def concat_wavs(parts: list[Path], target: Path) -> dict[str, Any]:
    """Gabung WAV hasil normalisasi beberapa chunk menjadi satu file kanonis."""
    if len(parts) == 1:
        os.replace(parts[0], target)
        return probe_audio(target)
    target.parent.mkdir(parents=True, exist_ok=True)
    list_path = target.with_suffix(".concat.txt")
    temporary = target.with_suffix(".tmp.wav")
    try:
        lines = "".join(f"file '{part.as_posix()}'\n" for part in parts)
        list_path.write_text(lines, encoding="utf-8")
        completed = subprocess.run(
            [
                _executable("ffmpeg"),
                "-y",
                "-hide_banner",
                "-loglevel",
                "error",
                "-f",
                "concat",
                "-safe",
                "0",
                "-i",
                str(list_path),
                "-c:a",
                "pcm_s16le",
                "-ar",
                "48000",
                "-ac",
                "1",
                str(temporary),
            ],
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=300,
            creationflags=CREATE_NO_WINDOW,
        )
        if completed.returncode != 0 or not temporary.exists():
            raise MediaValidationError("Audio hasil gabungan gagal dibuat.")
        os.replace(temporary, target)
        return probe_audio(target)
    finally:
        list_path.unlink(missing_ok=True)
        temporary.unlink(missing_ok=True)
