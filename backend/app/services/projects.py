from __future__ import annotations

import os
import shutil
import time
import uuid
from pathlib import Path
from typing import Any

from app.core.database import connect, utc_now
from app.core.json_store import read_json, write_json_atomic
from app.core.security import (
    ensure_project_dir,
    slugify,
    unique_folder_name,
)
from app.core.settings_store import get_projects_root
from app.services.jobs import require_no_active_job

PROJECT_SUBDIRS = (
    "input",
    "input/archive",
    "script",
    "audio",
    "audio/music",
    "captions",
    "branding",
    "renders",
    "logs",
)


class ProjectError(ValueError):
    pass


DELETE_RETRY_ATTEMPTS = 5
DELETE_RETRY_DELAY_SECONDS = 0.4


def _rmtree_with_retry(project_dir: Path) -> None:
    """Hapus folder dengan retry singkat.

    Di Windows file bisa sesaat terkunci (pemutar media browser, antivirus,
    proses render yang baru selesai) sehingga percobaan pertama gagal dengan
    PermissionError padahal beberapa saat kemudian berhasil.
    """
    last_error: OSError | None = None
    for attempt in range(DELETE_RETRY_ATTEMPTS):
        try:
            shutil.rmtree(project_dir)
            return
        except PermissionError as error:
            last_error = error
        except OSError as error:
            # File yang sudah terhapus sebagian pada percobaan sebelumnya
            # tetap layak dicoba lagi; error lain dilempar apa adanya.
            if not project_dir.exists():
                return
            last_error = error
        if attempt < DELETE_RETRY_ATTEMPTS - 1:
            time.sleep(DELETE_RETRY_DELAY_SECONDS * (attempt + 1))
    if project_dir.exists():
        raise ProjectError(
            "Folder proyek masih terkunci oleh proses lain (misalnya pemutar "
            "video di browser). Tutup tab yang memutar media proyek ini, lalu "
            "coba hapus lagi."
        ) from last_error


def _manifest_path(project_dir: Path) -> Path:
    return project_dir / "project.json"


def _default_manifest(project_id: str, name: str) -> dict[str, Any]:
    now = utc_now()
    return {
        "schemaVersion": 1,
        "id": project_id,
        "name": name,
        "createdAt": now,
        "updatedAt": now,
        "product": {
            "name": "",
            "description": "",
            "benefits": "",
            "audience": "",
            "price": "",
        },
        "video": None,
        "clips": [],
        "script": {
            "mode": "paste",
            "text": "",
            "variants": [],
            "selectedVariantId": None,
            "variantCount": 3,
            "targetDurationSeconds": 30,
            "language": "id",
            "updatedAt": None,
        },
        "voice": None,
        "captions": None,
        "editor": None,
        "music": None,
        "watermarkImage": None,
        "renders": [],
    }


def _normalize_product(raw: Any) -> dict[str, Any]:
    source = raw if isinstance(raw, dict) else {}
    return {
        "name": str(source.get("name") or ""),
        "description": str(source.get("description") or ""),
        "benefits": str(source.get("benefits") or ""),
        "audience": str(source.get("audience") or ""),
        "price": str(source.get("price") or ""),
    }


def _estimate_speech_seconds(text: str, language: str) -> int:
    words = len([word for word in text.split() if word])
    words_per_second = 2.6 if language == "en" else 2.4
    return round(words / words_per_second) if words else 0


def _normalize_script(raw: Any) -> dict[str, Any]:
    """Beri nilai default untuk manifest lama + statistik turunan untuk UI."""
    source = raw if isinstance(raw, dict) else {}
    variants = source.get("variants") if isinstance(source.get("variants"), list) else []
    language = source.get("language") if source.get("language") in {"id", "en"} else "id"
    text = str(source.get("text") or "")
    normalized_variants: list[dict[str, Any]] = []
    for item in variants:
        if not isinstance(item, dict):
            continue
        normalized_variants.append(
            {
                "id": str(item.get("id") or ""),
                "text": str(item.get("text") or ""),
                "source": str(item.get("source") or "manual"),
            }
        )
    return {
        "mode": "generate" if source.get("mode") == "generate" else "paste",
        "text": text,
        "variants": normalized_variants,
        "selectedVariantId": source.get("selectedVariantId"),
        "variantCount": int(source.get("variantCount") or 3),
        "targetDurationSeconds": int(source.get("targetDurationSeconds") or 30),
        "language": language,
        "updatedAt": source.get("updatedAt"),
        "wordCount": len([word for word in text.split() if word]),
        "estimatedDurationSeconds": _estimate_speech_seconds(text, language),
    }


def _media_urls(project_id: str, video: dict[str, Any] | None) -> dict[str, Any] | None:
    if not video:
        return None
    enriched = dict(video)
    enriched["sourceUrl"] = f"/api/media/{project_id}/input/source.mp4"
    enriched["posterUrl"] = f"/api/media/{project_id}/input/poster.jpg"
    return enriched


def _payload(
    row: Any,
    manifest: dict[str, Any] | None,
    missing: bool,
) -> dict[str, Any]:
    if manifest is None:
        manifest = _default_manifest(str(row["id"]), str(row["name"]))
        manifest["video"] = None
        manifest["createdAt"] = row["created_at"]
        manifest["updatedAt"] = row["updated_at"]

    project_id = str(row["id"])
    payload = dict(manifest)
    payload["id"] = project_id
    payload["slug"] = str(row["slug"])
    payload["name"] = str(row["name"])
    payload["folderPath"] = str(row["path"])
    payload["createdAt"] = manifest.get("createdAt") or row["created_at"]
    payload["updatedAt"] = row["updated_at"]
    payload["missing"] = missing
    from app.services.clips import enrich_clips, normalize_clips

    clips = enrich_clips(project_id, normalize_clips(manifest))
    payload["clips"] = clips
    if clips:
        first = clips[0]
        payload["video"] = {
            "filename": first.get("filename"),
            "durationMs": first.get("sourceDurationMs"),
            "width": first.get("width"),
            "height": first.get("height"),
            "fps": first.get("fps"),
            "codec": first.get("codec"),
            "audioCodec": first.get("audioCodec"),
            "hasAudio": first.get("hasAudio"),
            "sizeBytes": first.get("sizeBytes"),
            "rotation": first.get("rotation"),
            "formatName": first.get("formatName"),
            "uploadedAt": first.get("uploadedAt"),
            "sourceUrl": first.get("sourceUrl"),
            "posterUrl": first.get("posterUrl"),
        }
    else:
        payload["video"] = _media_urls(project_id, manifest.get("video"))
    payload["product"] = _normalize_product(manifest.get("product"))
    payload["script"] = _normalize_script(manifest.get("script"))

    script = payload["script"]

    raw_music = manifest.get("music") or None
    if isinstance(raw_music, dict):
        music = dict(raw_music)
        music["url"] = (
            f"/api/media/{project_id}/audio/music/{music.get('storedName') or ''}"
        )
        payload["music"] = music
    else:
        payload["music"] = None

    raw_editor = manifest.get("editor")
    if isinstance(raw_editor, dict):
        editor_payload = dict(raw_editor)
        watermark_image = manifest.get("watermarkImage") or {}
        if isinstance(watermark_image, dict) and watermark_image.get("filename"):
            watermark = dict(editor_payload.get("watermark") or {})
            watermark["imageSrc"] = (
                f"/api/media/{project_id}/branding/{watermark_image['filename']}"
            )
            editor_payload["watermark"] = watermark
        payload["editor"] = editor_payload
        payload["watermarkImage"] = manifest.get("watermarkImage")
    else:
        payload["editor"] = None
        payload["watermarkImage"] = manifest.get("watermarkImage")

    raw_voice = manifest.get("voice") or None
    if isinstance(raw_voice, dict):
        voice = dict(raw_voice)
        voice["audioUrl"] = f"/api/media/{project_id}/audio/voiceover.wav"
    else:
        voice = None
    payload["voice"] = voice
    captions = manifest.get("captions") or None
    raw_renders = manifest.get("renders")
    enriched_renders: list[dict[str, Any]] = []
    if isinstance(raw_renders, list):
        for item in raw_renders:
            if not isinstance(item, dict):
                continue
            entry = dict(item)
            filename = str(entry.get("filename") or "")
            if filename:
                entry["mp4Url"] = f"/api/media/{project_id}/renders/{filename}"
                entry["srtUrl"] = (
                    f"/api/media/{project_id}/renders/{Path(filename).with_suffix('.srt').name}"
                )
            enriched_renders.append(entry)
    payload["renders"] = enriched_renders

    payload["hasScript"] = bool(str(script.get("text") or "").strip())
    payload["hasVoice"] = bool(voice)
    payload["hasCaptions"] = bool(captions)
    return payload


def _row(project_id: str) -> Any:
    with connect() as connection:
        row = connection.execute(
            "SELECT * FROM projects WHERE id = ?", (project_id,)
        ).fetchone()
    if row is None:
        raise ProjectError("Proyek tidak ditemukan.")
    return row


def get_project(project_id: str) -> dict[str, Any]:
    row = _row(project_id)
    project_dir = Path(str(row["path"]))
    manifest: dict[str, Any] | None = None
    missing = False
    if project_dir.is_dir() and _manifest_path(project_dir).exists():
        try:
            manifest = read_json(_manifest_path(project_dir))
        except (OSError, ValueError):
            manifest = None
    if manifest is None:
        missing = True
    return _payload(row, manifest, missing)


def list_projects() -> list[dict[str, Any]]:
    with connect() as connection:
        rows = connection.execute(
            "SELECT * FROM projects ORDER BY updated_at DESC"
        ).fetchall()

    projects: list[dict[str, Any]] = []
    for row in rows:
        project_dir = Path(str(row["path"]))
        manifest: dict[str, Any] | None = None
        missing = False
        if project_dir.is_dir() and _manifest_path(project_dir).exists():
            try:
                manifest = read_json(_manifest_path(project_dir))
            except (OSError, ValueError):
                manifest = None
        else:
            missing = True
        projects.append(_payload(row, manifest, missing))
    return projects


def create_project(
    name: str,
    root_path: str | None = None,
) -> dict[str, Any]:
    clean_name = name.strip()
    if not clean_name:
        raise ProjectError("Nama proyek wajib diisi.")
    if len(clean_name) > 80:
        raise ProjectError("Nama proyek maksimal 80 karakter.")

    root = (
        Path(root_path).expanduser().resolve()
        if root_path
        else get_projects_root()
    )
    if not root.is_absolute():
        raise ProjectError("Folder proyek harus berupa path absolut.")
    root.mkdir(parents=True, exist_ok=True)
    if not root.is_dir():
        raise ProjectError("Folder proyek tidak valid.")

    base_slug = slugify(clean_name)
    folder_name = unique_folder_name(root, base_slug)
    project_dir = root / folder_name

    project_id = f"prj_{uuid.uuid4().hex[:10]}"
    now = utc_now()

    try:
        project_dir.mkdir(parents=False, exist_ok=False)
        for subdir in PROJECT_SUBDIRS:
            (project_dir / subdir).mkdir(parents=True, exist_ok=True)
        manifest = _default_manifest(project_id, clean_name)
        write_json_atomic(_manifest_path(project_dir), manifest)
        with connect() as connection:
            connection.execute(
                """
                INSERT INTO projects
                    (id, slug, name, path, created_at, updated_at, last_opened_at, missing)
                VALUES (?, ?, ?, ?, ?, ?, ?, 0)
                """,
                (
                    project_id,
                    folder_name,
                    clean_name,
                    str(project_dir),
                    now,
                    now,
                    now,
                ),
            )
    except Exception:
        if project_dir.exists():
            shutil.rmtree(project_dir, ignore_errors=True)
        raise

    return get_project(project_id)


def update_project(
    project_id: str,
    name: str | None = None,
) -> dict[str, Any]:
    row = _row(project_id)
    project_dir = Path(str(row["path"]))
    if not project_dir.is_dir() or not _manifest_path(project_dir).exists():
        raise ProjectError("Folder proyek tidak ditemukan atau rusak.")

    manifest = read_json(_manifest_path(project_dir))
    changed = False

    if name is not None:
        clean_name = name.strip()
        if not clean_name:
            raise ProjectError("Nama proyek wajib diisi.")
        if len(clean_name) > 80:
            raise ProjectError("Nama proyek maksimal 80 karakter.")
        if clean_name != manifest.get("name"):
            manifest["name"] = clean_name
            changed = True

    if changed:
        now = utc_now()
        manifest["updatedAt"] = now
        write_json_atomic(_manifest_path(project_dir), manifest)
        with connect() as connection:
            connection.execute(
                "UPDATE projects SET name = ?, updated_at = ? WHERE id = ?",
                (str(manifest["name"]), now, project_id),
            )

    return get_project(project_id)


PRODUCT_LIMITS = {
    "name": 120,
    "description": 1000,
    "benefits": 500,
    "audience": 300,
    "price": 120,
}
MAX_SCRIPT_CHARS = 10_000
MAX_VARIANT_COUNT = 10
MIN_TARGET_SECONDS = 5
MAX_TARGET_SECONDS = 180


def _clean_fields(raw: dict[str, Any], limits: dict[str, int], label: str) -> dict[str, str]:
    cleaned: dict[str, str] = {}
    for key, limit in limits.items():
        value = str(raw.get(key) or "").strip()
        if len(value) > limit:
            raise ProjectError(f"{label} maksimal {limit} karakter.")
        cleaned[key] = value
    return cleaned


def update_script_workspace(
    project_id: str,
    product: dict[str, Any] | None = None,
    script: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Simpan data produk + naskah (autosave UI) ke manifest dan folder script/."""
    if product is None and script is None:
        raise ProjectError("Tidak ada data naskah yang dikirim.")

    row = _row(project_id)
    project_dir = Path(str(row["path"]))
    if not project_dir.is_dir() or not _manifest_path(project_dir).exists():
        raise ProjectError("Folder proyek tidak ditemukan atau rusak.")

    manifest = read_json(_manifest_path(project_dir))
    previous_script = _normalize_script(manifest.get("script"))
    voice_invalidated = False

    if product is not None:
        manifest["product"] = _clean_fields(product, PRODUCT_LIMITS, "Data produk")

    if script is not None:
        mode = script.get("mode") or "paste"
        if mode not in {"paste", "generate"}:
            raise ProjectError("Mode naskah tidak dikenal.")
        language = script.get("language") or "id"
        if language not in {"id", "en"}:
            raise ProjectError("Bahasa naskah harus Indonesia atau Inggris.")

        text = str(script.get("text") or "")
        if len(text) > MAX_SCRIPT_CHARS:
            raise ProjectError(f"Naskah maksimal {MAX_SCRIPT_CHARS} karakter.")

        target = script.get("targetDurationSeconds")
        try:
            target_seconds = int(target) if target is not None else 30
        except (TypeError, ValueError) as error:
            raise ProjectError("Target durasi tidak valid.") from error
        if not (MIN_TARGET_SECONDS <= target_seconds <= MAX_TARGET_SECONDS):
            raise ProjectError(
                "Target durasi harus antara 5 detik dan 3 menit."
            )

        variant_count_raw = script.get("variantCount")
        try:
            variant_count = int(variant_count_raw) if variant_count_raw is not None else 3
        except (TypeError, ValueError) as error:
            raise ProjectError("Jumlah variasi tidak valid.") from error
        if not (1 <= variant_count <= MAX_VARIANT_COUNT):
            raise ProjectError("Jumlah variasi harus antara 1 dan 10.")

        variants_raw = script.get("variants") or []
        if not isinstance(variants_raw, list) or len(variants_raw) > MAX_VARIANT_COUNT:
            raise ProjectError("Jumlah varian naskah tidak valid.")
        variants: list[dict[str, Any]] = []
        seen_ids: set[str] = set()
        for item in variants_raw:
            if not isinstance(item, dict):
                raise ProjectError("Varian naskah tidak valid.")
            variant_id = str(item.get("id") or "").strip()
            variant_text = str(item.get("text") or "")
            source = str(item.get("source") or "manual").strip() or "manual"
            if not variant_id or len(variant_id) > 40:
                raise ProjectError("ID varian naskah tidak valid.")
            if variant_id in seen_ids:
                raise ProjectError("ID varian naskah harus unik.")
            if len(variant_text) > MAX_SCRIPT_CHARS:
                raise ProjectError(f"Varian naskah maksimal {MAX_SCRIPT_CHARS} karakter.")
            if len(source) > 40:
                raise ProjectError("Sumber varian naskah terlalu panjang.")
            seen_ids.add(variant_id)
            variants.append(
                {"id": variant_id, "text": variant_text, "source": source}
            )

        selected_variant_id = script.get("selectedVariantId")
        if selected_variant_id is not None:
            selected_variant_id = str(selected_variant_id)
            if selected_variant_id not in seen_ids:
                raise ProjectError("Varian terpilih tidak ditemukan.")

        # VO/caption lama tidak lagi cocok bila teks atau bahasa berubah.
        if text.strip() != previous_script["text"].strip() or language != previous_script["language"]:
            if manifest.get("voice") is not None or manifest.get("captions") is not None:
                voice_invalidated = True
            manifest["voice"] = None
            manifest["captions"] = None

        manifest["script"] = {
            "mode": mode,
            "text": text,
            "variants": variants,
            "selectedVariantId": selected_variant_id,
            "variantCount": variant_count,
            "targetDurationSeconds": target_seconds,
            "language": language,
            "updatedAt": utc_now(),
        }

    now = utc_now()
    manifest["updatedAt"] = now
    write_json_atomic(_manifest_path(project_dir), manifest)
    with connect() as connection:
        connection.execute(
            "UPDATE projects SET updated_at = ? WHERE id = ?", (now, project_id)
        )

    # Salinan terbaca manusia di folder script/ (kanonis tetap project.json).
    current_script = _normalize_script(manifest.get("script"))
    script_dir = project_dir / "script"
    script_dir.mkdir(parents=True, exist_ok=True)
    selected_text = current_script["text"]
    (script_dir / "selected-script.txt").write_text(
        f"{selected_text}\n" if selected_text else "", encoding="utf-8"
    )
    write_json_atomic(
        script_dir / "drafts.json",
        {
            "selectedVariantId": current_script["selectedVariantId"],
            "selectedText": selected_text,
            "variants": current_script["variants"],
            "voiceInvalidated": voice_invalidated,
        },
    )

    return get_project(project_id)


def touch_project(project_id: str) -> None:
    now = utc_now()
    with connect() as connection:
        connection.execute(
            "UPDATE projects SET updated_at = ? WHERE id = ?", (now, project_id)
        )


def save_manifest(project_id: str, manifest: dict[str, Any]) -> None:
    row = _row(project_id)
    project_dir = Path(str(row["path"]))
    if not project_dir.is_dir():
        raise ProjectError("Folder proyek tidak ditemukan.")
    manifest["updatedAt"] = utc_now()
    write_json_atomic(_manifest_path(project_dir), manifest)
    touch_project(project_id)


def move_project(project_id: str, root_path: str) -> dict[str, Any]:
    require_no_active_job(project_id, "Memindahkan proyek")
    row = _row(project_id)
    source = Path(str(row["path"]))
    ensure_project_dir(source)
    destination_root = Path(root_path).expanduser().resolve()
    if not destination_root.is_absolute():
        raise ProjectError("Folder tujuan harus berupa path absolut.")
    destination_root.mkdir(parents=True, exist_ok=True)
    if not destination_root.is_dir():
        raise ProjectError("Folder tujuan tidak valid.")

    preferred_name = str(row["slug"])
    destination = destination_root / preferred_name
    if destination.exists():
        destination = destination_root / unique_folder_name(destination_root, preferred_name)
    if destination.resolve() == source.resolve():
        return get_project(project_id)

    try:
        shutil.move(str(source), str(destination))
        with connect() as connection:
            connection.execute(
                "UPDATE projects SET path = ?, updated_at = ? WHERE id = ?",
                (str(destination), utc_now(), project_id),
            )
    except Exception as error:
        if destination.exists() and not source.exists():
            shutil.move(str(destination), str(source))
        raise ProjectError(f"Gagal memindahkan proyek: {error}") from error

    return get_project(project_id)


def delete_project(project_id: str, delete_files: bool = True) -> dict[str, Any]:
    require_no_active_job(project_id, "Menghapus proyek")
    row = _row(project_id)
    project_dir = Path(str(row["path"]))

    if delete_files and project_dir.exists():
        if project_dir.parent == project_dir:
            raise ProjectError("Folder proyek tidak aman untuk dihapus.")
        manifest_file = _manifest_path(project_dir)
        if manifest_file.exists():
            manifest = read_json(manifest_file)
            if str(manifest.get("id")) != project_id:
                raise ProjectError("Manifest proyek tidak cocok. Penghapusan dibatalkan.")
        _rmtree_with_retry(project_dir)

    with connect() as connection:
        connection.execute("DELETE FROM projects WHERE id = ?", (project_id,))

    return {"ok": True, "deletedFiles": delete_files}


def open_project_folder(project_id: str) -> dict[str, Any]:
    row = _row(project_id)
    project_dir = ensure_project_dir(Path(str(row["path"])))
    if os.name == "nt":
        os.startfile(str(project_dir))  # type: ignore[attr-defined]
    else:  # pragma: no cover - target MVP is Windows
        raise ProjectError("Buka folder hanya didukung di Windows.")
    return {"ok": True, "path": str(project_dir)}


def get_project_dir(project_id: str) -> Path:
    row = _row(project_id)
    return ensure_project_dir(Path(str(row["path"])))
