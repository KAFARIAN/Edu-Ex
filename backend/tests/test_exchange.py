from conftest import as_user, ask, client, offer, verify

from app.exchange import similarity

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
    request, listing = ask(**ASK), offer(**BOOK)
    pair = {"request_id": request["id"], "listing_id": listing["id"]}
    donor, school = as_user("Test Donor"), as_user("Test School")
    assert client.post(f"{X}/deliveries", json=pair, headers=donor).status_code == 409  # not verified yet
    verify(request)
    assert client.get(f"{X}/requests/{request['id']}/matches").json()[0]["id"] == listing["id"]
    delivery = client.post(f"{X}/deliveries", json=pair, headers=donor).json()
    assert delivery["status"] == "pending" and delivery["credits"] == round(20 * 3 * client.get(f"{X}/need/Nigeria?area=Kano").json()["multiplier"] * 0.9)
    assert client.get(f"{X}/stats").json()["books_reused"] == 0
    url = f"{X}/deliveries/{delivery['id']}/confirm"
    good = {"received_condition": "Good"}
    assert client.post(url, json=good).status_code == 401  # not logged in
    assert client.post(url, json=good, headers=donor).status_code == 403  # the giver cannot confirm
    assert client.post(url, json=good, headers=as_user("Passer By")).status_code == 403
    assert client.post(url, json=good, headers=school).json()["status"] == "released"
    assert client.post(url, json=good, headers=school).status_code == 409
    assert client.get(f"{X}/stats").json()["books_reused"] == 3


def test_unusable_books_void_credits_and_restore_need():
    request = ask(**{**ASK, "mode": "local", "area": "Yaba"})
    listing = offer(**BOOK)
    delivery = client.post(f"{X}/deliveries", json={"request_id": request["id"], "listing_id": listing["id"]},
                           headers=as_user("Test Donor")).json()
    assert delivery["credits"] == 54  # 20 x 3 books x 0.9, no need bonus
    closed = client.post(f"{X}/deliveries/{delivery['id']}/confirm", json={"received_condition": "Not usable"},
                         headers=as_user("Test School")).json()
    assert closed["status"] == "disputed" and closed["credits"] == 0
    remaining = {r["id"]: r["remaining"] for r in client.get(f"{X}/requests").json()}
    assert remaining[request["id"]] == 3


def test_writing_needs_a_login_and_names_come_from_the_account():
    assert client.post(f"{X}/requests", json=ASK).status_code == 401
    assert client.post(f"{X}/listings", json=BOOK).status_code == 401
    assert client.get(f"{X}/wallet").status_code == 401
    bad = {"Authorization": "Bearer made-up"}
    assert client.post(f"{X}/listings", json=BOOK, headers=bad).status_code == 401
    # Someone else's name in the form is ignored.
    listing = client.post(f"{X}/listings", json=BOOK, headers=as_user("Honest Person")).json()
    assert listing["donor"] == "Honest Person"
    request = ask(**{**ASK, "mode": "local", "area": "Yaba"})
    res = client.post(f"{X}/deliveries", json={"request_id": request["id"], "listing_id": listing["id"]},
                      headers=as_user("Passer By"))
    assert res.status_code == 403  # cannot send another person's item


def test_display_names_are_unique_and_protected():
    as_user("Unique Name")
    other = {"Authorization": "Bearer user_someone-else"}
    for taken in ("unique name", "Sample Donor", "Demo Reader", "Admin"):
        assert client.post("/api/auth/profile", headers=other, json={"name": taken}).status_code == 409, taken
    assert client.post(f"{X}/listings", json=BOOK, headers=other).status_code == 403  # no name yet


def test_lookalike_names_are_refused():
    as_user("Straße Books")
    other = {"Authorization": "Bearer user_copycat"}
    assert client.post("/api/auth/profile", headers=other, json={"name": "STRASSE BOOKS"}).status_code == 409
    assert client.post("/api/auth/profile", headers=other, json={"name": "Ada\u200b"}).status_code == 422


def test_every_change_needs_a_login():
    from app.main import app
    open_routes = []
    for path, methods in app.openapi()["paths"].items():
        for method in set(methods) - {"get"}:
            url = path.replace("{request_id}", "1").replace("{delivery_id}", "1").replace("{order_id}", "1").replace("{version_id}", "0")
            if client.request(method, url, json={}).status_code != 401:
                open_routes.append(f"{method} {path}")
    assert open_routes == []
