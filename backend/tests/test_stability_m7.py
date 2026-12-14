from __future__ import annotations

import shutil
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from tests.conftest import create_project


def _insert_running_job(project_id: str, job_type: str = "render", pid: int | None = None) -> str:
    from app.core.database import connect, utc_now

    job_id = f"job_{project_id[-4:]}test"
    now = utc_now()
    with connect() as connection:
        connection.execute(
            """
            INSERT INTO jobs
                (id, project_id, type, status, stage, progress, message, error,
                 payload_json, output_json, cancel_requested, worker_pid,
                 created_at, started_at)
            VALUES (?, ?, ?, 'running', 'Merender', 10, 'Berjalan', NULL,
                    NULL, NULL, 0, ?, ?, ?)
            """,
            (job_id, project_id, job_type, pid, now, now),
        )
    return job_id


def test_cleanup_orphaned_render_temps_removes_only_temporaries(
    client: TestClient, tmp_path: Path
) -> None:
    from app.services.renders import cleanup_orphaned_render_temps

    project = create_project(client, tmp_path / "projects")
    folder = Path(project["folderPath"])
    renders = folder / "renders"
    (renders / ".render-job_abc.mp4").write_bytes(b"partial")
    (renders / ".props-job_abc.json").write_text("{}", encoding="utf-8")
    (renders / "final-9x16-720p-20260101-000000.mp4").write_bytes(b"final")
    (renders / "final-9x16-720p-20260101-000000.srt").write_text("1\n", encoding="utf-8")

    removed = cleanup_orphaned_render_temps([folder])

    assert removed == 2
    assert not list(renders.glob(".render-*"))
    assert not list(renders.glob(".props-*"))
    assert (renders / "final-9x16-720p-20260101-000000.mp4").is_file()
    assert (renders / "final-9x16-720p-20260101-000000.srt").is_file()


def test_fail_stale_jobs_kills_saved_worker_pid(
    client: TestClient, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    from app.services import jobs as job_service

    project = create_project(client, tmp_path / "projects")
    job_id = _insert_running_job(project["id"], pid=424242)
    killed: list[int | None] = []
    monkeypatch.setattr(
        job_service, "_kill_worker_pid", lambda pid: killed.append(pid) or True
    )

    job_service.fail_stale_jobs()

    assert killed == [424242]
    job = client.get(f"/api/jobs/{job_id}").json()["job"]
    assert job["status"] == "failed"
    assert "ditutup" in job["error"]


def test_kill_worker_pid_only_kills_node_processes(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from app.services import jobs as job_service

    calls: list[list[str]] = []

    def fake_run(command, **kwargs):  # noqa: ANN001, ANN202
        calls.append(command)
        return type("Done", (), {"stdout": "", "stderr": "", "returncode": 0})()

    monkeypatch.setattr(job_service.subprocess, "run", fake_run)

    monkeypatch.setattr(job_service, "_process_image_name", lambda pid: "notepad.exe")
    assert job_service._kill_worker_pid(1234) is False
    assert calls == []

    monkeypatch.setattr(job_service, "_process_image_name", lambda pid: "node.exe")
    assert job_service._kill_worker_pid(1234) is True
    assert calls and calls[-1][0] == "taskkill"


def test_move_delete_and_video_upload_blocked_while_job_runs(
    client: TestClient, tmp_path: Path, sample_video: Path
) -> None:
    project = create_project(client, tmp_path / "projects")
    _insert_running_job(project["id"])

    move = client.post(
        f"/api/projects/{project['id']}/move",
        json={"rootPath": str(tmp_path / "lainnya")},
    )
    assert move.status_code == 409, move.text
    assert "sedang" in move.json()["detail"]

    delete = client.request(
        "DELETE",
        f"/api/projects/{project['id']}?confirm=true&deleteFiles=false",
    )
    assert delete.status_code == 409, delete.text

    with sample_video.open("rb") as handle:
        upload = client.post(
            f"/api/projects/{project['id']}/video",
            files={"file": ("test.mp4", handle, "video/mp4")},
        )
    assert upload.status_code == 409, upload.text
    assert Path(project["folderPath"]).is_dir()


def test_delete_retries_when_folder_temporarily_locked(
    client: TestClient, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    from app.services import projects as project_service

    project = create_project(client, tmp_path / "projects")
    folder = Path(project["folderPath"])
    monkeypatch.setattr(project_service, "DELETE_RETRY_DELAY_SECONDS", 0)
    original_rmtree = shutil.rmtree
    attempts = {"count": 0}

    def flaky_rmtree(path, *args, **kwargs):  # noqa: ANN001, ANN202
        attempts["count"] += 1
        if attempts["count"] == 1:
            raise PermissionError("file terkunci sesaat")
        return original_rmtree(path, *args, **kwargs)

    monkeypatch.setattr(shutil, "rmtree", flaky_rmtree)

    response = client.request(
        "DELETE",
        f"/api/projects/{project['id']}?confirm=true&deleteFiles=true",
    )

    assert response.status_code == 200, response.text
    assert attempts["count"] == 2
    assert not folder.exists()


def test_render_preflight_reports_disk_and_fails_fast(
    client: TestClient, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    from app.core.json_store import read_json, write_json_atomic
    from app.services import renders as render_service

    project = create_project(client, tmp_path / "projects")
    folder = Path(project["folderPath"])
    manifest = read_json(folder / "project.json")
    manifest["voice"] = {"durationMs": 180_000, "voiceName": "uji"}
    write_json_atomic(folder / "project.json", manifest)

    monkeypatch.setattr(render_service, "_free_bytes", lambda path: 10 * 1024 * 1024)
    response = client.get(
        f"/api/projects/{project['id']}/render/preflight"
        "?ratio=9:16&resolution=1080p"
    )
    assert response.status_code == 200, response.text
    preflight = response.json()["preflight"]
    assert preflight["ok"] is False
    assert preflight["width"] == 1080
    assert preflight["height"] == 1920
    assert preflight["requiredBytes"] > preflight["freeBytes"]

    # Estimasi 1080p lebih besar daripada 720p untuk durasi sama.
    meta720 = {"durationMs": 60_000, "resolution": "720p", "width": 720, "height": 1280}
    meta1080 = {
        "durationMs": 60_000,
        "resolution": "1080p",
        "width": 1080,
        "height": 1920,
    }
    assert render_service.estimate_render_bytes(meta1080) > (
        render_service.estimate_render_bytes(meta720)
    )

    with pytest.raises(render_service.RenderError, match="Ruang disk"):
        render_service.ensure_render_disk_space(folder, meta1080)


def test_publish_render_preserves_fresh_manifest_edits(
    client: TestClient, tmp_path: Path, sample_video: Path
) -> None:
    from app.core.json_store import read_json, write_json_atomic
    from app.services.renders import _publish_render

    project = create_project(client, tmp_path / "projects")
    folder = Path(project["folderPath"])
    renders_dir = folder / "renders"
    renders_dir.mkdir(parents=True, exist_ok=True)

    queue = {
        "words": [{"text": "lama", "startMs": 0, "endMs": 900}],
        "cues": [{"startMs": 0, "endMs": 900, "text": "teks lama", "wordIndexes": [0]}],
    }
    snapshot_manifest = {
        "captions": queue,
        "editor": {"presetId": "preset-saat-render"},
        "renders": [],
    }
    fresh = read_json(folder / "project.json")
    fresh["editor"] = {"presetId": "preset-baru"}
    fresh["captions"] = {
        "words": [{"text": "baru", "startMs": 0, "endMs": 900}],
        "cues": [{"startMs": 0, "endMs": 900, "text": "teks baru", "wordIndexes": [0]}],
    }
    write_json_atomic(folder / "project.json", fresh)

    temporary = renders_dir / ".render-job_test.mp4"
    shutil.copyfile(sample_video, temporary)
    result = _publish_render(
        project["id"],
        "job_test",
        snapshot_manifest,
        temporary,
        {
            "width": 720,
            "height": 1280,
            "durationMs": 6000,
            "ratio": "9:16",
            "resolution": "720p",
        },
        "hashuji",
        editor_snapshot={"presetId": "preset-saat-render"},
    )

    saved = read_json(folder / "project.json")
    # Editan selama render tidak tertimpa snapshot lama.
    assert saved["editor"]["presetId"] == "preset-baru"
    assert saved["captions"]["cues"][0]["text"] == "teks baru"
    assert len(saved["renders"]) == 1
    # Entri render mencatat preset yang benar-benar dipakai render.
    assert saved["renders"][0]["presetId"] == "preset-saat-render"
    # SRT dari caption snapshot yang dipakai render.
    srt_text = (renders_dir / Path(result["filename"]).with_suffix(".srt")).read_text(
        encoding="utf-8"
    )
    assert "teks lama" in srt_text


def test_list_project_jobs_endpoint_returns_hydration_source(
    client: TestClient, tmp_path: Path
) -> None:
    project = create_project(client, tmp_path / "projects")
    job_id = _insert_running_job(project["id"], job_type="render", pid=999)

    response = client.get(f"/api/projects/{project['id']}/jobs")

    assert response.status_code == 200
    jobs = response.json()["jobs"]
    assert jobs[0]["id"] == job_id
    assert jobs[0]["type"] == "render"
    assert jobs[0]["status"] == "running"
