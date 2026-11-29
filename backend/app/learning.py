"""Learning tracker: class average before and after an Impact delivery.

Only class averages and learner counts are stored, never children's names.
"""
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from app.exchange import db

router = APIRouter(prefix="/api/learning", tags=["learning"])

with db() as con:
    con.execute("CREATE TABLE IF NOT EXISTS learning(delivery_id INTEGER PRIMARY KEY, baseline REAL,"
                " baseline_learners INTEGER, followup REAL, followup_learners INTEGER)")


class Score(BaseModel):
    average: float = Field(ge=0, le=100)
    learners: int = Field(ge=1, le=5000)


def record(con, delivery_id: int) -> dict:
    row = dict(con.execute("SELECT * FROM learning WHERE delivery_id=?", (delivery_id,)).fetchone())
    done = row["followup"] is not None
    row["status"] = "Measured" if done else "Pending"
    row["change"] = round(row["followup"] - row["baseline"], 1) if done else None
    return row


def delivery_for(con, delivery_id: int) -> dict:
    row = con.execute("SELECT d.status, r.mode FROM deliveries d JOIN requests r ON r.id=d.request_id"
                      " WHERE d.id=?", (delivery_id,)).fetchone()
    if row is None:
        raise HTTPException(404, "Delivery not found")
    if row["mode"] != "impact" or row["status"] == "disputed":
        raise HTTPException(409, "Learning is tracked only for accepted school deliveries.")
    return dict(row)


@router.get("")
def all_records():
    with db() as con:
        ids = [r[0] for r in con.execute("SELECT delivery_id FROM learning")]
        return [record(con, i) for i in ids]


@router.post("/{delivery_id}/baseline", status_code=201)
def baseline(delivery_id: int, body: Score):
    with db() as con:
        delivery_for(con, delivery_id)
        added = con.execute("INSERT OR IGNORE INTO learning(delivery_id, baseline, baseline_learners) VALUES(?,?,?)",
                            (delivery_id, body.average, body.learners)).rowcount
        if not added:
            raise HTTPException(409, "A starting score is already recorded.")
        return record(con, delivery_id)


@router.post("/{delivery_id}/followup")
def followup(delivery_id: int, body: Score):
    with db() as con:
        if delivery_for(con, delivery_id)["status"] != "released":
            raise HTTPException(409, "Confirm the books arrived before adding a follow-up score.")
        changed = con.execute("UPDATE learning SET followup=?, followup_learners=? WHERE delivery_id=? AND followup IS NULL",
                              (body.average, body.learners, delivery_id)).rowcount
        if not changed:
            raise HTTPException(409, "Add a starting score first. A follow-up can only be recorded once.")
        return record(con, delivery_id)
