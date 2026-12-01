import os
from pathlib import Path
from typing import Optional
import math
import numpy as np
import pandas as pd
from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from sklearn.cluster import KMeans
from sklearn.linear_model import LinearRegression
from sklearn.preprocessing import StandardScaler
from app.admin import router as admin_router
from app.auth import router as auth_router
from app.exchange import create_router
from app.learning import router as learning_router

BASE = Path(__file__).resolve().parents[1]
DATA = BASE / "data"
app = FastAPI(title="EduPriority AI API", version="0.1.0", description="Education intelligence and resource prioritization prototype")
app.add_middleware(CORSMiddleware, allow_origins=os.getenv("ALLOWED_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173").split(","), allow_credentials=True, allow_methods=["*"], allow_headers=["*"])

FILES = {
    "basic": "basic_edu_share.csv",
    "gender": "gender_edu_gap.csv",
    "lays": "learning_adjusted_years.csv",
    "out": "out_of_school_children.csv",
}

def read_data():
    # Keep ISO-3 country records only; this removes regional/global aggregates
    # (which otherwise distort country rankings) while retaining the raw CSVs.
    frames = {k: pd.read_csv(DATA / v) for k, v in FILES.items()}
    for key, frame in frames.items():
        frame["Code"] = frame["Code"].astype("string")
        frames[key] = frame[frame["Code"].str.fullmatch(r"[A-Z]{3}", na=False)].copy()
    return frames

D = read_data()

def latest_per_entity(df):
    return df.sort_values("Year").groupby("Entity", as_index=False).tail(1).copy()

def safe_num(v):
    if pd.isna(v) or not np.isfinite(float(v)):
        return None
    return float(v)

def build_profiles():
    basic = latest_per_entity(D["basic"])
    lays = latest_per_entity(D["lays"])
    out = latest_per_entity(D["out"])
    gender = D["gender"].copy()

    b_no = "Share of population with no formal education, 1820-2020"
    b_yes = "Share of population with some formal education, 1820-2020"
    lays_col = "Learning-Adjusted Years of School"
    male_out = "Out-of-school children, adolescents and youth of primary and secondary school age, male (number)"
    female_out = "Out-of-school children, adolescents and youth of primary and secondary school age, female (number)"
    gcols = {
        "primary_f": "Combined total net enrolment rate, primary, female",
        "primary_m": "Combined total net enrolment rate, primary, male",
        "secondary_f": "Combined total net enrolment rate, secondary, female",
        "secondary_m": "Combined total net enrolment rate, secondary, male",
    }

    entities = sorted(set().union(*(set(x.Entity) for x in [basic, lays, out, gender])))
    rows = []
    for entity in entities:
        row = {"entity": entity}
        for frame, prefix, cols in [
            (basic, "basic", {"no_formal_education_pct": b_no, "some_formal_education_pct": b_yes}),
            (lays, "lays", {"learning_adjusted_years": lays_col}),
            (out, "out", {"out_of_school_male": male_out, "out_of_school_female": female_out}),
        ]:
            hit = frame[frame.Entity == entity]
            if not hit.empty:
                r = hit.iloc[-1]
                row[f"{prefix}_year"] = int(r.Year)
                for dest, src in cols.items(): row[dest] = safe_num(r[src])
        hit = gender[gender.Entity == entity].sort_values("Year")
        if not hit.empty:
            # Use the latest non-null observation for each indicator, rather than
            # the latest row overall (which may contain nulls for older school levels).
            for dest, src in gcols.items():
                available = hit[hit.Year >= 2010].dropna(subset=[src])
                if not available.empty:
                    latest = available.iloc[-1]
                    row[dest] = safe_num(latest[src])
                    level = "primary" if dest.startswith("primary") else "secondary"
                    row[f"{level}_year"] = int(latest.Year)
            years = [row[k] for k in ["primary_year", "secondary_year"] if k in row]
            if years: row["gender_year"] = max(years)
        # Mean absolute primary/secondary enrollment difference where both sexes exist.
        gaps = []
        for a, b in [("primary_f", "primary_m"), ("secondary_f", "secondary_m")]:
            if row.get(a) is not None and row.get(b) is not None:
                gaps.append(abs(row[a] - row[b]))
        row["gender_gap_pp"] = float(np.mean(gaps)) if gaps else None
        row["out_of_school_total"] = None if row.get("out_of_school_male") is None or row.get("out_of_school_female") is None else row["out_of_school_male"] + row["out_of_school_female"]
        rows.append(row)
    df = pd.DataFrame(rows)
    # Percentile ranks make indicators comparable without pretending they share units.
    metrics = {
        "access_risk": ("no_formal_education_pct", True),
        "learning_risk": ("learning_adjusted_years", False),
        "gender_risk": ("gender_gap_pp", True),
    }
    for name, (col, higher_is_worse) in metrics.items():
        vals = pd.to_numeric(df[col], errors="coerce")
        pct = vals.rank(pct=True, method="average") * 100
        if not higher_is_worse: pct = 100 - pct
        df[name] = pct.where(vals.notna())
    weights = {"access_risk": 1/3, "learning_risk": 1/3, "gender_risk": 1/3}
    scores, counts = [], []
    for _, r in df.iterrows():
        available = [(k, weights[k]) for k in weights if pd.notna(r.get(k))]
        # Require at least two independent dimensions to avoid ranking a country
        # from one potentially stale or unrepresentative indicator.
        if len(available) < 2:
            scores.append(None); counts.append(len(available)); continue
        denom = sum(w for _, w in available)
        scores.append(sum(float(r[k]) * w for k, w in available) / denom)
        counts.append(len(available))
    df["priority_index"] = scores
    df["available_dimensions"] = counts
    # High only when all three dimensions exist and enrolment data is reasonably recent.
    old = pd.Series(False, index=df.index)
    for col in ["primary_year", "secondary_year"]:
        old |= df[col].lt(2015)
    df["data_confidence"] = np.where((df.available_dimensions == 3) & ~old, "High", "Low")
    df["priority_band"] = df.priority_index.apply(lambda x: "Insufficient data" if pd.isna(x) else ("High" if x >= 66.7 else ("Moderate" if x >= 33.3 else "Lower")))
    return df

PROFILES = build_profiles()
app.include_router(create_router(PROFILES))
app.include_router(learning_router)
app.include_router(admin_router)
app.include_router(auth_router)

def profile_record(r):
    result = {}
    for k, v in r.items():
        if pd.isna(v): result[k] = None
        elif isinstance(v, (np.integer,)): result[k] = int(v)
        elif isinstance(v, (np.floating,)): result[k] = float(v)
        else: result[k] = v
    return result

@app.get("/")
def root(): return {"name": "EduPriority AI API", "version": "0.1.0", "docs": "/docs"}

@app.get("/api/health")
def health():
    return {"status": "ok", "datasets": {k: {"rows": int(len(v)), "columns": list(v.columns)} for k, v in D.items()}, "profile_entities": int(len(PROFILES))}

@app.get("/api/overview")
def overview():
    valid = PROFILES[PROFILES.priority_index.notna()]
    return {
        "entities": int(PROFILES.entity.nunique()),
        "scored_entities": int(len(valid)),
        "high_priority": int((valid.priority_band == "High").sum()),
        "moderate_priority": int((valid.priority_band == "Moderate").sum()),
        "lower_priority": int((valid.priority_band == "Lower").sum()),
        "average_lays": safe_num(PROFILES.learning_adjusted_years.mean()),
        "datasets": {k: int(len(v)) for k, v in D.items()},
        "latest_years": {"basic": int(D['basic'].Year.max()), "gender": int(D['gender'].Year.max()), "lays": int(D['lays'].Year.max()), "out_of_school": int(D['out'].Year.max())},
        "method_note": "ISO-3 country records only. Latest available observation per country; indicator years can differ. Priority index averages percentile ranks for access, learning and gender indicators, requires at least two dimensions, and is an exploratory heuristic, not a validated national ranking. Out-of-school counts are shown separately because population-adjusted rates are unavailable."
    }

@app.get("/api/countries")
def countries(search: Optional[str] = None, band: Optional[str] = None, limit: int = Query(250, ge=1, le=500)):
    df = PROFILES.copy()
    if search: df = df[df.entity.str.contains(search, case=False, na=False)]
    if band: df = df[df.priority_band.str.lower() == band.lower()]
    df = df.sort_values("priority_index", ascending=False, na_position="last").head(limit)
    return [profile_record(r) for r in df.to_dict(orient="records")]

@app.get("/api/countries/{entity}")
def country_detail(entity: str):
    hit = PROFILES[PROFILES.entity.str.casefold() == entity.casefold()]
    if hit.empty: raise HTTPException(404, "Entity not found")
    return profile_record(hit.iloc[0].to_dict())

@app.get("/api/priorities")
def priorities(limit: int = Query(10, ge=1, le=100)):
    df = PROFILES.dropna(subset=["priority_index"]).sort_values("priority_index", ascending=False).head(limit)
    return [profile_record(r) for r in df.to_dict(orient="records")]

@app.get("/api/clusters")
def clusters():
    cols = ["no_formal_education_pct", "learning_adjusted_years", "gender_gap_pp"]
    subset = PROFILES.dropna(subset=cols).copy()
    if len(subset) < 4: return {"clusters": [], "note": "Not enough complete observations for clustering."}
    x = subset[cols].astype(float)
    scaler = StandardScaler(); xs = scaler.fit_transform(x)
    k = min(3, len(subset))
    model = KMeans(n_clusters=k, random_state=42, n_init=10)
    subset["cluster"] = model.fit_predict(xs)
    # Cluster labels are descriptive IDs, not severity rankings.
    return {"clusters": [profile_record(r) for r in subset[["entity", "cluster", "priority_index", *cols]].to_dict(orient="records")], "features": cols, "note": "Clusters group entities with similar observed indicators; cluster IDs have no ordinal meaning."}

@app.get("/api/forecast/{entity}")
def forecast(entity: str, indicator: str = "out_of_school_total", periods: int = Query(3, ge=1, le=5)):
    if indicator not in ["out_of_school_total", "learning_adjusted_years", "no_formal_education_pct"]:
        raise HTTPException(400, "Supported indicators: out_of_school_total, learning_adjusted_years, no_formal_education_pct")
    source = {"out_of_school_total": D["out"], "learning_adjusted_years": D["lays"], "no_formal_education_pct": D["basic"]}[indicator]
    col = {"out_of_school_total": None, "learning_adjusted_years": "Learning-Adjusted Years of School", "no_formal_education_pct": "Share of population with no formal education, 1820-2020"}[indicator]
    d = source[source.Entity.str.casefold() == entity.casefold()].sort_values("Year").copy()
    if indicator == "out_of_school_total":
        male = "Out-of-school children, adolescents and youth of primary and secondary school age, male (number)"; female = "Out-of-school children, adolescents and youth of primary and secondary school age, female (number)"
        d["value"] = d[male] + d[female]
    else: d["value"] = d[col]
    d = d.dropna(subset=["value"])
    d = d.groupby("Year", as_index=False).value.mean()
    if len(d) < 3: raise HTTPException(422, "At least three historical observations are required for this indicator and entity.")
    model = LinearRegression().fit(d[["Year"]], d.value)
    last = int(d.Year.max())
    future_years = np.arange(last + 1, last + periods + 1)
    preds = model.predict(pd.DataFrame({"Year": future_years}))
    if indicator in ["out_of_school_total", "no_formal_education_pct"]: preds = np.maximum(preds, 0)
    return {"entity": entity, "indicator": indicator, "history": [{"year": int(r["Year"]), "value": float(r["value"])} for r in d.to_dict("records")], "forecast": [{"year": int(y), "value": float(p)} for y,p in zip(future_years,preds)], "model": "Linear regression on available annual observations", "warning": "Exploratory trend extrapolation, not a causal forecast. Historical observations may be sparse or irregular; no confidence interval is estimated."}

@app.get("/api/insights")
def insights():
    valid = PROFILES.dropna(subset=["priority_index"]).sort_values("priority_index", ascending=False)
    out = []
    if not valid.empty:
        top = valid.iloc[0]
        out.append({"title": "Highest relative priority score", "text": f"{top.entity} has the highest calculated relative priority score ({top.priority_index:.1f}/100) among entities with available indicators.", "type": "priority"})
    lays = PROFILES.dropna(subset=["learning_adjusted_years"]).sort_values("learning_adjusted_years")
    if not lays.empty:
        r = lays.iloc[0]
        out.append({"title": "Lowest observed learning-adjusted schooling", "text": f"{r.entity} has the lowest latest available LAYS observation ({r.learning_adjusted_years:.2f} years, {int(r.lays_year)}).", "type": "learning"})
    g = PROFILES.dropna(subset=["gender_gap_pp"]).sort_values("gender_gap_pp", ascending=False)
    if not g.empty:
        r = g.iloc[0]
        out.append({"title": "Largest observed enrollment gender gap", "text": f"{r.entity} has the largest latest available average absolute primary/secondary enrollment gap ({r.gender_gap_pp:.1f} percentage points, {int(r.gender_year)}).", "type": "gender"})
    out.append({"title": "Data coverage caution", "text": "The out-of-school dataset has no Nigeria observations. Its values are absolute counts, not population-adjusted rates, so they are displayed separately and excluded from the composite priority score.", "type": "caveat"})
    return out
