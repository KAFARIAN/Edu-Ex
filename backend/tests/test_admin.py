from conftest import admin, as_user, ask, client

from app import need_model


def test_admin_pages_are_for_admins_only():
    person = as_user("Ordinary User")
    for path in ("/api/admin/overview", "/api/admin/template"):
        assert client.get(path).status_code == 401
        assert client.get(path, headers=person).status_code == 403
        assert client.get(path, headers=admin()).status_code == 200
    body = {"csv": "x", "source": "abc", "year": 2024}
    assert client.post("/api/admin/apply", json=body, headers=person).status_code == 403
    assert client.post("/api/admin/restore/0", headers=person).status_code == 403


def test_bad_files_are_explained():
    auth = admin()
    good = client.get("/api/admin/template", headers=auth).json()["csv"]
    lines = good.strip().splitlines()
    cases = {
        "columns": "state,other\nLagos,1",
        "Missing states": "\n".join(lines[:-1]),
        "appears twice": "\n".join([*lines, lines[-1]]),
        "from 0 to 100": good.replace("Abia,94", "Abia,140"),
        "unknown state": good.replace("Abia,", "Atlantis,"),
    }
    for message, text in cases.items():
        res = client.post("/api/admin/preview", headers=auth, json={"csv": text})
        assert res.status_code == 422 and message in res.json()["detail"], message


def test_preview_apply_and_restore():
    auth = admin()
    good = client.get("/api/admin/template", headers=auth).json()["csv"]
    lagos = next(line for line in good.splitlines() if line.startswith("Lagos,"))
    changed = good.replace(lagos, "Lagos,10,10,10,10,10,10")
    before = need_model.SCORES["Lagos"]["score"]
    result = client.post("/api/admin/preview", headers=auth, json={"csv": changed}).json()
    assert result["rows"][0]["state"] == "Lagos" and result["rows"][0]["new"] > before
    assert need_model.SCORES["Lagos"]["score"] == before  # preview changes nothing

    body = {"csv": changed, "source": "Test survey", "year": 2024}
    assert client.post("/api/admin/apply", headers=auth, json=body).status_code == 200
    try:
        assert need_model.SCORES["Lagos"]["score"] > before
        assert "Test survey" in client.get("/api/exchange/nigeria/states").json()["model"]["source"]
        version = client.get("/api/admin/overview", headers=auth).json()["versions"][0]
        assert version["active"] == 1
    finally:
        client.post("/api/admin/restore/0", headers=auth)
    assert need_model.SCORES["Lagos"]["score"] == before
    client.post(f"/api/admin/restore/{version['id']}", headers=auth)
    assert need_model.SCORES["Lagos"]["score"] > before
    client.post("/api/admin/restore/0", headers=auth)


def test_only_the_admin_verifies_schools():
    school = ask(mode="impact", requester="Admin Test School", country="Nigeria", area="Kebbi",
                 title="Biology textbook", level="SS1", syllabus="WAEC", quantity=3)
    url = f"/api/admin/schools/{school['id']}/verify"
    assert client.post(url).status_code == 401
    assert client.post(url, headers=as_user("Admin Test School")).status_code == 403
    assert school["id"] in [s["id"] for s in client.get("/api/admin/overview", headers=admin()).json()["schools"]]
    assert client.post(url, headers=admin()).status_code == 200
    assert school["id"] not in [s["id"] for s in client.get("/api/admin/overview", headers=admin()).json()["schools"]]
