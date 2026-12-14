from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from tests.conftest import create_project


def test_create_list_rename_projects(client: TestClient, tmp_path: Path) -> None:
    root = tmp_path / "projects"
    project = create_project(client, root)

    assert project["name"] == "Serum Glow"
    assert project["slug"] == "serum-glow"
    assert project["missing"] is False
    folder = Path(project["folderPath"])
    assert folder.is_dir()
    for subdir in ("input", "audio", "captions", "renders", "script"):
        assert (folder / subdir).is_dir()
    assert (folder / "project.json").is_file()

    listing = client.get("/api/projects").json()["projects"]
    assert [item["id"] for item in listing] == [project["id"]]

    response = client.patch(
        f"/api/projects/{project['id']}",
        json={"name": "Serum Glow Baru"},
    )
    assert response.status_code == 200
    assert response.json()["project"]["name"] == "Serum Glow Baru"

    detail = client.get(f"/api/projects/{project['id']}").json()["project"]
    assert detail["name"] == "Serum Glow Baru"


def test_create_project_rejects_empty_name(client: TestClient, tmp_path: Path) -> None:
    response = client.post(
        "/api/projects",
        json={"name": "   ", "rootPath": str(tmp_path / "projects")},
    )
    assert response.status_code == 400


def test_duplicate_names_get_unique_folders(client: TestClient, tmp_path: Path) -> None:
    root = tmp_path / "projects"
    first = create_project(client, root)
    second = create_project(client, root)

    assert first["folderPath"] != second["folderPath"]
    assert Path(second["folderPath"]).name == "serum-glow-2"


def test_missing_folder_is_reported(client: TestClient, tmp_path: Path) -> None:
    import shutil

    root = tmp_path / "projects"
    project = create_project(client, root)
    shutil.rmtree(project["folderPath"])

    detail = client.get(f"/api/projects/{project['id']}").json()["project"]
    assert detail["missing"] is True
