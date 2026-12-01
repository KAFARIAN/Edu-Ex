from conftest import as_user, ask, client, offer, verify


def test_learning_tracker_and_rates():
    request = ask(mode="impact", requester="Learning School", country="Chad", area="Town", title="Geography",
                  level="SS3", syllabus="WAEC", quantity=4)
    listing = offer(donor="Learning Donor", country="Chad", area="Town", title="Geo textbook", level="SS3",
                    syllabus="WAEC", edition_year=2023, condition="Good", quantity=4)
    verify(request)
    school, donor = as_user("Learning School"), as_user("Learning Donor")
    match = client.get(f"/api/exchange/requests/{request['id']}/matches").json()[0]
    assert "Same class level and syllabus" in match["why"] and "Critical-need area" in match["why"]
    delivery = client.post("/api/exchange/deliveries",
                           json={"request_id": request["id"], "listing_id": listing["id"]},
                           headers=donor).json()
    url = f"/api/learning/{delivery['id']}"
    score = {"average": 35, "learners": 30}
    assert client.post(f"{url}/baseline", json=score, headers=donor).status_code == 403
    assert client.post(f"{url}/baseline", json=score, headers=school).json()["status"] == "Pending"
    assert client.post(f"{url}/followup", json=score, headers=school).status_code == 409  # books not confirmed
    client.post(f"/api/exchange/deliveries/{delivery['id']}/confirm", json={"received_condition": "Good"},
                headers=school)
    done = client.post(f"{url}/followup", json={"average": 50, "learners": 28}, headers=school).json()
    assert done["status"] == "Measured" and done["change"] == 15
    stats = client.get("/api/exchange/stats").json()
    assert 0 < stats["fulfilment_rate"] <= 100 and 0 < stats["usable_rate"] <= 100
