from __future__ import annotations

import hashlib
import json
import os
import re
import shutil
import subprocess
import threading
import uuid
from collections import deque
from datetime import datetime
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any

from app.core.config import FRONTEND_DIR
from app.core.json_store import read_json, write_json_atomic
from app.services import jobs as job_service
from app.services.captions import build_srt
from app.services.ffprobe import MediaValidationError, probe_video
from app.services.projects import ProjectError, get_project_dir, save_manifest

CREATE_NO_WINDOW = 0x08000000
ANSI_PATTERN = re.compile(r"\x1b\[[0-9;]*m")
FRAME_PATTERN = re.compile(r"Rendered\s+(\d+)\s*/\s*(\d+)", re.IGNORECASE)

# Perkiraan kebutuhan ruang render: bitrate video tipikal per resolusi,
# dikali faktor keamanan, ditambah cadangan untuk bundel/cache sementara.
_RENDER_MBPS = {"720p": 10, "1080p": 18}
_SAFETY_FACTOR = 1.5
_DISK_MARGIN_BYTES = 500 * 1024 * 1024


class RenderError(ValueError):
    pass


class _ScopedMediaHandler(SimpleHTTPRequestHandler):
    """Hanya menyajikan file proyek di bawah prefix token acak milik job ini."""

    token: str = ""

    def translate_path(self, path: str) -> str:  # noqa: D102 - stdlib override
        clean = path.split("?", 1)[0].split("#", 1)[0]
        prefix = f"/{self.token}/"
        if clean.startswith(prefix):
            clean = "/" + clean[len(prefix):]
        else:
            clean = "/__tidak_ada__"
        return super().translate_path(clean)

    def log_message(self, format: str, *args: Any) -> None:  # noqa: A002
        return


def _start_media_server(project_dir: Path, token: str) -> tuple[ThreadingHTTPServer, str]:
    handler = type(
        "_TokenMediaHandler",
        (_ScopedMediaHandler,),
        {"token": token},
    )
    server = ThreadingHTTPServer(
        ("127.0.0.1", 0),
        partial(handler, directory=str(project_dir)),
    )
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    port = int(server.server_address[1])
    return server, f"http://127.0.0.1:{port}/{token}"


def _output_dims(editor: dict[str, Any]) -> tuple[int, int]:
    ratio = str(editor.get("ratio") or "9:16")
    resolution = str(editor.get("resolution") or "720p")
    if ratio == "16:9":
        return (1920, 1080) if resolution == "1080p" else (1280, 720)
    return (1080, 1920) if resolution == "1080p" else (720, 1280)


def build_render_props(
    project_id: str,
    manifest: dict[str, Any],
    editor: dict[str, Any],
    media_base: str,
) -> tuple[dict[str, Any], dict[str, Any]]:
    video = manifest.get("video") or {}
    voice = manifest.get("voice") or {}
    captions = manifest.get("captions") or {}
    music = manifest.get("music") or {}

    width, height = _output_dims(editor)
    voice_duration = int(voice.get("durationMs") or captions.get("durationMs") or 0)
    if voice_duration <= 0:
        raise RenderError("Durasi voiceover tidak terbaca. Buat ulang voiceover dulu.")

    clean_editor = dict(editor)
    watermark = dict(clean_editor.get("watermark") or {})
    watermark_image = manifest.get("watermarkImage") or {}
    if isinstance(watermark_image, dict) and watermark_image.get("filename"):
        watermark["imageSrc"] = f"{media_base}/branding/{watermark_image['filename']}"
    elif watermark.get("imageSrc"):
        src = str(watermark["imageSrc"])
        api_prefix = f"/api/media/{project_id}/"
        if src.startswith(api_prefix):
            watermark["imageSrc"] = f"{media_base}/{src[len(api_prefix):]}"
        elif src.startswith("/"):
            watermark["imageSrc"] = f"{media_base}{src}"
    clean_editor["watermark"] = watermark

    from app.services.clips import normalize_clips

    clips_out: list[dict[str, Any]] = []
    for clip in normalize_clips(manifest):
        transition = clip.get("transitionToNext") or {}
        clips_out.append(
            {
                "src": f"{media_base}/input/{clip.get('storedName') or 'source.mp4'}",
                "durationMs": int(clip.get("durationMs") or 0),
                "sourceInMs": int(clip.get("sourceInMs") or 0),
                "effect": clip.get("effect") or "none",
                "motionPreset": clip.get("motionPreset") or "inherit",
                "motionStrength": clip.get("motionStrength") or "sedang",
                "hasAudio": bool(clip.get("hasAudio")),
                "transitionToNext": {
                    "type": transition.get("type") or "cut",
                    "durationMs": int(transition.get("durationMs") or 0),
                },
            }
        )

    props: dict[str, Any] = {
        "videoSrc": f"{media_base}/input/source.mp4",
        "clips": clips_out,
        "voiceSrc": f"{media_base}/audio/voiceover.wav",
        "musicSrc": (
            f"{media_base}/audio/music/{music.get('storedName')}"
            if isinstance(music, dict) and music.get("storedName")
            else None
        ),
        "width": width,
        "height": height,
        "fps": 30,
        "durationMs": voice_duration,
        "sourceDurationMs": int(video.get("durationMs") or voice_duration),
        "captions": {
            "language": str(captions.get("language") or "id"),
            "durationMs": int(captions.get("durationMs") or voice_duration),
            "words": captions.get("words") or [],
            "cues": captions.get("cues") or [],
        },
        "editor": clean_editor,
    }
    meta = {
        "width": width,
        "height": height,
        "durationMs": voice_duration,
        "ratio": str(editor.get("ratio") or "9:16"),
        "resolution": str(editor.get("resolution") or "720p"),
        "clipCount": len(clips_out),
    }
    return props, meta


def _summarize_output(lines: deque[str]) -> str:
    materialized = list(lines)
    interesting = [
        line
        for line in materialized
        if "│" not in line
        and any(key in line.lower() for key in ("error", "failed", "could not", "detail"))
    ]
    chosen = interesting[-4:] if interesting else materialized[-3:]
    return "\n".join(chosen)[-600:]


def _free_bytes(path: Path) -> int:
    return int(shutil.disk_usage(path).free)


def estimate_render_bytes(meta: dict[str, Any]) -> int:
    duration_s = max(1, int(meta.get("durationMs") or 0) / 1000)
    mbps = _RENDER_MBPS.get(str(meta.get("resolution") or "720p"), 10)
    estimated = duration_s * mbps * 1_000_000 / 8 * _SAFETY_FACTOR
    return int(estimated) + _DISK_MARGIN_BYTES


def render_disk_preflight(
    project_dir: Path, meta: dict[str, Any]
) -> dict[str, Any]:
    required = estimate_render_bytes(meta)
    free = _free_bytes(project_dir)
    return {
        "freeBytes": free,
        "requiredBytes": required,
        "estimatedBytes": required - _DISK_MARGIN_BYTES,
        "marginBytes": _DISK_MARGIN_BYTES,
        "ok": free >= required,
        "width": int(meta.get("width") or 0),
        "height": int(meta.get("height") or 0),
        "durationMs": int(meta.get("durationMs") or 0),
        "ratio": str(meta.get("ratio") or "9:16"),
        "resolution": str(meta.get("resolution") or "720p"),
    }


def _format_mb(value: int) -> str:
    mb = value / (1024 * 1024)
    return f"{mb:,.0f} MB".replace(",", ".")


def ensure_render_disk_space(project_dir: Path, meta: dict[str, Any]) -> dict[str, Any]:
    preflight = render_disk_preflight(project_dir, meta)
    if not preflight["ok"]:
        raise RenderError(
            "Ruang disk tidak cukup untuk render. "
            f"Tersisa {_format_mb(preflight['freeBytes'])}, perkiraan kebutuhan "
            f"{_format_mb(preflight['requiredBytes'])}. "
            "Kosongkan ruang di drive folder proyek ini, lalu coba lagi."
        )
    return preflight


def cleanup_orphaned_render_temps(
    project_dirs: list[Path] | None = None,
) -> int:
    """Hapus .render-*.mp4 / .props-*.json yatim (backend mati mendadak)."""
    if project_dirs is None:
        from app.core.database import connect

        with connect() as connection:
            rows = connection.execute("SELECT path FROM projects").fetchall()
        project_dirs = [Path(str(row["path"])) for row in rows]
    removed = 0
    for project_dir in project_dirs:
        renders_dir = project_dir / "renders"
        if not renders_dir.is_dir():
            continue
        for pattern in (".render-*.mp4", ".props-*.json"):
            for orphan in renders_dir.glob(pattern):
                try:
                    orphan.unlink(missing_ok=True)
                    removed += 1
                except OSError:
                    continue
    return removed


def _publish_render(
    project_id: str,
    job_id: str,
    manifest: dict[str, Any],
    temporary_output: Path,
    meta: dict[str, Any],
    config_hash: str,
    editor_snapshot: dict[str, Any] | None = None,
) -> dict[str, Any]:
    project_dir = get_project_dir(project_id)
    renders_dir = project_dir / "renders"
    renders_dir.mkdir(parents=True, exist_ok=True)

    stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
    ratio_part = str(meta["ratio"]).replace(":", "x")
    base_name = f"final-{ratio_part}-{meta['resolution']}-{stamp}"
    final_name = f"{base_name}.mp4"
    suffix = 2
    while (renders_dir / final_name).exists():
        final_name = f"{base_name}-{suffix}.mp4"
        suffix += 1

    final_path = renders_dir / final_name
    os.replace(temporary_output, final_path)

    captions = manifest.get("captions") or {}
    srt_name = final_path.with_suffix(".srt").name
    srt_path = renders_dir / srt_name
    srt_path.write_text(build_srt(captions), encoding="utf-8")

    probe = probe_video(final_path)
    render_id = f"rnd_{uuid.uuid4().hex[:10]}"
    created_at = job_service.utc_now()
    entry = {
        "id": render_id,
        "jobId": job_id,
        "filename": final_name,
        "mp4Path": f"renders/{final_name}",
        "srtPath": f"renders/{srt_name}",
        "width": int(probe["width"]),
        "height": int(probe["height"]),
        "fps": 30,
        "durationMs": int(probe["durationMs"]),
        "sizeBytes": int(probe["sizeBytes"]),
        "configHash": config_hash,
        "presetId": str(
            ((editor_snapshot or manifest.get("editor") or {}).get("presetId") or "")
        ),
        "createdAt": created_at,
    }
    # Baca ulang manifest segar: pengguna bisa saja mengedit editor/caption
    # selama render berjalan — perubahan itu tidak boleh tertimpa snapshot lama.
    # SRT di atas tetap dari caption snapshot yang dipakai render ini.
    try:
        fresh_manifest = read_json(project_dir / "project.json")
    except Exception:
        fresh_manifest = manifest
    renders_list = fresh_manifest.get("renders")
    if not isinstance(renders_list, list):
        renders_list = []
    if not any(
        isinstance(item, dict) and item.get("id") == render_id
        for item in renders_list
    ):
        renders_list.append(entry)
    fresh_manifest["renders"] = renders_list
    save_manifest(project_id, fresh_manifest)

    from app.core.database import connect

    with connect() as connection:
        connection.execute(
            """
            INSERT INTO renders
                (id, project_id, job_id, mp4_path, srt_path, width, height, fps,
                 duration_ms, size_bytes, config_hash, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                render_id,
                project_id,
                job_id,
                str(final_path),
                str(srt_path),
                entry["width"],
                entry["height"],
                30,
                entry["durationMs"],
                entry["sizeBytes"],
                config_hash,
                created_at,
            ),
        )

    return {
        "renderId": render_id,
        "filename": final_name,
        "mp4Url": f"/api/media/{project_id}/renders/{final_name}",
        "srtUrl": f"/api/media/{project_id}/renders/{srt_name}",
        "width": entry["width"],
        "height": entry["height"],
        "durationMs": entry["durationMs"],
        "sizeBytes": entry["sizeBytes"],
    }


def _terminate_tree(process: subprocess.Popen[str]) -> None:
    if process.poll() is not None:
        return
    if os.name == "nt":
        subprocess.run(
            ["taskkill", "/PID", str(process.pid), "/T", "/F"],
            capture_output=True,
            creationflags=CREATE_NO_WINDOW,
            timeout=30,
        )
    else:  # pragma: no cover - target MVP Windows
        process.terminate()


def render_worker(project_id: str, editor_override: dict[str, Any] | None):
    def worker(job_id: str) -> dict[str, Any]:
        project_dir = get_project_dir(project_id)
        manifest = read_json(project_dir / "project.json")
        editor = editor_override or manifest.get("editor") or {}
        if not editor:
            raise RenderError("Editor belum diatur. Atur dulu di tahap Editor.")

        token = uuid.uuid4().hex
        server, media_base = _start_media_server(project_dir, token)
        props_path: Path | None = None
        temporary_output: Path | None = None
        try:
            props, meta = build_render_props(project_id, manifest, editor, media_base)
            ensure_render_disk_space(project_dir, meta)
            config_hash = hashlib.sha256(
                json.dumps(props, sort_keys=True, ensure_ascii=False).encode("utf-8")
            ).hexdigest()[:16]

            renders_dir = project_dir / "renders"
            renders_dir.mkdir(parents=True, exist_ok=True)
            props_path = renders_dir / f".props-{job_id}.json"
            temporary_output = renders_dir / f".render-{job_id}.mp4"
            write_json_atomic(props_path, props)

            node = shutil.which("node")
            if not node:
                raise RenderError("Node.js tidak ditemukan. Render membutuhkan Node.js.")
            cli_js = FRONTEND_DIR / "node_modules" / "@remotion" / "cli" / "remotion-cli.js"
            if not cli_js.is_file():
                raise RenderError(
                    "Remotion CLI belum terpasang. Jalankan npm install di folder frontend."
                )

            job_service.update_progress(
                job_id,
                stage="Menyiapkan komposisi",
                message="Membundel komposisi dan menyiapkan frame…",
                progress=0,
            )
            job_service.check_cancelled(job_id)

            command = [
                node,
                str(cli_js),
                "render",
                "src/remotion/index.ts",
                "AffiliateVideo",
                str(temporary_output),
                "--codec=h264",
                "--concurrency=2",
                f"--props={props_path}",
            ]
            env = {**os.environ, "NO_COLOR": "1"}
            process = subprocess.Popen(
                command,
                cwd=str(FRONTEND_DIR),
                stdout=subprocess.PIPE,
                stderr=subprocess.STDOUT,
                text=True,
                encoding="utf-8",
                errors="replace",
                env=env,
                creationflags=CREATE_NO_WINDOW,
            )
            # Simpan PID agar startup berikutnya bisa mematikan proses sisa
            # bila backend ditutup mendadak di tengah render.
            job_service.set_worker_pid(job_id, process.pid)
            tail: deque[str] = deque(maxlen=40)
            try:
                assert process.stdout is not None
                for raw_line in process.stdout:
                    line = ANSI_PATTERN.sub("", raw_line).strip()
                    if line:
                        tail.append(line)
                    if job_service.is_cancel_requested(job_id):
                        _terminate_tree(process)
                        raise job_service.JobCancelled()
                    frame_match = FRAME_PATTERN.search(line)
                    if frame_match:
                        current = int(frame_match.group(1))
                        total = int(frame_match.group(2))
                        progress = round((current / total) * 100, 1) if total else None
                        job_service.update_progress(
                            job_id,
                            stage="Merender",
                            message=f"Merender frame {current} dari {total}…",
                            progress=progress,
                        )
                    elif "encod" in line.lower():
                        job_service.update_progress(
                            job_id,
                            stage="Merender",
                            message="Frame selesai, mengodekan MP4…",
                        )
                    elif "bundl" in line.lower():
                        job_service.update_progress(
                            job_id,
                            stage="Menyiapkan komposisi",
                            message="Membundel komposisi…",
                        )
                return_code = process.wait(timeout=60)
            finally:
                if process.poll() is None:
                    _terminate_tree(process)
                job_service.set_worker_pid(job_id, None)

            job_service.check_cancelled(job_id)

            if return_code != 0:
                raise RenderError(
                    "Render Remotion gagal. Periksa kembali video, VO, dan pengaturan "
                    f"editor, lalu coba lagi. Detail:\n{_summarize_output(tail)}"
                )

            job_service.update_progress(
                job_id,
                stage="Memverifikasi hasil",
                message="Memeriksa MP4 hasil render…",
                progress=99,
            )
            job_service.check_cancelled(job_id)
            if not temporary_output.is_file():
                raise RenderError("File hasil render tidak ditemukan setelah proses selesai.")

            try:
                probe = probe_video(temporary_output)
            except MediaValidationError as error:
                raise RenderError(f"Hasil render tidak valid: {error}") from error
            if int(probe["width"]) != meta["width"] or int(probe["height"]) != meta["height"]:
                raise RenderError(
                    "Dimensi hasil render tidak sesuai pilihan output. "
                    f"Diperoleh {probe['width']}×{probe['height']}, diharapkan "
                    f"{meta['width']}×{meta['height']}."
                )

            # Jangan tulis snapshot editor ke manifest: _publish_render membaca
            # ulang manifest segar agar editan selama render tidak hilang.
            return _publish_render(
                project_id,
                job_id,
                manifest,
                temporary_output,
                meta,
                config_hash,
                editor_snapshot=editor,
            )
        finally:
            server.shutdown()
            server.server_close()
            if props_path is not None:
                props_path.unlink(missing_ok=True)
            if temporary_output is not None and temporary_output.exists():
                # File temporer hanya tersisa bila render gagal/dibatalkan;
                # setelah sukses ia sudah dipindah menjadi file final.
                temporary_output.unlink(missing_ok=True)

    return worker


def render_meta_for(
    project_id: str,
    editor_override: dict[str, Any] | None = None,
    ratio: str | None = None,
    resolution: str | None = None,
) -> dict[str, Any]:
    """Meta output untuk preflight (tanpa memulai render)."""
    project_dir = get_project_dir(project_id)
    manifest = read_json(project_dir / "project.json")
    editor = dict(editor_override or manifest.get("editor") or {})
    if ratio:
        editor["ratio"] = ratio
    if resolution:
        editor["resolution"] = resolution
    width, height = _output_dims(editor)
    voice = manifest.get("voice") or {}
    captions = manifest.get("captions") or {}
    duration_ms = int(
        (voice.get("durationMs") if isinstance(voice, dict) else 0)
        or (captions.get("durationMs") if isinstance(captions, dict) else 0)
        or 0
    )
    return {
        "width": width,
        "height": height,
        "durationMs": duration_ms,
        "ratio": str(editor.get("ratio") or "9:16"),
        "resolution": str(editor.get("resolution") or "720p"),
    }


def validate_render_prerequisites(
    project_id: str, editor_override: dict[str, Any] | None = None
) -> None:
    project_dir = get_project_dir(project_id)
    manifest = read_json(project_dir / "project.json")
    if not manifest.get("video"):
        raise ProjectError("Video sumber belum ada. Pilih video dulu di tahap 1.")
    voice = manifest.get("voice") or {}
    if not isinstance(voice, dict) or not voice:
        raise ProjectError("Voiceover belum dibuat. Buat dulu di tahap 3.")
    if not (project_dir / "audio" / "voiceover.wav").is_file():
        raise ProjectError("File voiceover tidak ditemukan. Buat ulang voiceover di tahap 3.")
    captions = manifest.get("captions") or {}
    if not isinstance(captions, dict) or not captions.get("words"):
        raise ProjectError("Caption belum dibuat. Buat caption dulu di tahap 3.")
    meta = render_meta_for(project_id, editor_override)
    ensure_render_disk_space(project_dir, meta)
