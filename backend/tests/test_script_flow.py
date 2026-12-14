from __future__ import annotations

import json
from pathlib import Path

from fastapi.testclient import TestClient

from tests.conftest import create_project

PRODUCT = {
    "name": "Serum Glow Vitamin C",
    "description": "Serum wajah ringan, cepat meresap.",
    "benefits": "Membantu kulit tampak cerah",
    "audience": "Usia 20-35, kulit kusam",
    "price": "Diskon 25% minggu ini",
}

SCRIPT_TEXT = "Kulit kusam dan kelihatan capek? Coba Serum Glow ini ya."


def _put_script(client: TestClient, project_id: str, payload: dict) -> dict:
    response = client.put(f"/api/projects/{project_id}/script", json=payload)
    assert response.status_code == 200, response.text
    return response.json()["project"]


def test_save_product_and_script_persists(client: TestClient, tmp_path: Path) -> None:
    project = create_project(client, tmp_path / "projects")
    updated = _put_script(
        client,
        project["id"],
        {
            "product": PRODUCT,
            "script": {
                "mode": "paste",
                "text": SCRIPT_TEXT,
                "targetDurationSeconds": 45,
                "language": "id",
                "variantCount": 3,
            },
        },
    )

    assert updated["product"] == PRODUCT
    assert updated["script"]["text"] == SCRIPT_TEXT
    assert updated["script"]["targetDurationSeconds"] == 45
    assert updated["script"]["wordCount"] == len(SCRIPT_TEXT.split())
    assert updated["script"]["estimatedDurationSeconds"] == round(
        len(SCRIPT_TEXT.split()) / 2.4
    )
    assert updated["hasScript"] is True

    folder = Path(project["folderPath"])
    selected = (folder / "script" / "selected-script.txt").read_text(encoding="utf-8")
    assert selected.strip() == SCRIPT_TEXT
    drafts = json.loads((folder / "script" / "drafts.json").read_text(encoding="utf-8"))
    assert drafts["selectedText"] == SCRIPT_TEXT

    reloaded = client.get(f"/api/projects/{project['id']}").json()["project"]
    assert reloaded["product"]["name"] == PRODUCT["name"]
    assert reloaded["script"]["text"] == SCRIPT_TEXT


def test_script_validation(client: TestClient, tmp_path: Path) -> None:
    project = create_project(client, tmp_path / "projects")

    too_long_target = client.put(
        f"/api/projects/{project['id']}/script",
        json={"script": {"text": "Halo", "targetDurationSeconds": 181}},
    )
    assert too_long_target.status_code in {400, 422}

    bad_language = client.put(
        f"/api/projects/{project['id']}/script",
        json={"script": {"text": "Halo", "language": "jp"}},
    )
    assert bad_language.status_code == 400

    empty_payload = client.put(f"/api/projects/{project['id']}/script", json={})
    assert empty_payload.status_code == 400

    bad_selected = client.put(
        f"/api/projects/{project['id']}/script",
        json={
            "script": {
                "text": "Halo",
                "selectedVariantId": "tidak-ada",
                "variants": [{"id": "v1", "text": "Satu", "source": "manual"}],
            }
        },
    )
    assert bad_selected.status_code == 400


def test_changing_script_invalidates_voice_and_captions(
    client: TestClient, tmp_path: Path
) -> None:
    project = create_project(client, tmp_path / "projects")
    folder = Path(project["folderPath"])
    manifest_path = folder / "project.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    manifest["voice"] = {"provider": "edge"}
    manifest["captions"] = {"language": "id"}
    manifest_path.write_text(json.dumps(manifest), encoding="utf-8")

    _put_script(
        client,
        project["id"],
        {"script": {"text": SCRIPT_TEXT, "language": "id"}},
    )

    reloaded = client.get(f"/api/projects/{project['id']}").json()["project"]
    assert reloaded["voice"] is None
    assert reloaded["captions"] is None
    assert reloaded["hasVoice"] is False
    assert reloaded["hasCaptions"] is False


def test_variants_and_selection_persist(client: TestClient, tmp_path: Path) -> None:
    project = create_project(client, tmp_path / "projects")
    updated = _put_script(
        client,
        project["id"],
        {
            "script": {
                "text": "Varian kedua terpilih.",
                "variants": [
                    {"id": "v1", "text": "Varian pertama.", "source": "manual"},
                    {"id": "v2", "text": "Varian kedua terpilih.", "source": "gemini"},
                ],
                "selectedVariantId": "v2",
            }
        },
    )

    assert updated["script"]["selectedVariantId"] == "v2"
    assert [v["id"] for v in updated["script"]["variants"]] == ["v1", "v2"]

    folder = Path(project["folderPath"])
    drafts = json.loads((folder / "script" / "drafts.json").read_text(encoding="utf-8"))
    assert drafts["selectedVariantId"] == "v2"
    assert len(drafts["variants"]) == 2


def test_old_manifest_without_new_script_fields_gets_defaults(
    client: TestClient, tmp_path: Path
) -> None:
    project = create_project(client, tmp_path / "projects")
    folder = Path(project["folderPath"])
    manifest_path = folder / "project.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    for key in ("variantCount", "selectedVariantId"):
        manifest["script"].pop(key, None)
    manifest_path.write_text(json.dumps(manifest), encoding="utf-8")

    reloaded = client.get(f"/api/projects/{project['id']}").json()["project"]
    assert reloaded["script"]["variantCount"] == 3
    assert reloaded["script"]["selectedVariantId"] is None
    assert reloaded["script"]["wordCount"] == 0
