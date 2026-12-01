"""The admin screen: feeding new data to the Nigeria need model and verifying schools.

Every route needs an admin account (see auth.py).
"""
import csv
import io
import math

import pandas as pd
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from app import need_model
from app.auth import require_admin
from app.store import create_tables, db

COLUMNS = ["state", *need_model.FEATURES]

_sessions: dict = {}  # token -> expiry time
_failures: dict = {}  # client address -> times of wrong passwords

router = APIRouter(prefix="/api/admin", tags=["admin"], dependencies=[Depends(require_admin)])


class Upload(BaseModel):
    csv: str = Field(max_length=20_000)


class NewData(Upload):
    source: str = Field(min_length=3, max_length=150)
    year: int = Field(ge=1990, le=2027)


def parse(text: str) -> pd.DataFrame:
    """Checks an uploaded CSV and returns it indexed by state, or explains what is wrong."""
    rows = [r for r in csv.reader(io.StringIO(text.lstrip("﻿"))) if any(cell.strip() for cell in r)]
    if not rows:
        raise HTTPException(422, "The file is empty.")
    header = [c.strip().lower() for c in rows[0]]
    if sorted(header) != sorted(COLUMNS):
        raise HTTPException(422, "The first line must have exactly these columns: " + ", ".join(COLUMNS))
    names = {s.casefold(): s for s in need_model.STATES.index}
    found, problems = {}, []
    for number, row in enumerate(rows[1:], start=2):
        if len(row) != len(header):
            problems.append(f"Line {number}: expected {len(header)} values, found {len(row)}.")
            continue
        item = dict(zip(header, (c.strip() for c in row)))
        state = names.get(item["state"].casefold())
        if state is None:
            problems.append(f"Line {number}: unknown state '{item['state'][:40]}'.")
            continue
        if state in found:
            problems.append(f"Line {number}: {state} appears twice.")
            continue
        values = {}
        for column in need_model.FEATURES:
            try:
                value = float(item[column])
            except ValueError:
                value = math.nan
            if not 0 <= value <= 100:  # also rejects blanks and "nan"
                problems.append(f"Line {number}: {column} must be a number from 0 to 100.")
            values[column] = value
        found[state] = values
    missing = [s for s in need_model.STATES.index if s not in found]
    if missing:
        problems.append("Missing states: " + ", ".join(missing[:6]) + ("…" if len(missing) > 6 else ""))
    if problems:
        raise HTTPException(422, " ".join(problems[:5]) + (f" ({len(problems) - 5} more)" if len(problems) > 5 else ""))
    return pd.DataFrame.from_dict(found, orient="index").loc[need_model.STATES.index]


def as_csv(frame: pd.DataFrame) -> str:
    return frame.to_csv(index_label="state")


def load_active() -> None:
    """Re-applies the approved data after a restart (if the database survived)."""
    create_tables()
    with db() as con:
        row = con.execute("SELECT * FROM model_versions WHERE active=1").fetchone()
    if row:
        need_model.activate(parse(row["csv"]), f"{row['source']} ({row['year']}), uploaded by admin")
    else:
        need_model.activate(need_model.STATES, need_model.ORIGINAL_SOURCE)


@router.get("/overview")
def overview():
    with db() as con:
        versions = [dict(r) for r in con.execute(
            "SELECT id, source, year, active, created FROM model_versions ORDER BY id DESC")]
        schools = [dict(r) for r in con.execute(
            "SELECT id, requester, area, country, title, quantity FROM requests "
            "WHERE mode='impact' AND verified=0 ORDER BY id")]
    return {"source": need_model.SOURCE, "mean_error": round(need_model.MEAN_ERROR, 1),
            "versions": versions, "original_active": not any(v["active"] for v in versions), "schools": schools}


@router.get("/template")
def template():
    return {"csv": as_csv(need_model.DATA)}


@router.post("/preview")
def preview(body: Upload):
    """Trains on the uploaded data without changing the live scores."""
    scores, error, _ = need_model.train(parse(body.csv))
    rows = [{"state": s, "old": need_model.SCORES[s]["score"], "new": scores[s]["score"],
             "change": round(scores[s]["score"] - need_model.SCORES[s]["score"], 1)} for s in scores]
    return {"mean_error": round(error, 1), "rows": sorted(rows, key=lambda r: (-abs(r["change"]), r["state"]))}


@router.post("/apply")
def apply(body: NewData):
    frame = parse(body.csv)
    need_model.train(frame)  # fail before anything is saved
    with db(lock=True) as con:
        con.execute("UPDATE model_versions SET active=0")
        con.execute("INSERT INTO model_versions(source,year,csv,active) VALUES(?,?,?,1)",
                    (body.source.strip(), body.year, as_csv(frame)))
    load_active()
    return {"ok": True}


@router.post("/restore/{version_id}")
def restore(version_id: int):
    """Makes an earlier version live again; 0 means the original survey data."""
    with db() as con:
        if version_id and not con.execute("SELECT 1 FROM model_versions WHERE id=?", (version_id,)).fetchone():
            raise HTTPException(404, "Version not found")
        con.execute("UPDATE model_versions SET active=CASE WHEN id=? THEN 1 ELSE 0 END", (version_id,))
    load_active()
    return {"ok": True}


@router.post("/schools/{request_id}/verify")
def verify_school(request_id: int):
    with db() as con:
        changed = con.execute("UPDATE requests SET verified=1 WHERE id=? AND mode='impact'", (request_id,)).rowcount
    if not changed:
        raise HTTPException(404, "School request not found")
    return {"ok": True}


load_active()
