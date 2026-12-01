"""Learning tracker: class average before and after an Impact delivery.

Only class averages and learner counts are stored, never children's names.
"""
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from app.auth import User, require_user
from app.store import db

router = APIRouter(prefix="/api/learning", tags=["learning"])

class Score(BaseModel):
    average: float = Field(ge=0, le=100)
    learners: int = Field(ge=1, le=5000)


def record(con, delivery_id: int) -> dict:
    row = dict(con.execute("SELECT * FROM learning WHERE delivery_id=?", (delivery_id,)).fetchone())
    done = row["followup"] is not None
    row["status"] = "Measured" if done else "Pending"
    row["change"] = round(row["followup"] - row["baseline"], 1) if done else None
    return row


def delivery_for(con, delivery_id: int, user: User) -> dict:
    row = con.execute("SELECT d.status, r.mode, r.requester FROM deliveries d JOIN requests r ON r.id=d.request_id"
                      " WHERE d.id=?", (delivery_id,)).fetchone()
    if row is None:
        raise HTTPException(404, "Delivery not found")
    if row["requester"].casefold() != user.name.casefold() and not user.is_admin:
        raise HTTPException(403, "Only the receiving school can record learning scores.")
    if row["mode"] != "impact" or row["status"] == "disputed":
        raise HTTPException(409, "Learning is tracked only for accepted school deliveries.")
    return dict(row)


@router.get("")
def all_records():
    with db() as con:
        ids = [r["delivery_id"] for r in con.execute("SELECT delivery_id FROM learning").fetchall()]
        return [record(con, i) for i in ids]


@router.post("/{delivery_id}/baseline", status_code=201)
def baseline(delivery_id: int, body: Score, user: User = Depends(require_user)):
    with db() as con:
        delivery_for(con, delivery_id, user)
        added = con.execute("INSERT INTO learning(delivery_id, baseline, baseline_learners) VALUES(?,?,?)"
                            " ON CONFLICT (delivery_id) DO NOTHING",
                            (delivery_id, body.average, body.learners)).rowcount
        if not added:
            raise HTTPException(409, "A starting score is already recorded.")
        return record(con, delivery_id)


@router.post("/{delivery_id}/followup")
def followup(delivery_id: int, body: Score, user: User = Depends(require_user)):
    with db() as con:
        if delivery_for(con, delivery_id, user)["status"] != "released":
            raise HTTPException(409, "Confirm the books arrived before adding a follow-up score.")
        changed = con.execute("UPDATE learning SET followup=?, followup_learners=? WHERE delivery_id=? AND followup IS NULL",
                              (body.average, body.learners, delivery_id)).rowcount
        if not changed:
            raise HTTPException(409, "Add a starting score first. A follow-up can only be recorded once.")
        return record(con, delivery_id)
