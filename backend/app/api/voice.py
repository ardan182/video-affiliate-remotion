from __future__ import annotations

import hashlib
import os
import shutil
import uuid
from pathlib import Path
from typing import Any

from fastapi import APIRouter, File, HTTPException, UploadFile

from app.core.json_store import read_json
from app.schemas import VoiceGenerateRequest
from app.services import jobs as job_service
from app.services.ffprobe import MediaValidationError, normalize_audio, probe_audio
from app.services.projects import get_project, get_project_dir, save_manifest
from app.services.tts import (
    GEMINI_MODELS,
    TtsError,
    list_cloud_voices,
    list_edge_voices,
    list_gemini_voices,
    synthesize_to_wav,
)

router = APIRouter(tags=["voice", "jobs"])

PROVIDERS = {"gemini", "cloud", "edge", "import"}
STYLES = {"santai", "energik", "meyakinkan", "informatif", "tenang"}
MAX_IMPORT_BYTES = 100 * 1024 * 1024
ALLOWED_IMPORT_EXTENSIONS = {".mp3", ".wav", ".m4a", ".ogg", ".opus", ".flac"}
MAX_VOICE_DURATION_MS = 3 * 60 * 1000


def _validate_request(payload: VoiceGenerateRequest) -> None:
    if payload.provider not in PROVIDERS:
        raise HTTPException(status_code=400, detail="Penyedia voiceover tidak dikenal.")
    if payload.language not in {"id", "en"}:
        raise HTTPException(status_code=400, detail="Bahasa voiceover harus Indonesia atau Inggris.")
    if payload.style not in STYLES:
        raise HTTPException(status_code=400, detail="Gaya penyampaian tidak dikenal.")
    if payload.modelTier not in GEMINI_MODELS:
        raise HTTPException(status_code=400, detail="Model Gemini tidak dikenal.")


def _default_voice(provider: str, language: str) -> str:
    if provider == "gemini":
        return "Kore"
    if provider == "cloud":
        voices, _ = list_cloud_voices(language)
        return voices[0]["id"] if voices else ""
    if provider == "edge":
        voices = list_edge_voices(language)
        return voices[0]["id"] if voices else ""
    return ""


def _script_text(project_dir: Path) -> tuple[str, str]:
    manifest = read_json(project_dir / "project.json")
    script = manifest.get("script") or {}
    return str(script.get("text") or ""), str(script.get("language") or "id")


def _run_tts_worker(
    *,
    project_id: str,
    payload: VoiceGenerateRequest,
    preview: bool,
):
    def worker(job_id: str) -> dict[str, Any]:
        project_dir = get_project_dir(project_id)
        manifest = read_json(project_dir / "project.json")
        script = manifest.get("script") or {}
        script_text = str(script.get("text") or "")
        script_language = str(script.get("language") or "id")

        if preview:
            text = (
                "Halo, ini contoh suaraku untuk video produkmu."
                if payload.language == "id"
                else "Hello, this is a preview of my voice for your product video."
            )
        else:
            text = script_text
            if not text.strip():
                raise TtsError("Naskah masih kosong. Isi naskah dulu di tahap 2.")

        language = payload.language or script_language
        voice_name = payload.voiceName.strip() or _default_voice(payload.provider, language)
        if not voice_name:
            raise TtsError("Suara belum dipilih dan tidak ada suara bawaan yang tersedia.")

        audio_dir = project_dir / "audio"
        work_dir = audio_dir / ".work" / job_id
        try:
            job_service.update_progress(
                job_id,
                stage="Membuat VO" if not preview else "Membuat contoh suara",
                message="Menghubungi penyedia suara…",
            )
            job_service.check_cancelled(job_id)

            if preview:
                key = hashlib.sha256(
                    f"{payload.provider}|{voice_name}|{language}|{payload.style}|{payload.modelTier}".encode()
                ).hexdigest()[:16]
                previews_dir = audio_dir / "previews"
                previews_dir.mkdir(parents=True, exist_ok=True)
                final_path = previews_dir / f"{key}.wav"
                if final_path.exists():
                    return {
                        "previewUrl": f"/api/media/{project_id}/audio/previews/{key}.wav",
                        "cached": True,
                    }
            else:
                final_path = work_dir / "voiceover.wav"

            def on_chunk(current: int, total: int) -> None:
                job_service.update_progress(
                    job_id,
                    stage="Membuat VO" if not preview else "Membuat contoh suara",
                    message=(
                        f"Bagian {current} dari {total}…"
                        if total > 1
                        else "Membuat suara…"
                    ),
                )

            synthesized_path = work_dir / "voiceover.wav"
            meta = synthesize_to_wav(
                provider=payload.provider,
                voice_name=voice_name,
                language=language,
                style=payload.style,
                model_tier=payload.modelTier,
                text=text,
                target_wav=synthesized_path,
                work_dir=work_dir / "chunks",
                is_cancelled=lambda: job_service.is_cancel_requested(job_id),
                on_chunk=on_chunk,
            )
            job_service.check_cancelled(job_id)

            if meta.get("durationMs", 0) > MAX_VOICE_DURATION_MS:
                raise TtsError(
                    "Voiceover lebih dari 3 menit. Persingkat naskah, lalu buat ulang."
                )

            if preview:
                previews_dir = audio_dir / "previews"
                previews_dir.mkdir(parents=True, exist_ok=True)
                key = hashlib.sha256(
                    f"{payload.provider}|{voice_name}|{language}|{payload.style}|{payload.modelTier}".encode()
                ).hexdigest()[:16]
                destination = previews_dir / f"{key}.wav"
                os.replace(synthesized_path, destination)
                job_service.update_progress(job_id, message="Contoh suara siap diputar.")
                return {
                    "previewUrl": f"/api/media/{project_id}/audio/previews/{key}.wav",
                    "cached": False,
                }

            destination = audio_dir / "voiceover.wav"
            os.replace(synthesized_path, destination)

            script_hash = hashlib.sha256(script_text.encode("utf-8")).hexdigest()[:16]
            manifest["voice"] = {
                "provider": payload.provider,
                "voiceName": voice_name,
                "language": language,
                "style": payload.style,
                "modelTier": payload.modelTier,
                "model": GEMINI_MODELS.get(payload.modelTier, "")
                if payload.provider == "gemini"
                else payload.provider,
                "generatedAt": job_service.utc_now(),
                "durationMs": meta.get("durationMs"),
                "sampleRate": meta.get("sampleRate"),
                "channels": meta.get("channels"),
                "audioCodec": meta.get("codec"),
                "scriptHash": script_hash,
                "source": payload.provider,
            }
            # VO baru berarti caption lama (dari VO sebelumnya) tidak lagi cocok.
            manifest["captions"] = None
            save_manifest(project_id, manifest)
            job_service.update_progress(job_id, message="Voiceover siap diputar.")
            return {
                "durationMs": meta.get("durationMs"),
                "provider": payload.provider,
                "voiceName": voice_name,
            }
        finally:
            shutil.rmtree(work_dir, ignore_errors=True)

    return worker


@router.get("/api/tts/voices")
def tts_voices(provider: str = "gemini", language: str = "id") -> dict[str, object]:
    if provider not in PROVIDERS:
        raise HTTPException(status_code=400, detail="Penyedia voiceover tidak dikenal.")
    if language not in {"id", "en"}:
        raise HTTPException(status_code=400, detail="Bahasa tidak dikenal.")
    if provider == "gemini":
        return {"voices": list_gemini_voices(language), "meta": {"source": "catalog", "hasKey": None, "warning": None}}
    if provider == "cloud":
        voices, meta = list_cloud_voices(language)
        return {"voices": voices, "meta": meta}
    if provider == "edge":
        try:
            voices = list_edge_voices(language)
        except TtsError as error:
            raise HTTPException(status_code=502, detail=str(error)) from error
        return {"voices": voices, "meta": {"source": "live", "hasKey": None, "warning": None}}
    return {"voices": [], "meta": {"source": "import", "hasKey": None, "warning": None}}


@router.post("/api/projects/{project_id}/voice", status_code=202)
def voice_generate(project_id: str, payload: VoiceGenerateRequest) -> dict[str, object]:
    _validate_request(payload)
    if payload.provider == "import":
        raise HTTPException(
            status_code=400,
            detail="Mode impor memakai unggahan file audio, bukan pembuatan suara.",
        )
    job = job_service.create_and_start_job(
        project_id=project_id,
        job_type="tts",
        payload=payload.model_dump(),
        worker=_run_tts_worker(project_id=project_id, payload=payload, preview=False),
    )
    return {"job": job}


@router.post("/api/projects/{project_id}/voice/preview", status_code=202)
def voice_preview(project_id: str, payload: VoiceGenerateRequest) -> dict[str, object]:
    _validate_request(payload)
    if payload.provider == "import":
        raise HTTPException(status_code=400, detail="Audio impor tidak memerlukan contoh suara.")
    job = job_service.create_and_start_job(
        project_id=project_id,
        job_type="voice_preview",
        payload=payload.model_dump(),
        worker=_run_tts_worker(project_id=project_id, payload=payload, preview=True),
    )
    return {"job": job}


@router.post("/api/projects/{project_id}/voice/import")
def voice_import(project_id: str, file: UploadFile = File(...)) -> dict[str, object]:
    original_name = Path(file.filename or "voiceover.mp3").name
    extension = Path(original_name).suffix.lower()
    if extension not in ALLOWED_IMPORT_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail="Format audio impor harus MP3, WAV, M4A, OGG, OPUS, atau FLAC.",
        )

    project_dir = get_project_dir(project_id)
    audio_dir = project_dir / "audio"
    audio_dir.mkdir(parents=True, exist_ok=True)
    temporary = audio_dir / f".import-{uuid.uuid4().hex}{extension}"
    total = 0
    try:
        with temporary.open("wb") as output:
            while True:
                chunk = file.file.read(1024 * 1024)
                if not chunk:
                    break
                total += len(chunk)
                if total > MAX_IMPORT_BYTES:
                    raise HTTPException(status_code=400, detail="File audio melebihi batas 100 MB.")
                output.write(chunk)
        if total == 0:
            raise HTTPException(status_code=400, detail="File audio kosong.")

        # Validasi bisa dibaca sebagai audio sebelum menyentuh VO aktif.
        source_meta = probe_audio(temporary)
        if source_meta.get("durationMs", 0) > MAX_VOICE_DURATION_MS:
            raise HTTPException(
                status_code=400,
                detail="Voiceover lebih dari 3 menit. Pilih audio yang lebih pendek.",
            )
        target = audio_dir / "voiceover.wav"
        meta = normalize_audio(temporary, target)

        manifest = read_json(project_dir / "project.json")
        script = manifest.get("script") or {}
        script_text = str(script.get("text") or "")
        manifest["voice"] = {
            "provider": "import",
            "voiceName": original_name,
            "language": str(script.get("language") or "id"),
            "style": "impor",
            "modelTier": "",
            "model": "import",
            "generatedAt": job_service.utc_now(),
            "durationMs": meta.get("durationMs"),
            "sampleRate": meta.get("sampleRate"),
            "channels": meta.get("channels"),
            "audioCodec": meta.get("codec"),
            "scriptHash": hashlib.sha256(script_text.encode("utf-8")).hexdigest()[:16]
            if script_text
            else None,
            "source": "import",
        }
        manifest["captions"] = None
        save_manifest(project_id, manifest)
        return {"project": get_project(project_id)}
    finally:
        temporary.unlink(missing_ok=True)
        file.file.close()


@router.get("/api/projects/{project_id}/jobs")
def project_jobs(project_id: str) -> dict[str, object]:
    return {"jobs": job_service.list_project_jobs(project_id)}


@router.get("/api/jobs/{job_id}")
def job_show(job_id: str) -> dict[str, object]:
    return {"job": job_service.get_job(job_id)}


@router.post("/api/jobs/{job_id}/cancel")
def job_cancel(job_id: str) -> dict[str, object]:
    return {"job": job_service.request_cancel(job_id)}
