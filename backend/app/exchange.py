"""Edu-Ex: request-first exchange of used learning materials.

One credit rule for every country: multiplier = 1 + 2 x need score / 100. The score
is the rule-based country score. For a recognised area it is the average of the country
score and a regional score: the model in need_model.py for Nigeria's states, and mean
years of schooling (regions.py) elsewhere. Titles are matched with character n-gram TF-IDF
similarity. Matching rules and the credit formula are fixed, not learned.
"""
import hmac
import os
import re
import sqlite3
from contextlib import contextmanager
from pathlib import Path
from typing import Literal

import pandas as pd
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

from app import need_model, regions

DB_PATH = Path(os.getenv("EXCHANGE_DB", Path(__file__).resolve().parents[1] / "exchange.db"))

# Credits per item by price band (low cost, standard, premium). No currency conversion is needed.
PRICE_CREDITS = {"Low": 10, "Medium": 20, "High": 30}
DAILY_CAP = 1000       # per donor per day
MIN_MATCH = 0.25
CONDITION_FACTOR = {"Like New": 1.0, "Good": 0.9, "Acceptable": 0.75}
CONDITION_ORDER = ["Acceptable", "Good", "Like New"]
ABBREVIATIONS = {
    "phy": "physics", "phys": "physics", "chem": "chemistry", "bio": "biology",
    "math": "mathematics", "maths": "mathematics", "eng": "english",
    "econ": "economics", "govt": "government", "lit": "literature",
    "agric": "agriculture", "geo": "geography", "bk": "book", "txtbk": "textbook",
}
FILLER = {"book", "books", "textbook", "textbooks", "the", "for", "a", "of"}

Mode = Literal["impact", "local"]
Category = Literal["Books", "Past questions", "Materials"]
Price = Literal["Low", "Medium", "High"]
Condition = Literal["Like New", "Good", "Acceptable"]
# Shared class codes; each country shows its own names (frontend/src/education.ts).
Level = Literal["G0", "G1", "G2", "G3", "G4", "G5", "G6", "G7", "G8", "G9", "G10", "G11", "G12", "U"]
# Names used by earlier versions of the app.
OLD_LEVELS = {"Primary 1-3": "G1", "Primary 4-6": "G4", "JSS1": "G7", "JSS2": "G8", "JSS3": "G9",
              "SS1": "G10", "SS2": "G11", "SS3": "G12", "University": "U"}


class Base(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    @field_validator("level", mode="before", check_fields=False)
    @classmethod
    def shared_level(cls, value):
        return OLD_LEVELS.get(value, value)


class NewRequest(Base):
    mode: Mode
    requester: str = Field(min_length=2, max_length=60)
    country: str = Field(min_length=2, max_length=60)
    area: str = Field(min_length=2, max_length=60)
    title: str = Field(min_length=2, max_length=100)
    level: Level
    syllabus: str = Field(min_length=2, max_length=40)
    quantity: int = Field(ge=1, le=500)
    category: Category = "Books"
    price: Price = "Medium"


class NewListing(Base):
    donor: str = Field(min_length=2, max_length=60)
    country: str = Field(min_length=2, max_length=60)
    area: str = Field(min_length=2, max_length=60)
    title: str = Field(min_length=2, max_length=100)
    level: Level
    syllabus: str = Field(min_length=2, max_length=40)
    edition_year: int = Field(ge=1990, le=2027)
    condition: Condition
    quantity: int = Field(ge=1, le=500)
    category: Category = "Books"
    price: Price = "Medium"


class NewDelivery(Base):
    request_id: int
    listing_id: int


class NewOrder(Base):
    buyer: str = Field(min_length=2, max_length=60)
    listing_id: int


class OrderReceipt(Base):
    received: bool


class Verification(Base):
    code: str = Field(default="", max_length=100)


class Receipt(Base):
    received_condition: Literal["Like New", "Good", "Acceptable", "Not usable"]


SCHEMA = """
CREATE TABLE IF NOT EXISTS requests(id INTEGER PRIMARY KEY, mode TEXT, requester TEXT, country TEXT,
  area TEXT, title TEXT, level TEXT, syllabus TEXT, quantity INTEGER, remaining INTEGER, verified INTEGER);
CREATE TABLE IF NOT EXISTS listings(id INTEGER PRIMARY KEY, donor TEXT, country TEXT, area TEXT, title TEXT,
  level TEXT, syllabus TEXT, edition_year INTEGER, condition TEXT, quantity INTEGER, available INTEGER);
CREATE TABLE IF NOT EXISTS deliveries(id INTEGER PRIMARY KEY, request_id INTEGER, listing_id INTEGER,
  quantity INTEGER, match_score REAL, multiplier INTEGER, credits INTEGER, status TEXT,
  created TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS orders(id INTEGER PRIMARY KEY, buyer TEXT, listing_id INTEGER, credits INTEGER,
  status TEXT, created TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS grants(id INTEGER PRIMARY KEY, user TEXT, credits INTEGER, note TEXT);
"""


@contextmanager
def db():
    con = sqlite3.connect(DB_PATH, timeout=10)
    con.row_factory = sqlite3.Row
    try:
        with con:  # commits on success, rolls back on error
            yield con
    finally:
        con.close()


def normalise(text: str) -> str:
    words = re.findall(r"[a-z]+|\d+", text.lower())
    words = [ABBREVIATIONS.get(w, w) for w in words]
    return " ".join(w for w in words if w not in FILLER)


def similarity(a: str, b: str) -> float:
    a, b = normalise(a), normalise(b)
    if not a or not b:
        return 0.0
    vectors = TfidfVectorizer(analyzer="char_wb", ngram_range=(2, 4)).fit_transform([a, b])
    return float(cosine_similarity(vectors[0], vectors[1])[0, 0])


def same(a: str, b: str) -> bool:
    return a.strip().casefold() == b.strip().casefold()


def same_area(a: str, b: str) -> bool:
    """Treats "Ikeja" and "Ikeja, Lagos" as the same place."""
    x, y = need_model.resolve(a), need_model.resolve(b)
    return x == y if x and y and x[0] and y[0] else same(a, b)


def add_new_columns(con):
    """Upgrades a database created before categories and price bands existed."""
    for table in ("requests", "listings"):
        columns = [c[1] for c in con.execute(f"PRAGMA table_info({table})")]
        if "category" not in columns:
            con.execute(f"ALTER TABLE {table} ADD COLUMN category TEXT NOT NULL DEFAULT 'Books'")
        if "price" not in columns:
            con.execute(f"ALTER TABLE {table} ADD COLUMN price TEXT NOT NULL DEFAULT 'Medium'")


def seed(con):
    """Clearly fictional sample data so the demo is never empty."""
    if con.execute("SELECT COUNT(*) FROM requests").fetchone()[0]:
        return
    requests = [
        ("impact", "Sample School A", "Nigeria", "Kebbi", "SS2 Physics textbook", "SS2", "WAEC", 20),
        ("impact", "Sample School B", "Chad", "N'Djamena", "Mathematics", "JSS1", "National", 30),
        ("impact", "Sample School C", "Ghana", "Tamale", "English", "JSS2", "WAEC", 15),
        ("local", "Sample Student", "Nigeria", "Surulere, Lagos", "Chemistry", "SS2", "WAEC", 1),
    ]
    for r in requests:
        con.execute("INSERT INTO requests(mode,requester,country,area,title,level,syllabus,quantity,remaining,verified)"
                    " VALUES(?,?,?,?,?,?,?,?,?,1)", (*r, r[-1]))
    extra = [
        ("local", "Sample Student", "Nigeria", "Ikeja, Lagos", "Physics past questions", "SS3", "WAEC", 1, "Past questions"),
        ("impact", "Sample School A", "Nigeria", "Kebbi", "Mathematics past questions", "SS3", "WAEC", 25, "Past questions"),
        ("impact", "Sample School B", "Chad", "N'Djamena", "Geometry sets", "JSS1", "National", 30, "Materials"),
    ]
    for r in extra:
        con.execute("INSERT INTO requests(mode,requester,country,area,title,level,syllabus,quantity,category,remaining,verified)"
                    " VALUES(?,?,?,?,?,?,?,?,?,?,1)", (*r, r[7]))
    for r in [("impact", "Sample School D", "Nigeria", "Makurdi, Benue", "SS2 Physics textbook", "SS2", "WAEC", 10),
              ("impact", "Sample School E", "Nigeria", "Ikeja, Lagos", "SS2 Physics textbook", "SS2", "WAEC", 10)]:
        con.execute("INSERT INTO requests(mode,requester,country,area,title,level,syllabus,quantity,remaining,verified)"
                    " VALUES(?,?,?,?,?,?,?,?,?,1)", (*r, r[-1]))
    con.execute("INSERT INTO grants(user,credits,note) VALUES('Demo Reader',100,'Sample credits for the demo')")
    listings = [
        ("Sample Donor", "Nigeria", "Yaba", "Phy book SS2", "SS2", "WAEC", 2021, "Good", 12),
        ("Sample Neighbour", "Nigeria", "Surulere, Lagos", "Chem textbook", "SS2", "WAEC", 2022, "Like New", 1),
    ]
    for x in listings:
        con.execute("INSERT INTO listings(donor,country,area,title,level,syllabus,edition_year,condition,quantity,available)"
                    " VALUES(?,?,?,?,?,?,?,?,?,?)", (*x, x[-1]))


def upgrade_levels(con):
    """Rewrites old class names, including the sample rows, as shared codes."""
    for table in ("requests", "listings"):
        for old, code in OLD_LEVELS.items():
            con.execute(f"UPDATE {table} SET level=? WHERE level=?", (code, old))


def create_router(profiles: pd.DataFrame) -> APIRouter:
    router = APIRouter(prefix="/api/exchange", tags=["exchange"])
    by_name = {str(r["entity"]).casefold(): r for r in profiles.to_dict("records")}

    with db() as con:
        con.executescript(SCHEMA)
        add_new_columns(con)
        seed(con)
        upgrade_levels(con)

    def multiplier_for(score: float) -> float:
        return round(1 + 2 * score / 100, 2)

    def band_for(score: float) -> str:
        return "Critical" if score >= 66.7 else "Moderate" if score >= 33.3 else "Low"

    def blended(country_score: float, state: dict) -> dict:
        score = (country_score + state["score"]) / 2
        return {"score": round(score, 1), "band": band_for(score), "multiplier": multiplier_for(score)}

    def region_result(country_score, region: dict) -> dict:
        if country_score is None:
            score = region["region_score"]
            return {"score": score, "band": band_for(score), "multiplier": multiplier_for(score)}
        return blended(country_score, {"score": region["region_score"]})

    def country_score_of(country: str):
        row = by_name.get(country.casefold())
        return None if row is None or pd.isna(row["priority_index"]) else float(row["priority_index"])

    def need(country: str, area: str = "") -> dict:
        row = by_name.get(country.casefold())
        region = regions.find(country, area) if area and country.casefold() != "nigeria" else None
        if region:
            result = region_result(country_score_of(country), region)
            return {**result, "confidence": "Low (one measure)",
                    "reason": f"{result['band']}: {result['score']:.0f}/100 for {region['region']}. Mean schooling is "
                              f"{region['years']:.1f} years ({region['year']}, Global Data Lab)."}
        if row is None or pd.isna(row["priority_index"]):
            return {"band": "Insufficient data", "multiplier": 1, "score": None, "confidence": "Low",
                    "reason": "Not enough data to score this country, so no bonus applies."}
        score = float(row["priority_index"])
        if country.casefold() == "nigeria" and area:
            place = need_model.resolve(area)
            if not place:  # an unrecognised area must not earn a bonus
                return {"band": "Insufficient data", "multiplier": 1, "score": None, "confidence": "Low",
                        "reason": "Area not recognised. Choose 'local government, State' to apply a need bonus."}
            lga, name = place
            state = need_model.SCORES[name]
            result = blended(score, state)
            label = f"{lga} (uses {name} State figures)" if lga else f"{name} State"
            return {**result, "confidence": state["confidence"],
                    "reason": f"{result['band']}: {result['score']:.0f}/100 for {label}, the average of Nigeria's "
                              f"country score ({score:.0f}) and the state model score ({state['score']:.0f})."}
        facts = []
        if pd.notna(row.get("no_formal_education_pct")):
            facts.append(f"{row['no_formal_education_pct']:.0f}% have no formal education ({int(row['basic_year'])})")
        if pd.notna(row.get("learning_adjusted_years")):
            facts.append(f"{row['learning_adjusted_years']:.1f} learning-adjusted school years ({int(row['lays_year'])})")
        if pd.notna(row.get("gender_gap_pp")):
            facts.append(f"{row['gender_gap_pp']:.1f}-point gender enrolment gap ({int(row['gender_year'])})")
        band = band_for(score)
        return {"band": band, "multiplier": multiplier_for(score), "score": round(score, 1),
                "confidence": row["data_confidence"],
                "reason": f"{band}: country score {score:.0f}/100. " + "; ".join(facts) + "."}

    def get(con, table: str, item_id: int) -> dict:
        row = con.execute(f"SELECT * FROM {table} WHERE id=?", (item_id,)).fetchone()
        if row is None:
            raise HTTPException(404, f"{table[:-1].title()} {item_id} not found")
        return dict(row)

    def with_rates(result: dict) -> dict:
        # Credits per item in "Like New" condition with a close title match.
        return {**result, "rates": {k: round(v * result["multiplier"]) for k, v in PRICE_CREDITS.items()}}

    def item_cost(listing: dict) -> int:
        return round(PRICE_CREDITS[listing["price"]] * CONDITION_FACTOR[listing["condition"]])

    def wallet_of(con, user: str) -> dict:
        def total(sql):
            return con.execute(sql, (user,)).fetchone()[0]
        mine = "FROM deliveries d JOIN listings l ON l.id=d.listing_id WHERE lower(l.donor)=lower(?)"
        sold = "FROM orders o JOIN listings l ON l.id=o.listing_id WHERE lower(l.donor)=lower(?)"
        earned = (total(f"SELECT COALESCE(SUM(d.credits),0) {mine} AND d.status='released'")
                  + total(f"SELECT COALESCE(SUM(o.credits),0) {sold} AND o.status='completed'")
                  + total("SELECT COALESCE(SUM(credits),0) FROM grants WHERE lower(user)=lower(?)"))
        spent = total("SELECT COALESCE(SUM(credits),0) FROM orders WHERE lower(buyer)=lower(?) AND status!='cancelled'")
        pending = (total(f"SELECT COALESCE(SUM(d.credits),0) {mine} AND d.status='pending'")
                   + total(f"SELECT COALESCE(SUM(o.credits),0) {sold} AND o.status='pending'"))
        return {"balance": earned - spent, "pending": pending}

    def match_score(request: dict, listing: dict):
        """Return a 0-1 score, or None if a hard rule rules the listing out."""
        if listing["available"] < 1 or listing["level"] != request["level"] or listing["category"] != request["category"]:
            return None
        if not same(listing["syllabus"], request["syllabus"]) or same(listing["donor"], request["requester"]):
            return None
        # "National" means each country's own curriculum, so it cannot cross a border.
        if same(request["syllabus"], "National") and not same(listing["country"], request["country"]):
            return None
        if request["mode"] == "local" and not (same_area(listing["area"], request["area"])
                                               and same(listing["country"], request["country"])):
            return None
        score = similarity(request["title"], listing["title"])
        return score if score >= MIN_MATCH else None

    def credits_for(mode, quantity, multiplier, score, condition, price) -> int:
        if mode == "local":  # a swap is worth the item itself, with no need bonus
            multiplier, quality = 1, 1.0
        else:
            quality = 1.0 if score >= 0.6 else 0.8
        return round(PRICE_CREDITS[price] * quantity * multiplier * quality * CONDITION_FACTOR[condition])

    @router.get("/need/{country}")
    def need_endpoint(country: str, area: str = ""):
        return with_rates(need(country, area))

    @router.get("/nigeria/states")
    def nigeria_states():
        country_score = float(by_name["nigeria"]["priority_index"])
        states = [with_rates({**s, "state_score": s["score"], **blended(country_score, s)}) for s in need_model.ranking()]
        return {"states": states, "country_score": round(country_score, 1),
                "model": {"type": "Monotonic gradient boosting", "mean_error": round(need_model.MEAN_ERROR, 1),
                          "source": "2021 Multiple Indicator Cluster Survey (NBS and UNICEF), state level"}}

    @router.get("/regions")
    def region_counts():
        return regions.counts()

    @router.get("/regions/{country}")
    def country_regions(country: str):
        score = country_score_of(country)
        rows = [with_rates({**r, **region_result(score, r)}) for r in regions.in_country(country)]
        return {"country_score": score, "regions": sorted(rows, key=lambda r: (-r["score"], r["region"]))}

    @router.get("/nigeria/places")
    def nigeria_places():
        return need_model.places()

    @router.get("/wallet/{user}")
    def wallet(user: str):
        with db() as con:
            orders = [dict(r) for r in con.execute(
                "SELECT o.*, l.title, l.donor FROM orders o JOIN listings l ON l.id=o.listing_id "
                "WHERE lower(o.buyer)=lower(?) ORDER BY o.id DESC", (user.strip(),))]
            return {**wallet_of(con, user.strip()), "orders": orders}

    @router.get("/shop")
    def shop():
        with db() as con:
            rows = [dict(r) for r in con.execute("SELECT * FROM listings WHERE available>0 ORDER BY id DESC")]
        return [{**r, "cost": item_cost(r)} for r in rows]

    @router.post("/orders", status_code=201)
    def order(body: NewOrder):
        with db() as con:
            con.execute("BEGIN IMMEDIATE")  # stops credits or an item being used twice
            listing = get(con, "listings", body.listing_id)
            if listing["available"] < 1:
                raise HTTPException(409, "This item has just been taken.")
            if same(listing["donor"], body.buyer):
                raise HTTPException(409, "You cannot get your own item.")
            cost = item_cost(listing)
            if wallet_of(con, body.buyer)["balance"] < cost:
                raise HTTPException(409, f"You need {cost} credits. Donate or swap items to earn more.")
            cur = con.execute("INSERT INTO orders(buyer,listing_id,credits,status) VALUES(?,?,?,'pending')",
                              (body.buyer, listing["id"], cost))
            con.execute("UPDATE listings SET available=available-1 WHERE id=?", (listing["id"],))
            return get(con, "orders", cur.lastrowid)

    @router.post("/orders/{order_id}/confirm")
    def confirm_order(order_id: int, body: OrderReceipt):
        with db() as con:
            con.execute("BEGIN IMMEDIATE")
            found = get(con, "orders", order_id)
            if found["status"] != "pending":
                raise HTTPException(409, "This order has already been closed.")
            con.execute("UPDATE orders SET status=? WHERE id=?", ("completed" if body.received else "cancelled", order_id))
            if not body.received:  # buyer is refunded and the item goes back on the shelf
                con.execute("UPDATE listings SET available=available+1 WHERE id=?", (found["listing_id"],))
            return get(con, "orders", order_id)

    @router.get("/requests")
    def list_requests():
        with db() as con:
            rows = [dict(r) for r in con.execute("SELECT * FROM requests WHERE remaining>0")]
        for r in rows:
            r["need"] = with_rates(need(r["country"], r["area"]))
        return sorted(rows, key=lambda r: (r["mode"] != "impact", -(r["need"]["score"] or -1), r["id"]))

    @router.post("/requests", status_code=201)
    def add_request(body: NewRequest):
        data = body.model_dump()
        # Impact requests wait for verification before anything can be sent.
        data.update(remaining=body.quantity, verified=int(body.mode == "local"))
        with db() as con:
            cur = con.execute(f"INSERT INTO requests({','.join(data)}) VALUES({','.join('?' * len(data))})",
                              tuple(data.values()))
            return get(con, "requests", cur.lastrowid)

    @router.get("/admin")
    def admin_status():
        return {"locked": bool(os.getenv("ADMIN_CODE"))}

    @router.post("/requests/{request_id}/verify")
    def verify(request_id: int, body: Verification | None = None):
        """A hub or NGO confirms that a school exists.

        With ADMIN_CODE set on the server, only someone with the code can do this. It is a
        basic lock, not user security; without it, verification is open for demos.
        """
        code = os.getenv("ADMIN_CODE", "").strip()
        if code and not hmac.compare_digest((body.code if body else "").encode(), code.encode()):
            raise HTTPException(403, "Wrong or missing admin code.")
        with db() as con:
            get(con, "requests", request_id)
            con.execute("UPDATE requests SET verified=1 WHERE id=?", (request_id,))
            return get(con, "requests", request_id)

    @router.get("/mine")
    def mine(name: str):
        with db() as con:
            def rows(table, column):
                return [dict(r) for r in con.execute(
                    f"SELECT * FROM {table} WHERE lower({column})=lower(?) ORDER BY id DESC", (name.strip(),))]
            return {"requests": rows("requests", "requester"), "listings": rows("listings", "donor")}

    @router.get("/requests/{request_id}/matches")
    def matches(request_id: int):
        with db() as con:
            request = get(con, "requests", request_id)
            listings = [dict(r) for r in con.execute("SELECT * FROM listings WHERE available>0")]
        found = []
        for listing in listings:
            score = match_score(request, listing)
            if score is not None:
                quantity = min(request["remaining"], listing["available"])
                why = ["Same class level and syllabus", f"{round(score * 100)}% title similarity",
                       f"{listing['condition']} condition", f"covers {quantity} of {request['remaining']} items needed"]
                if request["mode"] == "local":
                    why.append("same area")
                else:
                    where = need(request["country"], request["area"])
                    why.append("no need score for this country" if where["score"] is None else
                               f"{where['band']}-need area ({where['multiplier']}x credits)")
                found.append({**listing, "why": "; ".join(why), "match_score": round(score, 2), "send_quantity": quantity,
                              "estimated_credits": credits_for(request["mode"], quantity,
                                                               need(request["country"], request["area"])["multiplier"],
                                                               score, listing["condition"], request["price"])})
        return sorted(found, key=lambda x: (-x["match_score"], -CONDITION_ORDER.index(x["condition"])))

    @router.post("/listings", status_code=201)
    def add_listing(body: NewListing):
        data = body.model_dump()
        data["available"] = body.quantity
        with db() as con:
            cur = con.execute(f"INSERT INTO listings({','.join(data)}) VALUES({','.join('?' * len(data))})",
                              tuple(data.values()))
            return get(con, "listings", cur.lastrowid)

    @router.post("/deliveries", status_code=201)
    def send(body: NewDelivery):
        with db() as con:
            con.execute("BEGIN IMMEDIATE")  # stops two people sending the same books
            request = get(con, "requests", body.request_id)
            listing = get(con, "listings", body.listing_id)
            if not request["verified"]:
                raise HTTPException(409, "This school has not been verified yet.")
            score = match_score(request, listing)
            quantity = min(request["remaining"], listing["available"])
            if score is None or quantity < 1:
                raise HTTPException(409, "This listing no longer matches the request.")
            multiplier = need(request["country"], request["area"])["multiplier"] if request["mode"] == "impact" else 1
            credits = credits_for(request["mode"], quantity, multiplier, score, listing["condition"], request["price"])
            used = con.execute(
                "SELECT COALESCE(SUM(d.credits),0) FROM deliveries d JOIN listings l ON l.id=d.listing_id "
                "WHERE lower(l.donor)=lower(?) AND d.status!='disputed' AND date(d.created)=date('now')",
                (listing["donor"],)).fetchone()[0]
            credits = max(0, min(credits, DAILY_CAP - used))
            cur = con.execute("INSERT INTO deliveries(request_id,listing_id,quantity,match_score,multiplier,credits,status)"
                              " VALUES(?,?,?,?,?,?,'pending')",
                              (request["id"], listing["id"], quantity, round(score, 2), multiplier, credits))
            con.execute("UPDATE requests SET remaining=remaining-? WHERE id=?", (quantity, request["id"]))
            con.execute("UPDATE listings SET available=available-? WHERE id=?", (quantity, listing["id"]))
            return get(con, "deliveries", cur.lastrowid)

    @router.get("/deliveries")
    def list_deliveries():
        with db() as con:
            return [dict(r) for r in con.execute(
                "SELECT d.*, r.requester, r.mode, r.country, r.area, r.category, r.level, l.donor, l.title, l.condition FROM deliveries d "
                "JOIN requests r ON r.id=d.request_id JOIN listings l ON l.id=d.listing_id ORDER BY d.id DESC")]

    @router.post("/deliveries/{delivery_id}/confirm")
    def confirm(delivery_id: int, body: Receipt):
        with db() as con:
            con.execute("BEGIN IMMEDIATE")
            delivery = get(con, "deliveries", delivery_id)
            if delivery["status"] != "pending":
                raise HTTPException(409, "This delivery has already been closed.")
            listing = get(con, "listings", delivery["listing_id"])
            if body.received_condition == "Not usable":
                # Credits are voided and the school's need goes back into the feed.
                con.execute("UPDATE deliveries SET status='disputed', credits=0 WHERE id=?", (delivery_id,))
                con.execute("UPDATE requests SET remaining=remaining+? WHERE id=?",
                            (delivery["quantity"], delivery["request_id"]))
            else:
                credits = delivery["credits"]
                worse = CONDITION_ORDER.index(body.received_condition) < CONDITION_ORDER.index(listing["condition"])
                mode = get(con, "requests", delivery["request_id"])["mode"]
                if worse and mode == "impact":
                    ratio = CONDITION_FACTOR[body.received_condition] / CONDITION_FACTOR[listing["condition"]]
                    credits = round(credits * ratio)
                con.execute("UPDATE deliveries SET status='released', credits=? WHERE id=?", (credits, delivery_id))
            return get(con, "deliveries", delivery_id)

    @router.get("/stats")
    def stats():
        rows = list_deliveries()
        done = [r for r in rows if r["status"] == "released"]
        with db() as con:
            requested = con.execute("SELECT COALESCE(SUM(quantity),0) FROM requests").fetchone()[0]
        accepted = sum(r["quantity"] for r in done)
        checked = accepted + sum(r["quantity"] for r in rows if r["status"] == "disputed")
        return {"fulfilment_rate": round(100 * accepted / requested, 1) if requested else None,
                "usable_rate": round(100 * accepted / checked, 1) if checked else None,
                "books_reused": sum(r["quantity"] for r in done),
                "critical_books": sum(r["quantity"] for r in done if r["mode"] == "impact"
                                      and need(r["country"], r["area"])["band"] == "Critical"),
                "credits_released": sum(r["credits"] for r in done),
                "credits_pending": sum(r["credits"] for r in rows if r["status"] == "pending")}

    return router
