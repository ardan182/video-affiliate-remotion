from __future__ import annotations

import json
import threading
import uuid
from typing import Any, Callable

from app.core.database import connect, utc_now


class JobError(ValueError):
    pass


class JobCancelled(Exception):
    pass


_run_lock = threading.Lock()


def _now() -> str:
    return utc_now()


def fail_stale_jobs() -> None:
    """Tandai job yang terhenti karena aplikasi ditutup agar UI bisa pulih."""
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


def _parse_json(value: Any) -> Any:
    if not value:
        return None
    try:
        return json.loads(str(value))
    except ValueError:
        return None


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
