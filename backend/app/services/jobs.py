from __future__ import annotations

import json
import os
import subprocess
import threading
import uuid
from typing import Any, Callable

from app.core.database import connect, utc_now

CREATE_NO_WINDOW = 0x08000000
# Nama proses yang diizinkan dimatikan saat pemulihan startup (render Remotion).
_KILLABLE_IMAGE_NAMES = {"node.exe", "node", "chrome.exe", "chromium.exe"}


class JobError(ValueError):
    pass


class JobCancelled(Exception):
    pass


_run_lock = threading.Lock()


def _now() -> str:
    return utc_now()


def _process_image_name(pid: int) -> str | None:
    """Nama image proses (Windows) untuk verifikasi sebelum mematikan PID sisa."""
    if os.name != "nt":
        return None
    try:
        completed = subprocess.run(
            ["tasklist", "/FI", f"PID eq {pid}", "/FO", "CSV", "/NH"],
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=15,
            creationflags=CREATE_NO_WINDOW,
        )
    except Exception:
        return None
    output = (completed.stdout or "").strip()
    if not output or "No tasks" in output or "tidak ada tugas" in output.lower():
        return None
    first_field = output.splitlines()[0].split(",")[0].strip().strip('"')
    return first_field or None


def _kill_worker_pid(pid: int | None) -> bool:
    """Matikan pohon proses sisa render. Hanya bila image-nya cocok (mencegah
    PID yang sudah dipakai ulang proses lain ikut mati)."""
    if not pid or pid <= 0:
        return False
    if os.name != "nt":  # target MVP Windows
        return False
    image = _process_image_name(pid)
    if image is None or image.lower() not in _KILLABLE_IMAGE_NAMES:
        return False
    try:
        subprocess.run(
            ["taskkill", "/PID", str(pid), "/T", "/F"],
            capture_output=True,
            timeout=30,
            creationflags=CREATE_NO_WINDOW,
        )
        return True
    except Exception:
        return False


def fail_stale_jobs() -> None:
    """Tandai job yang terhenti karena aplikasi ditutup agar UI bisa pulih.

    Proses render sisa (bila PID-nya tersimpan) dimatikan lebih dulu agar
    tidak ada node/Chrome yatim yang terus menulis file proyek.
    """
    with connect() as connection:
        columns = {
            str(row["name"])
            for row in connection.execute("PRAGMA table_info(jobs)").fetchall()
        }
        pid_expr = "worker_pid" if "worker_pid" in columns else "NULL"
        rows = connection.execute(
            f"SELECT id, {pid_expr} AS worker_pid FROM jobs "
            "WHERE status IN ('queued', 'running')"
        ).fetchall()
    for row in rows:
        _kill_worker_pid(row["worker_pid"])
    with connect() as connection:
        connection.execute(
            """
            UPDATE jobs
            SET status = 'failed',
                stage = 'Gagal',
                message = 'Proses terhenti karena aplikasi ditutup. Coba lagi dari tahap ini.',
                error = 'Proses terhenti karena aplikasi ditutup.',
                finished_at = ?
            WHERE status IN ('queued', 'running')
            """,
            (_now(),),
        )


def get_job(job_id: str) -> dict[str, Any]:
    with connect() as connection:
        row = connection.execute(
            "SELECT * FROM jobs WHERE id = ?", (job_id,)
        ).fetchone()
    if row is None:
        raise JobError("Proses tidak ditemukan.")
    return _job_payload(row)


def list_project_jobs(project_id: str, limit: int = 20) -> list[dict[str, Any]]:
    with connect() as connection:
        rows = connection.execute(
            """
            SELECT * FROM jobs WHERE project_id = ?
            ORDER BY created_at DESC LIMIT ?
            """,
            (project_id, limit),
        ).fetchall()
    return [_job_payload(row) for row in rows]


def get_active_job(project_id: str) -> dict[str, Any] | None:
    with connect() as connection:
        row = connection.execute(
            """
            SELECT * FROM jobs
            WHERE project_id = ? AND status IN ('queued', 'running')
            ORDER BY created_at DESC LIMIT 1
            """,
            (project_id,),
        ).fetchone()
    return _job_payload(row) if row is not None else None


def has_active_job(project_id: str) -> bool:
    return get_active_job(project_id) is not None


def require_no_active_job(project_id: str, action: str = "Operasi ini") -> None:
    """Tolak operasi yang mengubah folder proyek saat proses berat berjalan."""
    if has_active_job(project_id):
        raise JobError(
            f"{action} tidak bisa dilakukan karena ada proses yang sedang "
            "berjalan untuk proyek ini. Tunggu selesai atau batalkan dulu "
            "dari panel prosesnya."
        )


def set_worker_pid(job_id: str, pid: int | None) -> None:
    try:
        _update_job(job_id, worker_pid=pid)
    except Exception:
        # DB lama tanpa kolom worker_pid: pemulihan startup akan melewatkan
        # pembersihan proses, tetapi job tetap bisa berjalan normal.
        pass


def _parse_json(value: Any) -> Any:
    if not value:
        return None
    try:
        return json.loads(str(value))
    except ValueError:
        return None


def _row_value(row: Any, key: str) -> Any:
    try:
        keys = row.keys()  # sqlite3.Row
    except Exception:
        return None
    return row[key] if key in keys else None


def _job_payload(row: Any) -> dict[str, Any]:
    return {
        "id": str(row["id"]),
        "projectId": row["project_id"],
        "type": str(row["type"]),
        "status": str(row["status"]),
        "stage": row["stage"],
        "progress": row["progress"],
        "message": row["message"],
        "error": row["error"],
        "payload": _parse_json(row["payload_json"]),
        "output": _parse_json(row["output_json"]),
        "workerPid": _row_value(row, "worker_pid"),
        "cancelRequested": bool(row["cancel_requested"]),
        "createdAt": row["created_at"],
        "startedAt": row["started_at"],
        "finishedAt": row["finished_at"],
    }


def _update_job(job_id: str, **fields: Any) -> None:
    if not fields:
        return
    columns = ", ".join(f"{key} = ?" for key in fields)
    values = list(fields.values())
    values.append(job_id)
    with connect() as connection:
        connection.execute(f"UPDATE jobs SET {columns} WHERE id = ?", values)


def is_cancel_requested(job_id: str) -> bool:
    with connect() as connection:
        row = connection.execute(
            "SELECT cancel_requested FROM jobs WHERE id = ?", (job_id,)
        ).fetchone()
    return bool(row and row["cancel_requested"])


def request_cancel(job_id: str) -> dict[str, Any]:
    job = get_job(job_id)
    if job["status"] in {"queued", "running"}:
        _update_job(
            job_id,
            cancel_requested=1,
            message="Pembatalan diminta. Menunggu tahap sekarang selesai…",
        )
        job = get_job(job_id)
    return job


def create_and_start_job(
    *,
    project_id: str,
    job_type: str,
    payload: dict[str, Any],
    worker: Callable[[str], dict[str, Any]],
) -> dict[str, Any]:
    """Satu job berat aktif (kunci proses); job lain ditolak jujur dengan 409."""
    if not _run_lock.acquire(blocking=False):
        raise JobError(
            "Sudah ada proses lain yang sedang berjalan. Tunggu selesai atau batalkan dulu."
        )

    job_id = f"job_{uuid.uuid4().hex[:12]}"
    now = _now()
    try:
        with connect() as connection:
            connection.execute(
                """
                INSERT INTO jobs
                    (id, project_id, type, status, stage, progress, message, error,
                     payload_json, output_json, cancel_requested, created_at, started_at)
                VALUES (?, ?, ?, 'running', 'Menunggu', NULL, ?, NULL, ?, NULL, 0, ?, ?)
                """,
                (
                    job_id,
                    project_id,
                    job_type,
                    "Menyiapkan proses…",
                    json.dumps(payload, ensure_ascii=False),
                    now,
                    now,
                ),
            )
    except Exception:
        _run_lock.release()
        raise

    def _run() -> None:
        try:
            if is_cancel_requested(job_id):
                raise JobCancelled()
            output = worker(job_id)
            if is_cancel_requested(job_id):
                raise JobCancelled()
            _update_job(
                job_id,
                status="succeeded",
                stage="Selesai",
                progress=100,
                message="Selesai.",
                error=None,
                output_json=json.dumps(output or {}, ensure_ascii=False),
                finished_at=_now(),
            )
        except JobCancelled:
            _update_job(
                job_id,
                status="cancelled",
                stage="Dibatalkan",
                message="Proses dibatalkan. Kamu dapat mencoba lagi kapan saja.",
                finished_at=_now(),
            )
        except Exception as error:  # worker sudah mengubah pesan untuk pengguna
            _update_job(
                job_id,
                status="failed",
                stage="Gagal",
                message="Proses gagal. Lihat pesan di bawah untuk cara melanjutkan.",
                error=str(error),
                finished_at=_now(),
            )
        finally:
            set_worker_pid(job_id, None)
            _run_lock.release()

    thread = threading.Thread(target=_run, name=f"job-{job_id}", daemon=True)
    thread.start()
    return get_job(job_id)


def update_progress(
    job_id: str,
    *,
    stage: str | None = None,
    message: str | None = None,
    progress: float | None = None,
) -> None:
    fields: dict[str, Any] = {}
    if stage is not None:
        fields["stage"] = stage
    if message is not None:
        fields["message"] = message
    if progress is not None:
        fields["progress"] = progress
    if fields:
        _update_job(job_id, **fields)


def check_cancelled(job_id: str) -> None:
    if is_cancel_requested(job_id):
        raise JobCancelled()
