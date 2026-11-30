import numpy as np
from test_exchange import X, client
from app import need_model


def test_all_states_and_local_governments():
    assert len(need_model.SCORES) == 37 and len(need_model.places()) == 774
    assert need_model.resolve("Ikeja") == ("Ikeja", "Lagos")
    assert need_model.resolve("Kebbi") == (None, "Kebbi")
    assert need_model.resolve("Nowhere") is None


def test_more_need_never_lowers_the_score():
    rng = np.random.default_rng(1)
    base = rng.uniform(0, 90, (300, need_model.N))
    for j in range(need_model.N):
        worse = base.copy()
        worse[:, j] += 10
        assert (need_model.MODEL.predict(worse) >= need_model.MODEL.predict(base) - 1e-9).all()


def test_model_follows_rule_and_explains_itself():
    assert need_model.MEAN_ERROR < 4
    scores = [s["score"] for s in need_model.SCORES.values()]
    for result in need_model.SCORES.values():
        assert abs(sum(f["effect"] for f in result["factors"]) - (result["score"] - np.mean(scores))) < 0.5


def test_higher_need_earns_more():
    benue = client.get(f"{X}/need/Nigeria?area=Makurdi, Benue").json()
    lagos = client.get(f"{X}/need/Nigeria?area=Ikeja, Lagos").json()
    assert benue["rates"]["Medium"] > lagos["rates"]["Medium"]


def test_spend_credits_on_a_book():
    item = client.post(f"{X}/listings", json=dict(donor="Seller One", country="Nigeria", area="Ikeja, Lagos",
                       title="Chemistry", level="SS1", syllabus="WAEC", edition_year=2022, condition="Good",
                       quantity=1, price="High")).json()
    body = {"buyer": "Demo Reader", "listing_id": item["id"]}
    assert client.post(f"{X}/orders", json={**body, "buyer": "Nobody Here"}).status_code == 409
    order = client.post(f"{X}/orders", json=body).json()
    assert order["credits"] == 27
    assert client.get(f"{X}/wallet/Demo Reader").json()["balance"] == 73
    assert client.get(f"{X}/wallet/Seller One").json() == {"balance": 0, "pending": 27, "orders": []}
    assert client.post(f"{X}/orders", json=body).status_code == 409  # taken
    client.post(f"{X}/orders/{order['id']}/confirm", json={"received": True})
    assert client.get(f"{X}/wallet/Seller One").json()["balance"] == 27


def test_unknown_area_earns_no_bonus():
    assert client.get(f"{X}/need/Nigeria?area=Nowhere Town").json()["multiplier"] == 1


def test_area_spellings_match_for_local_swaps():
    request = client.post(f"{X}/requests", json=dict(mode="local", requester="Near Student", country="Nigeria",
                          area="Ikeja", title="History", level="SS1", syllabus="WAEC", quantity=1)).json()
    item = client.post(f"{X}/listings", json=dict(donor="Near Donor", country="Nigeria", area="Ikeja, Lagos",
                       title="History", level="SS1", syllabus="WAEC", edition_year=2022, condition="Good",
                       quantity=1)).json()
    assert item["id"] in [m["id"] for m in client.get(f"{X}/requests/{request['id']}/matches").json()]


def test_same_credit_rule_in_every_country():
    for place in ("Chad", "Ghana", "United Kingdom", "Nigeria?area=Lagos"):
        result = client.get(f"{X}/need/{place}").json()
        assert result["score"] is not None
        assert abs(result["multiplier"] - (1 + 2 * result["score"] / 100)) < 0.01


def test_class_codes_and_donating_across_borders():
    ask = dict(mode="impact", requester="Chad School", country="Chad", area="Town", title="Physics",
               level="G11", syllabus="WAEC", quantity=2)
    request = client.post(f"{X}/requests", json=ask).json()
    book = dict(donor="UK Donor", country="United Kingdom", area="Leeds", title="Physics textbook",
                level="SS2", syllabus="WAEC", edition_year=2023, condition="Good", quantity=2)
    item = client.post(f"{X}/listings", json=book).json()
    assert item["level"] == "G11"  # old class name is still accepted
    assert item["id"] in [m["id"] for m in client.get(f"{X}/requests/{request['id']}/matches").json()]
    national = client.post(f"{X}/requests", json={**ask, "syllabus": "National"}).json()
    other = client.post(f"{X}/listings", json={**book, "syllabus": "National"}).json()
    assert other["id"] not in [m["id"] for m in client.get(f"{X}/requests/{national['id']}/matches").json()]


def test_admin_code_protects_verification(monkeypatch):
    request = client.post(f"{X}/requests", json=dict(mode="impact", requester="Locked School", country="Chad",
                          area="Town", title="Maths", level="G7", syllabus="WAEC", quantity=2)).json()
    url = f"{X}/requests/{request['id']}/verify"
    monkeypatch.setenv("ADMIN_CODE", "test-code-123")
    assert client.get(f"{X}/admin").json() == {"locked": True}
    assert client.post(url).status_code == 403
    assert client.post(url, json={"code": "wrong"}).status_code == 403
    assert client.post(url, json={"code": "test-code-123"}).json()["verified"] == 1
    monkeypatch.delenv("ADMIN_CODE")
    assert client.get(f"{X}/admin").json() == {"locked": False}


def test_my_items():
    client.post(f"{X}/listings", json=dict(donor="Only Me", country="Chad", area="Town", title="Maths",
                level="G7", syllabus="WAEC", edition_year=2022, condition="Good", quantity=1))
    mine = client.get(f"{X}/mine", params={"name": "only me"}).json()
    assert mine["requests"] == [] and [l["title"] for l in mine["listings"]] == ["Maths"]
