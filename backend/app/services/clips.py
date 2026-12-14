from __future__ import annotations

import os
import shutil
import uuid
from datetime import datetime
from pathlib import Path
from typing import Any

from app.core.json_store import read_json
from app.services.ffprobe import MediaValidationError, extract_poster, probe_video
from app.services.projects import ProjectError, get_project, get_project_dir, save_manifest

MIN_CLIP_MS = 1000
MAX_TOTAL_CLIP_MS = 360_000
TRANSITION_TYPES = {"cut", "fade", "slide-left", "slide-up", "wipe-right", "flip"}
CLIP_EFFECTS = {"none", "vivid", "warm", "cool", "mono", "vignette"}
MOTION_PRESETS = {"inherit", "none", "zoom-in", "zoom-out", "pan-left", "pan-right"}
MOTION_STRENGTHS = {"halus", "sedang", "kuat"}

_PROBE_KEYS = (
    "filename",
    "width",
    "height",
    "fps",
    "codec",
    "audioCodec",
    "hasAudio",
    "sizeBytes",
    "rotation",
    "formatName",
    "uploadedAt",
)


def new_clip_id() -> str:
    return f"clip_{uuid.uuid4().hex[:10]}"


def _normalize_transition(raw: Any) -> dict[str, Any]:
    source = raw if isinstance(raw, dict) else {}
    kind = source.get("type")
    if kind not in TRANSITION_TYPES:
        kind = "cut"
    try:
        duration = int(source.get("durationMs") or 0)
    except (TypeError, ValueError):
        duration = 0
    if kind == "cut":
        duration = 0
    return {"type": kind, "durationMs": duration}


def _normalize_clip(item: dict[str, Any]) -> dict[str, Any]:
    source_duration = int(item.get("sourceDurationMs") or item.get("durationMs") or 0)
    duration = int(item.get("durationMs") or source_duration)
    try:
        source_in = int(item.get("sourceInMs") or 0)
    except (TypeError, ValueError):
        source_in = 0
    effect = item.get("effect")
    preset = item.get("motionPreset")
    strength = item.get("motionStrength")
    clip: dict[str, Any] = {
        "id": str(item.get("id") or new_clip_id()),
        "title": str(item.get("title") or ""),
        "storedName": str(item.get("storedName") or ""),
        "posterName": item.get("posterName"),
        "durationMs": duration,
        "sourceDurationMs": source_duration,
        "sourceInMs": max(0, source_in),
        "effect": effect if effect in CLIP_EFFECTS else "none",
        "motionPreset": preset if preset in MOTION_PRESETS else "inherit",
        "motionStrength": strength if strength in MOTION_STRENGTHS else "sedang",
        "transitionToNext": _normalize_transition(item.get("transitionToNext")),
    }
    for key in _PROBE_KEYS:
        clip[key] = item.get(key)
    if not clip["filename"] and clip["storedName"]:
        clip["filename"] = Path(clip["storedName"]).name
    if not clip["title"]:
        clip["title"] = Path(str(clip["filename"] or "Klip")).stem
    return clip


def _clip_from_video(video: dict[str, Any]) -> dict[str, Any]:
    source_duration = int(video.get("durationMs") or 0)
    # ID deterministik agar hasil migrasi stabil antar-baca sebelum tersimpan.
    seed = "|".join(
        str(video.get(key) or "")
        for key in ("filename", "uploadedAt", "sizeBytes", "durationMs")
    )
    import hashlib

    legacy_id = f"clip_{hashlib.sha1(seed.encode()).hexdigest()[:10]}"
    clip = _normalize_clip(
        {
            **{key: video.get(key) for key in _PROBE_KEYS},
            "id": legacy_id,
            "storedName": "source.mp4",
            "posterName": "poster.jpg",
            "durationMs": source_duration,
            "sourceDurationMs": source_duration,
            "sourceInMs": 0,
        }
    )
    return clip


def normalize_clips(manifest: dict[str, Any]) -> list[dict[str, Any]]:
    """Daftar klip manifest; proyek lama (satu video) bermigrasi menjadi satu klip."""
    raw = manifest.get("clips")
    if isinstance(raw, list):
        return [
            _normalize_clip(item)
            for item in raw
            if isinstance(item, dict) and item.get("id")
        ]
    video = manifest.get("video")
    if isinstance(video, dict) and int(video.get("durationMs") or 0) > 0:
        return [_clip_from_video(video)]
    return []


def enrich_clips(project_id: str, clips: list[dict[str, Any]]) -> list[dict[str, Any]]:
    enriched: list[dict[str, Any]] = []
    for clip in clips:
        item = dict(clip)
        stored = str(item.get("storedName") or "")
        item["sourceUrl"] = (
            f"/api/media/{project_id}/input/{stored}" if stored else None
        )
        poster = item.get("posterName")
        item["posterUrl"] = (
            f"/api/media/{project_id}/input/{poster}" if poster else None
        )
        enriched.append(item)
    return enriched


def _manifest_with_clips(project_id: str) -> tuple[Path, dict[str, Any], list[dict[str, Any]]]:
    project_dir = get_project_dir(project_id)
    manifest = read_json(project_dir / "project.json")
    return project_dir, manifest, normalize_clips(manifest)


def _sync_video(manifest: dict[str, Any], clips: list[dict[str, Any]]) -> None:
    """Jaga field `video` lama tetap cocok dengan klip pertama (kompatibilitas)."""
    if not clips:
        manifest["video"] = None
        return
    first = clips[0]
    video = {key: first.get(key) for key in _PROBE_KEYS}
    video["durationMs"] = int(first.get("sourceDurationMs") or first.get("durationMs") or 0)
    manifest["video"] = video


def _check_total(clips: list[dict[str, Any]]) -> None:
    total = sum(int(clip.get("durationMs") or 0) for clip in clips)
    if total > MAX_TOTAL_CLIP_MS:
        raise ProjectError(
            "Total durasi semua klip melewati 6 menit. Hapus atau persingkat klip dulu."
        )


def _validate_transitions(clips: list[dict[str, Any]], clamp: bool = False) -> None:
    for index, clip in enumerate(clips):
        transition = clip["transitionToNext"]
        if index == len(clips) - 1:
            clip["transitionToNext"] = {"type": "cut", "durationMs": 0}
            continue
        if transition["type"] == "cut":
            transition["durationMs"] = 0
            continue
        duration = int(transition["durationMs"])
        limit = min(
            int(clip["durationMs"]) // 2,
            int(clips[index + 1]["durationMs"]) // 2,
        )
        if clamp:
            clamped = min(max(duration, 0), limit)
            if clamped < 300:
                clip["transitionToNext"] = {"type": "cut", "durationMs": 0}
            else:
                transition["durationMs"] = clamped
            continue
        if duration < 300 or duration > 2000:
            raise ProjectError(
                "Durasi transisi harus antara 0,3 dan 2 detik."
            )
        if duration > limit:
            raise ProjectError(
                "Transisi terlalu panjang untuk klip di sekitarnya. "
                "Perpendek transisinya atau panjangkan klipnya."
            )


def save_clips(project_id: str, payload_clips: list[dict[str, Any]]) -> dict[str, Any]:
    _, manifest, existing = _manifest_with_clips(project_id)
    by_id = {clip["id"]: clip for clip in existing}
    payload_ids = [str(item.get("id") or "") for item in payload_clips]
    if len(payload_ids) != len(set(payload_ids)) or set(payload_ids) != set(by_id):
        raise ProjectError(
            "Daftar klip tidak cocok dengan klip proyek. Muat ulang halaman lalu coba lagi."
        )

    merged: list[dict[str, Any]] = []
    for item in payload_clips:
        base = dict(by_id[str(item["id"])])
        duration = int(item.get("durationMs") or 0)
        source_in = int(item.get("sourceInMs") or 0)
        if duration < MIN_CLIP_MS:
            raise ProjectError("Durasi klip paling pendek 1 detik.")
        if source_in < 0 or source_in + duration > int(base["sourceDurationMs"]):
            raise ProjectError(
                "Bagian klip melewati akhir video sumber. Geser atau perpendek klipnya."
            )
        base["title"] = str(item.get("title") or base.get("title") or "")
        base["sourceInMs"] = source_in
        base["durationMs"] = duration
        effect = item.get("effect")
        base["effect"] = effect if effect in CLIP_EFFECTS else "none"
        preset = item.get("motionPreset")
        base["motionPreset"] = preset if preset in MOTION_PRESETS else "inherit"
        strength = item.get("motionStrength")
        base["motionStrength"] = strength if strength in MOTION_STRENGTHS else "sedang"
        base["transitionToNext"] = _normalize_transition(item.get("transitionToNext"))
        merged.append(base)

    _validate_transitions(merged)
    _check_total(merged)
    manifest["clips"] = merged
    _sync_video(manifest, merged)
    save_manifest(project_id, manifest)
    return get_project(project_id)


def add_clip(
    project_id: str,
    temporary: Path,
    original_name: str,
    after_id: str | None = None,
) -> dict[str, Any]:
    project_dir, manifest, clips = _manifest_with_clips(project_id)
    metadata = probe_video(temporary)

    clip_id = new_clip_id()
    clips_dir = project_dir / "input" / "clips"
    clips_dir.mkdir(parents=True, exist_ok=True)
    stored_name = f"clips/{clip_id}.mp4"
    poster_name: str | None = f"clips/{clip_id}.jpg"
    destination = project_dir / "input" / stored_name
    os.replace(temporary, destination)

    now = datetime.now().astimezone().isoformat(timespec="seconds")
    meta = dict(metadata)
    meta["filename"] = original_name
    meta["uploadedAt"] = now
    clip = _normalize_clip(
        {
            **{key: meta.get(key) for key in _PROBE_KEYS},
            "id": clip_id,
            "title": Path(original_name).stem,
            "storedName": stored_name,
            "posterName": poster_name,
            "durationMs": int(meta["durationMs"]),
            "sourceDurationMs": int(meta["durationMs"]),
            "sourceInMs": 0,
        }
    )

    try:
        extract_poster(destination, project_dir / "input" / poster_name, meta)
    except MediaValidationError:
        (project_dir / "input" / poster_name).unlink(missing_ok=True)
        clip["posterName"] = None

    index = len(clips)
    if after_id == "__start__":
        index = 0
    elif after_id:
        for position, existing in enumerate(clips):
            if existing["id"] == after_id:
                index = position + 1
                break
    clips.insert(index, clip)
    _check_total(clips)
    manifest["clips"] = clips
    _sync_video(manifest, clips)
    save_manifest(project_id, manifest)
    return get_project(project_id)


def delete_clip(project_id: str, clip_id: str) -> dict[str, Any]:
    project_dir, manifest, clips = _manifest_with_clips(project_id)
    target = next((clip for clip in clips if clip["id"] == clip_id), None)
    if target is None:
        raise ProjectError("Klip tidak ditemukan.")
    clips = [clip for clip in clips if clip["id"] != clip_id]
    _validate_transitions(clips, clamp=True)

    referenced = {
        name
        for clip in clips
        for name in (clip.get("storedName"), clip.get("posterName"))
        if name
    }
    for name in (target.get("storedName"), target.get("posterName")):
        if name and name not in referenced:
            try:
                (project_dir / "input" / name).unlink(missing_ok=True)
            except OSError:
                continue

    manifest["clips"] = clips
    _sync_video(manifest, clips)
    save_manifest(project_id, manifest)
    return get_project(project_id)


def split_clip(project_id: str, clip_id: str, at_ms: int) -> dict[str, Any]:
    _, manifest, clips = _manifest_with_clips(project_id)
    index = next(
        (i for i, clip in enumerate(clips) if clip["id"] == clip_id), None
    )
    if index is None:
        raise ProjectError("Klip tidak ditemukan.")
    clip = clips[index]
    duration = int(clip["durationMs"])
    if at_ms < MIN_CLIP_MS or at_ms > duration - MIN_CLIP_MS:
        raise ProjectError(
            "Potong harus berada di dalam klip, dengan sisa minimal 1 detik di tiap sisi."
        )

    left = dict(clip)
    left["durationMs"] = at_ms
    left["transitionToNext"] = {"type": "cut", "durationMs": 0}
    right = dict(clip)
    right["id"] = new_clip_id()
    right["sourceInMs"] = int(clip["sourceInMs"]) + at_ms
    right["durationMs"] = duration - at_ms

    clips[index : index + 1] = [left, right]
    _validate_transitions(clips, clamp=True)
    manifest["clips"] = clips
    _sync_video(manifest, clips)
    save_manifest(project_id, manifest)
    return get_project(project_id)
