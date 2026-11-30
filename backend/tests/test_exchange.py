import os
import sys
import tempfile
from pathlib import Path

os.environ["EXCHANGE_DB"] = str(Path(tempfile.mkdtemp()) / "test.db")
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from fastapi.testclient import TestClient
from app.exchange import similarity
from app.main import app

client = TestClient(app)
X = "/api/exchange"

BOOK = dict(donor="Test Donor", country="Nigeria", area="Yaba", title="Bio textbook", level="SS1",
            syllabus="WAEC", edition_year=2022, condition="Good", quantity=5)
ASK = dict(mode="impact", requester="Test School", country="Nigeria", area="Kano", title="Biology",
           level="SS1", syllabus="waec", quantity=3)


def test_messy_titles_match():
    assert similarity("Phy book SS2", "SS2 Physics textbook") > 0.9
    assert similarity("Chemistry", "Physics") < 0.25


def test_need_bands():
    chad = client.get(f"{X}/need/Chad").json()
    assert chad["band"] == "Critical" and chad["multiplier"] == round(1 + 2 * chad["score"] / 100, 2)
    assert client.get(f"{X}/need/Atlantis").json()["multiplier"] == 1


def test_full_journey():
    request = client.post(f"{X}/requests", json=ASK).json()
    listing = client.post(f"{X}/listings", json=BOOK).json()
    pair = {"request_id": request["id"], "listing_id": listing["id"]}
    assert client.post(f"{X}/deliveries", json=pair).status_code == 409  # not verified yet
    client.post(f"{X}/requests/{request['id']}/verify")
    assert client.get(f"{X}/requests/{request['id']}/matches").json()[0]["id"] == listing["id"]
    delivery = client.post(f"{X}/deliveries", json=pair).json()
    assert delivery["status"] == "pending" and delivery["credits"] == round(20 * 3 * client.get(f"{X}/need/Nigeria?area=Kano").json()["multiplier"] * 0.9)
    assert client.get(f"{X}/stats").json()["books_reused"] == 0
    url = f"{X}/deliveries/{delivery['id']}/confirm"
    assert client.post(url, json={"received_condition": "Good"}).json()["status"] == "released"
    assert client.post(url, json={"received_condition": "Good"}).status_code == 409
    assert client.get(f"{X}/stats").json()["books_reused"] == 3


def test_unusable_books_void_credits_and_restore_need():
    request = client.post(f"{X}/requests", json={**ASK, "mode": "local", "area": "Yaba"}).json()
    listing = client.post(f"{X}/listings", json=BOOK).json()
    delivery = client.post(f"{X}/deliveries", json={"request_id": request["id"], "listing_id": listing["id"]}).json()
    assert delivery["credits"] == 54  # 20 x 3 books x 0.9, no need bonus
    closed = client.post(f"{X}/deliveries/{delivery['id']}/confirm", json={"received_condition": "Not usable"}).json()
    assert closed["status"] == "disputed" and closed["credits"] == 0
    remaining = {r["id"]: r["remaining"] for r in client.get(f"{X}/requests").json()}
    assert remaining[request["id"]] == 3
