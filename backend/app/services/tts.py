from __future__ import annotations

import asyncio
import base64
import re
import wave
from pathlib import Path
from typing import Any, Callable

import httpx

from app.core.secrets_store import get_secret
from app.services.ffprobe import MediaValidationError, concat_wavs, normalize_audio

GEMINI_MODELS = {
    "gemini-flash": "gemini-2.5-flash-preview-tts",
    "gemini-pro": "gemini-2.5-pro-preview-tts",
}

# SDK google-genai 3.x memakai API v1 sebagai default, tetapi model TTS hanya
# tersedia di v1beta (di v1, speechConfig ditolak dengan 400 INVALID_ARGUMENT).
# Semua Client Gemini wajib memakai versi ini.
GEMINI_API_VERSION = "v1beta"

GEMINI_VOICES: list[dict[str, Any]] = [
    {"id": "Kore", "name": "Kore", "description": "Tegas & jernih"},
    {"id": "Puck", "name": "Puck", "description": "Ceria & ringan"},
    {"id": "Charon", "name": "Charon", "description": "Tenang & informatif"},
    {"id": "Fenrir", "name": "Fenrir", "description": "Bersemangat"},
    {"id": "Leda", "name": "Leda", "description": "Muda & segar"},
    {"id": "Orus", "name": "Orus", "description": "Mantap & tegas"},
    {"id": "Aoede", "name": "Aoede", "description": "Lembut & breezy"},
    {"id": "Callirrhoe", "name": "Callirrhoe", "description": "Santai & mudah"},
    {"id": "Autonoe", "name": "Autonoe", "description": "Cerah"},
    {"id": "Enceladus", "name": "Enceladus", "description": "Soft & breathy"},
    {"id": "Iapetus", "name": "Iapetus", "description": "Jelas"},
    {"id": "Umbriel", "name": "Umbriel", "description": "Santai"},
    {"id": "Algieba", "name": "Algieba", "description": "Halus"},
    {"id": "Despina", "name": "Despina", "description": "Halus & hangat"},
    {"id": "Erinome", "name": "Erinome", "description": "Jelas & rapi"},
    {"id": "Alnilam", "name": "Alnilam", "description": "Ramah"},
    {"id": "Schedar", "name": "Schedar", "description": "Rata & tenang"},
    {"id": "Gacrux", "name": "Gacrux", "description": "Dewasa"},
    {"id": "Pulcherrima", "name": "Pulcherrima", "description": "Maju & percaya diri"},
    {"id": "Achird", "name": "Achird", "description": "Ramah"},
    {"id": "Zubenelgenubi", "name": "Zubenelgenubi", "description": "Kasual"},
    {"id": "Vindemiatrix", "name": "Vindemiatrix", "description": "Lembut"},
    {"id": "Sadachbia", "name": "Sadachbia", "description": "Hidup & ceria"},
    {"id": "Sadaltager", "name": "Sadaltager", "description": "Berpengetahuan"},
    {"id": "Sulafat", "name": "Sulafat", "description": "Hangat"},
]

CURATED_CLOUD_VOICES: list[dict[str, Any]] = [
    {"id": "id-ID-Wavenet-A", "name": "Wavenet A", "language": "id-ID", "gender": "female", "description": "Perempuan · Wavenet"},
    {"id": "id-ID-Wavenet-B", "name": "Wavenet B", "language": "id-ID", "gender": "male", "description": "Laki-laki · Wavenet"},
    {"id": "id-ID-Standard-A", "name": "Standard A", "language": "id-ID", "gender": "female", "description": "Perempuan · Standard"},
    {"id": "id-ID-Standard-B", "name": "Standard B", "language": "id-ID", "gender": "male", "description": "Laki-laki · Standard"},
    {"id": "en-US-Neural2-A", "name": "Neural2 A", "language": "en-US", "gender": "female", "description": "Perempuan · Neural2"},
    {"id": "en-US-Neural2-C", "name": "Neural2 C", "language": "en-US", "gender": "male", "description": "Laki-laki · Neural2"},
    {"id": "en-US-Neural2-D", "name": "Neural2 D", "language": "en-US", "gender": "male", "description": "Laki-laki · Neural2"},
    {"id": "en-US-Neural2-F", "name": "Neural2 F", "language": "en-US", "gender": "female", "description": "Perempuan · Neural2"},
    {"id": "en-US-Studio-O", "name": "Studio O", "language": "en-US", "gender": "female", "description": "Perempuan · Studio"},
    {"id": "en-US-Studio-Q", "name": "Studio Q", "language": "en-US", "gender": "male", "description": "Laki-laki · Studio"},
]

STYLE_INSTRUCTIONS = {
    "santai": "Say this in a relaxed, warm, friendly tone like a close friend:",
    "energik": "Say this with energetic, enthusiastic promotional delivery:",
    "meyakinkan": "Say this confidently and persuasively:",
    "informatif": "Say this clearly and informatively, like a calm presenter:",
    "tenang": "Say this slowly, softly, and calmly:",
}

# style -> (rate%, pitch Hz) untuk Edge; (speakingRate, pitch) untuk Cloud
STYLE_PROSODY = {
    "santai": {"edge_rate": "+0%", "edge_pitch": "+0Hz", "cloud_rate": 1.0, "cloud_pitch": 0.0},
    "energik": {"edge_rate": "+10%", "edge_pitch": "+4Hz", "cloud_rate": 1.08, "cloud_pitch": 1.5},
    "meyakinkan": {"edge_rate": "-4%", "edge_pitch": "-2Hz", "cloud_rate": 0.97, "cloud_pitch": -1.0},
    "informatif": {"edge_rate": "+2%", "edge_pitch": "+0Hz", "cloud_rate": 1.02, "cloud_pitch": 0.0},
    "tenang": {"edge_rate": "-10%", "edge_pitch": "-3Hz", "cloud_rate": 0.92, "cloud_pitch": -1.5},
}

MAX_CHUNK_CHARS = 1800


class TtsError(ValueError):
    pass


def _language_code(language: str) -> str:
    return "en-US" if language == "en" else "id-ID"


def chunk_text(text: str, limit: int = MAX_CHUNK_CHARS) -> list[str]:
    clean = text.strip()
    if not clean:
        return []
    sentences = re.split(r"(?<=[.!?…\n])\s+", clean)
    chunks: list[str] = []
    current = ""
    for sentence in sentences:
        if len(sentence) > limit:
            if current:
                chunks.append(current.strip())
                current = ""
            for start in range(0, len(sentence), limit):
                chunks.append(sentence[start : start + limit].strip())
            continue
        candidate = f"{current} {sentence}".strip()
        if len(candidate) <= limit:
            current = candidate
        else:
            chunks.append(current.strip())
            current = sentence
    if current.strip():
        chunks.append(current.strip())
    return [chunk for chunk in chunks if chunk]


def _write_pcm_wav(path: Path, pcm: bytes, sample_rate: int) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(path), "wb") as handle:
        handle.setnchannels(1)
        handle.setsampwidth(2)
        handle.setframerate(sample_rate)
        handle.writeframes(pcm)


def _gemini_audio_part_to_file(part: Any, target: Path, fallback_rate: int = 24000) -> None:
    inline = getattr(part, "inline_data", None)
    if inline is None and isinstance(part, dict):
        inline_data = part.get("inline_data") or {}
        data = inline_data.get("data")
        mime = str(inline_data.get("mime_type") or "")
    else:
        data = getattr(inline, "data", None) if inline else None
        mime = str(getattr(inline, "mime_type", "") or "") if inline else ""
    if not data:
        raise TtsError("Respons Gemini tidak berisi audio.")
    raw = base64.b64decode(data) if isinstance(data, str) else bytes(data)
    if mime.lower().startswith("audio/l16"):
        match = re.search(r"rate=(\d+)", mime)
        rate = int(match.group(1)) if match else fallback_rate
        _write_pcm_wav(target, raw, rate)
    else:
        # WAV/MP3 dari provider: tulis apa adanya, ffmpeg akan menormalisasi.
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(raw)


def _synthesize_gemini_chunk(
    text: str,
    voice_name: str,
    language: str,
    style: str,
    model_tier: str,
    target: Path,
) -> None:
    api_key = get_secret("gemini")
    if not api_key:
        raise TtsError("API key Gemini belum diisi. Isi dulu di Pengaturan.")
    model = GEMINI_MODELS.get(model_tier, GEMINI_MODELS["gemini-flash"])
    try:
        from google import genai
        from google.genai import types
    except Exception as error:  # pragma: no cover
        raise TtsError("Library Google GenAI tidak tersedia di lingkungan ini.") from error

    instruction = STYLE_INSTRUCTIONS.get(style, STYLE_INSTRUCTIONS["santai"])
    client = genai.Client(
        api_key=api_key,
        http_options=types.HttpOptions(api_version=GEMINI_API_VERSION, timeout=180_000),
    )
    try:
        response = client.models.generate_content(
            model=model,
            contents=f"{instruction} {text}",
            config=types.GenerateContentConfig(
                response_modalities=["AUDIO"],
                speech_config=types.SpeechConfig(
                    voice_config=types.VoiceConfig(
                        prebuilt_voice_config=types.PrebuiltVoiceConfig(
                            voice_name=voice_name
                        )
                    ),
                    language_code=_language_code(language),
                ),
            ),
        )
    except TtsError:
        raise
    except Exception as error:
        raise TtsError(
            f"Gemini gagal membuat suara (model {model}). Periksa API key, nama model, "
            f"dan kuota akunmu. Detail: {error}"
        ) from error

    candidates = getattr(response, "candidates", None) or []
    if not candidates:
        raise TtsError("Gemini tidak mengembalikan kandidat audio.")
    content = getattr(candidates[0], "content", None)
    parts = getattr(content, "parts", None) or []
    if not parts:
        raise TtsError("Gemini tidak mengembalikan audio. Coba suara atau model lain.")
    _gemini_audio_part_to_file(parts[0], target)


def _synthesize_cloud_chunk(
    text: str,
    voice_name: str,
    language: str,
    style: str,
    target: Path,
) -> None:
    api_key = get_secret("google_cloud")
    if not api_key:
        raise TtsError("API key Google Cloud belum diisi. Isi dulu di Pengaturan.")
    prosody = STYLE_PROSODY.get(style, STYLE_PROSODY["santai"])
    try:
        response = httpx.post(
            "https://texttospeech.googleapis.com/v1/text:synthesize",
            params={"key": api_key},
            json={
                "input": {"text": text},
                "voice": {
                    "languageCode": _language_code(language),
                    "name": voice_name,
                },
                "audioConfig": {
                    "audioEncoding": "LINEAR16",
                    "sampleRateHertz": 48000,
                    "speakingRate": prosody["cloud_rate"],
                    "pitch": prosody["cloud_pitch"],
                },
            },
            timeout=120,
        )
        response.raise_for_status()
        payload = response.json()
    except httpx.HTTPStatusError as error:
        detail = error.response.text[:300] if error.response is not None else ""
        raise TtsError(
            f"Google Cloud TTS gagal (HTTP {error.response.status_code}). "
            f"Periksa API key dan layanan Text-to-Speech. {detail}"
        ) from error
    except httpx.HTTPError as error:
        raise TtsError(f"Tidak dapat menghubungi Google Cloud TTS: {error}") from error

    audio_content = payload.get("audioContent")
    if not audio_content:
        raise TtsError("Google Cloud TTS tidak mengembalikan audio.")
    _write_pcm_wav(target, base64.b64decode(audio_content), 48000)


def _synthesize_edge_chunk(
    text: str,
    voice_name: str,
    style: str,
    target: Path,
) -> None:
    prosody = STYLE_PROSODY.get(style, STYLE_PROSODY["santai"])

    async def _save() -> None:
        import edge_tts

        communicate = edge_tts.Communicate(
            text,
            voice_name,
            rate=prosody["edge_rate"],
            pitch=prosody["edge_pitch"],
        )
        await asyncio.wait_for(communicate.save(str(target)), timeout=180)

    try:
        asyncio.run(_save())
    except Exception as error:
        raise TtsError(
            f"Edge TTS gagal membuat suara {voice_name}. Periksa koneksi internetmu. Detail: {error}"
        ) from error
    if not target.exists() or target.stat().st_size == 0:
        raise TtsError("Edge TTS tidak menghasilkan file audio.")


def synthesize_to_wav(
    *,
    provider: str,
    voice_name: str,
    language: str,
    style: str,
    model_tier: str,
    text: str,
    target_wav: Path,
    work_dir: Path,
    is_cancelled: Callable[[], bool] | None = None,
    on_chunk: Callable[[int, int], None] | None = None,
) -> dict[str, Any]:
    """Sintesis semua chunk provider lalu gabung menjadi satu WAV kanonis."""
    chunks = chunk_text(text)
    if not chunks:
        raise TtsError("Naskah kosong. Isi naskah dulu sebelum membuat voiceover.")
    work_dir.mkdir(parents=True, exist_ok=True)
    normalized_parts: list[Path] = []

    for index, chunk_text_value in enumerate(chunks, start=1):
        if is_cancelled is not None and is_cancelled():
            raise TtsError("Batalkan")
        if on_chunk is not None:
            on_chunk(index, len(chunks))

        raw_path = work_dir / f"chunk-{index:02d}.raw"
        if provider == "gemini":
            _synthesize_gemini_chunk(
                chunk_text_value, voice_name, language, style, model_tier, raw_path
            )
        elif provider == "cloud":
            _synthesize_cloud_chunk(
                chunk_text_value, voice_name, language, style, raw_path
            )
        elif provider == "edge":
            _synthesize_edge_chunk(chunk_text_value, voice_name, style, raw_path)
        else:
            raise TtsError("Penyedia voiceover tidak dikenal.")

        normalized = work_dir / f"chunk-{index:02d}.wav"
        try:
            normalize_audio(raw_path, normalized)
        except MediaValidationError as error:
            raise TtsError(f"Audio dari {provider} tidak dapat dibaca: {error}") from error
        normalized_parts.append(normalized)

        if is_cancelled is not None and is_cancelled():
            raise TtsError("Batalkan")

    return concat_wavs(normalized_parts, target_wav)


def list_gemini_voices(language: str) -> list[dict[str, Any]]:
    return [
        {
            **voice,
            "provider": "gemini",
            "language": _language_code(language),
            "gender": "",
        }
        for voice in GEMINI_VOICES
    ]


def list_cloud_voices(language: str) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    code = _language_code(language)
    curated = [
        {**voice, "provider": "cloud"} for voice in CURATED_CLOUD_VOICES
        if voice["language"] == code
    ]
    api_key = get_secret("google_cloud")
    if not api_key:
        return curated, {"source": "curated", "hasKey": False, "warning": None}

    try:
        response = httpx.get(
            "https://texttospeech.googleapis.com/v1/voices",
            params={"key": api_key, "languageCode": code},
            timeout=30,
        )
        response.raise_for_status()
        payload = response.json()
    except Exception as error:
        return curated, {
            "source": "curated",
            "hasKey": True,
            "warning": f"Daftar suara langsung gagal dimuat, memakai daftar bawaan. Detail: {error}",
        }

    voices: list[dict[str, Any]] = []
    for item in payload.get("voices") or []:
        name = str(item.get("name") or "")
        if not name:
            continue
        gender = str(item.get("ssmlGender") or "").lower()
        gender_label = {"female": "Perempuan", "male": "Laki-laki"}.get(gender, "Netral")
        voices.append(
            {
                "id": name,
                "name": name,
                "provider": "cloud",
                "language": code,
                "gender": gender,
                "description": f"{gender_label} · {code}",
            }
        )
    voices.sort(key=lambda item: item["id"])
    return (voices or curated), {
        "source": "live" if voices else "curated",
        "hasKey": True,
        "warning": None,
    }


_EDGE_VOICE_CACHE: dict[str, Any] = {"at": 0.0, "voices": []}


def list_edge_voices(language: str) -> list[dict[str, Any]]:
    import time

    now = time.time()
    voices = _EDGE_VOICE_CACHE.get("voices") or []
    if not voices or now - float(_EDGE_VOICE_CACHE.get("at") or 0) > 3600:
        async def _fetch() -> list[dict[str, Any]]:
            import edge_tts

            return await edge_tts.list_voices()

        try:
            voices = asyncio.run(asyncio.wait_for(_fetch(), timeout=60))
        except Exception as error:
            raise TtsError(
                f"Daftar suara Edge TTS gagal dimuat. Periksa koneksi internetmu. Detail: {error}"
            ) from error
        _EDGE_VOICE_CACHE["voices"] = voices
        _EDGE_VOICE_CACHE["at"] = now

    prefix = "en-US" if language == "en" else "id-ID"
    mapped: list[dict[str, Any]] = []
    for item in voices:
        short_name = str(item.get("ShortName") or "")
        locale = str(item.get("Locale") or "")
        if not short_name.startswith(prefix):
            continue
        if language == "en" and "Neural" not in short_name:
            continue
        gender_raw = str(item.get("Gender") or "").lower()
        gender_label = {"female": "Perempuan", "male": "Laki-laki"}.get(
            gender_raw, "Netral"
        )
        friendly = str(item.get("FriendlyName") or short_name)
        friendly = re.sub(r"^Microsoft\s+", "", friendly)
        friendly = re.sub(
            r"\s+Online \(Natural\) - .*$", "", friendly, flags=re.IGNORECASE
        ).strip()
        mapped.append(
            {
                "id": short_name,
                "name": friendly or short_name,
                "provider": "edge",
                "language": locale or prefix,
                "gender": gender_raw,
                "description": f"{gender_label} · {locale or prefix}",
            }
        )
    mapped.sort(key=lambda item: item["id"])
    return mapped[:32]


def test_provider_connection(provider: str) -> dict[str, Any]:
    if provider == "gemini":
        api_key = get_secret("gemini")
        if not api_key:
            raise TtsError("API key Gemini belum diisi.")
        try:
            from google import genai
            from google.genai import types

            client = genai.Client(
                api_key=api_key,
                http_options=types.HttpOptions(api_version=GEMINI_API_VERSION),
            )
            models = list(client.models.list())
            model_ids = [str(getattr(model, "name", "")) for model in models]
            ok_model = any(
                expected.split("/")[-1] in model_id
                for model_id in model_ids
                for expected in GEMINI_MODELS.values()
            )
            return {
                "ok": True,
                "message": (
                    "Koneksi Gemini berhasil."
                    if ok_model
                    else "Koneksi berhasil, tetapi model TTS tidak tampak di daftar akun ini. "
                    "Coba model lain di tahap VO."
                ),
                "modelCount": len(models),
            }
        except Exception as error:
            raise TtsError(f"Koneksi Gemini gagal. Periksa API key-mu. Detail: {error}") from error
    if provider == "google_cloud":
        api_key = get_secret("google_cloud")
        if not api_key:
            raise TtsError("API key Google Cloud belum diisi.")
        try:
            response = httpx.get(
                "https://texttospeech.googleapis.com/v1/voices",
                params={"key": api_key},
                timeout=30,
            )
            response.raise_for_status()
            count = len(response.json().get("voices") or [])
            return {"ok": True, "message": f"Koneksi berhasil ({count} suara tersedia).", "modelCount": count}
        except Exception as error:
            raise TtsError(
                f"Koneksi Google Cloud gagal. Periksa API key dan layanan Text-to-Speech. Detail: {error}"
            ) from error
    if provider == "edge":
        voices = list_edge_voices("id")
        return {"ok": True, "message": f"Edge TTS terhubung ({len(voices)} suara Indonesia).", "modelCount": len(voices)}
    if provider == "import":
        return {"ok": True, "message": "Import audio tidak memerlukan API key.", "modelCount": 0}
    raise TtsError("Penyedia tidak dikenal.")
