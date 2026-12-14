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

    props: dict[str, Any] = {
        "videoSrc": f"{media_base}/input/source.mp4",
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


def _publish_render(
    project_id: str,
    job_id: str,
    manifest: dict[str, Any],
    temporary_output: Path,
    meta: dict[str, Any],
    config_hash: str,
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
        "presetId": str((manifest.get("editor") or {}).get("presetId") or ""),
        "createdAt": created_at,
    }
    renders_list = manifest.get("renders")
    if not isinstance(renders_list, list):
        renders_list = []
    renders_list.append(entry)
    manifest["renders"] = renders_list
    save_manifest(project_id, manifest)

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

            manifest["editor"] = editor
            return _publish_render(
                project_id, job_id, manifest, temporary_output, meta, config_hash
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


def validate_render_prerequisites(project_id: str) -> None:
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
