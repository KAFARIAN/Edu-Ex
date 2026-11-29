import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)


def test_learning_tracker_and_rates():
    request = client.post("/api/exchange/requests", json=dict(
        mode="impact", requester="Learning School", country="Chad", area="Town", title="Geography",
        level="SS3", syllabus="WAEC", quantity=4)).json()
    listing = client.post("/api/exchange/listings", json=dict(
        donor="Learning Donor", country="Chad", area="Town", title="Geo textbook", level="SS3",
        syllabus="WAEC", edition_year=2023, condition="Good", quantity=4)).json()
    client.post(f"/api/exchange/requests/{request['id']}/verify")
    match = client.get(f"/api/exchange/requests/{request['id']}/matches").json()[0]
    assert "Same class level and syllabus" in match["why"] and "Critical-need country" in match["why"]
    delivery = client.post("/api/exchange/deliveries",
                           json={"request_id": request["id"], "listing_id": listing["id"]}).json()
    url = f"/api/learning/{delivery['id']}"
    score = {"average": 35, "learners": 30}
    assert client.post(f"{url}/baseline", json=score).json()["status"] == "Pending"
    assert client.post(f"{url}/followup", json=score).status_code == 409  # books not confirmed
    client.post(f"/api/exchange/deliveries/{delivery['id']}/confirm", json={"received_condition": "Good"})
    done = client.post(f"{url}/followup", json={"average": 50, "learners": 28}).json()
    assert done["status"] == "Measured" and done["change"] == 15
    stats = client.get("/api/exchange/stats").json()
    assert 0 < stats["fulfilment_rate"] <= 100 and 0 < stats["usable_rate"] <= 100
