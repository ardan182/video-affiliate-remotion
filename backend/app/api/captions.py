from __future__ import annotations

import hashlib
from pathlib import Path
from typing import Any

from fastapi import APIRouter, HTTPException

from app.core.json_store import read_json
from app.core.settings_store import get_all_settings
from app.schemas import CaptionGenerateRequest, CaptionWordsRequest
from app.services import jobs as job_service
from app.services.captions import (
    CaptionError,
    save_captions,
    transcribe_voiceover,
    update_caption_word_texts,
)
from app.services.projects import get_project, get_project_dir

router = APIRouter(tags=["captions"])


def _caption_worker(project_id: str, payload: CaptionGenerateRequest):
    def worker(job_id: str) -> dict[str, Any]:
        project_dir = get_project_dir(project_id)
        manifest = read_json(project_dir / "project.json")
        voice = manifest.get("voice") or {}
        audio_path = project_dir / "audio" / "voiceover.wav"
        if not isinstance(voice, dict) or not audio_path.is_file():
            raise CaptionError(
                "Voiceover belum tersedia. Buat voiceover dulu, lalu buat caption."
            )

        settings = get_all_settings()
        model_size = str(settings.get("whisper_model") or "small")
        language_setting = payload.language or "auto"
        if language_setting not in {"id", "en", "auto"}:
            raise CaptionError("Bahasa caption harus Indonesia, Inggris, atau Otomatis.")
        if language_setting == "auto":
            configured = str(settings.get("caption_language") or "auto")
            if configured in {"id", "en"}:
                language_setting = configured
            elif isinstance(voice, dict) and voice.get("language") in {"id", "en"}:
                language_setting = str(voice["language"])

        product = manifest.get("product") or {}
        product_name = str(product.get("name") or "") if isinstance(product, dict) else ""

        job_service.check_cancelled(job_id)
        result = transcribe_voiceover(
            audio_path,
            language_setting=language_setting,
            model_size=model_size,
            product_name=product_name,
            is_cancelled=lambda: job_service.is_cancel_requested(job_id),
            on_stage=lambda stage, message: job_service.update_progress(
                job_id, stage=stage, message=message
            ),
        )
        job_service.check_cancelled(job_id)

        voice_hash = hashlib.sha256(audio_path.read_bytes()).hexdigest()[:16]
        voice_duration = voice.get("durationMs") if isinstance(voice, dict) else None
        captions = {
            **result,
            "durationMs": int(voice_duration or result.get("durationMs") or 0),
            "model": model_size,
            "generatedAt": job_service.utc_now(),
            "voiceHash": voice_hash,
        }
        save_captions(project_id, captions)
        job_service.update_progress(job_id, message="Caption siap dikoreksi dan dipreview.")
        return {
            "language": captions["language"],
            "wordCount": len(captions["words"]),
            "cueCount": len(captions["cues"]),
            "durationMs": captions["durationMs"],
            "model": model_size,
        }

    return worker


@router.post("/api/projects/{project_id}/captions", status_code=202)
def captions_generate(project_id: str, payload: CaptionGenerateRequest) -> dict[str, object]:
    job = job_service.create_and_start_job(
        project_id=project_id,
        job_type="whisper",
        payload=payload.model_dump(),
        worker=_caption_worker(project_id, payload),
    )
    return {"job": job}


@router.put("/api/projects/{project_id}/captions/words")
def captions_update_words(
    project_id: str, payload: CaptionWordsRequest
) -> dict[str, object]:
    return {"project": update_caption_word_texts(project_id, payload.texts)}
