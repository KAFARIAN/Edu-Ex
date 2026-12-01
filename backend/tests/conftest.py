import os
import sys
import tempfile
from pathlib import Path

# Runs before any test imports the app, so tests never touch the demo database.
os.environ["EXCHANGE_DB"] = str(Path(tempfile.mkdtemp()) / "test.db")
os.environ["DATABASE_URL"] = os.getenv("TEST_DATABASE_URL", "")  # optional: run the same tests on Postgres
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from fastapi.testclient import TestClient

from app import auth
from app.main import app


def fake_account(token: str):
    """Stands in for Supabase: "user_<id>" and "admin_<id>" are valid sessions."""
    kind, _, who = token.partition("_")
    if kind not in ("user", "admin") or not who:
        return None
    return {"id": token, "email": f"{who}@example.test", "app_metadata": {"role": kind}}


auth.fetch_account = fake_account
client = TestClient(app)


def as_user(name: str, admin: bool = False) -> dict:
    """Headers for a signed-in account with this display name (created on first use)."""
    token = ("admin_" if admin else "user_") + name.lower().encode().hex()  # headers must be ASCII
    headers = {"Authorization": f"Bearer {token}"}
    if client.get("/api/auth/me", headers=headers).json()["name"] is None:
        res = client.post("/api/auth/profile", headers=headers, json={"name": name})
        assert res.status_code == 201, res.text
    return headers


def admin() -> dict:
    return as_user("Head Office", admin=True)


def ask(**fields) -> dict:
    res = client.post("/api/exchange/requests", json=fields, headers=as_user(fields["requester"]))
    assert res.status_code == 201, res.text
    return res.json()


def offer(**fields) -> dict:
    res = client.post("/api/exchange/listings", json=fields, headers=as_user(fields["donor"]))
    assert res.status_code == 201, res.text
    return res.json()


def verify(request: dict) -> None:
    assert client.post(f"/api/admin/schools/{request['id']}/verify", headers=admin()).status_code == 200
