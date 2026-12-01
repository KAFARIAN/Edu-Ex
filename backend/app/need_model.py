"""Nigeria need model: monotonic gradient boosting with Shapley explanations.

Data: state-level completion and net attendance rates from the 2021 Multiple
Indicator Cluster Survey (National Bureau of Statistics and UNICEF), file
ng_states.csv. Borno covers 7 local governments only. There is no local
government data, so every local government uses its state's score.

There is no observed "true need" to learn from. The model learns a transparent
rule (the average of the six gaps), so it is a proof of concept, not a
validated predictor.
"""
import json
from functools import lru_cache
from itertools import combinations
from math import factorial
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.ensemble import HistGradientBoostingRegressor

HERE = Path(__file__).resolve().parent
STATES = pd.read_csv(HERE / "ng_states.csv").set_index("state")  # the original data
ORIGINAL_SOURCE = "2021 Multiple Indicator Cluster Survey (NBS and UNICEF), state level"
LGAS: dict = json.loads((HERE / "ng_lgas.json").read_text(encoding="utf-8"))

FEATURES = {
    "completion_primary": "Not completing primary",
    "completion_junior": "Not completing junior secondary",
    "completion_senior": "Not completing senior secondary",
    "attendance_primary": "Not attending at primary level",
    "attendance_junior": "Not attending at junior secondary level",
    "attendance_senior": "Not attending at senior secondary level",
}
N = len(FEATURES)


def rule_score(gaps: np.ndarray) -> np.ndarray:
    return gaps.mean(axis=1)


def training_points(gaps: np.ndarray, rows: int = 8000) -> np.ndarray:
    """Synthetic indicator mixes. The 37 real states are kept for checking."""
    rng = np.random.default_rng(42)
    a, b = gaps[rng.integers(0, len(gaps), rows)], gaps[rng.integers(0, len(gaps), rows)]
    mix = rng.random((rows, 1))
    near_real = np.clip(a * mix + b * (1 - mix) + rng.normal(0, 8, (rows, N)), 0, 100)
    anywhere = rng.uniform(0, 100, (rows // 4, N))
    return np.vstack([near_real, anywhere])


def shapley(model, gaps: np.ndarray, row: np.ndarray) -> np.ndarray:
    """Exact Shapley values (what SHAP estimates), using the 37 states as background."""
    subsets = [c for size in range(N + 1) for c in combinations(range(N), size)]
    mixed = np.tile(gaps, (len(subsets), 1, 1))
    for k, subset in enumerate(subsets):
        mixed[k][:, list(subset)] = row[list(subset)]
    means = model.predict(mixed.reshape(-1, N)).reshape(len(subsets), len(gaps)).mean(axis=1)
    value = {frozenset(c): float(v) for c, v in zip(subsets, means)}
    result = np.zeros(N)
    for i in range(N):
        for subset, base in value.items():
            if i not in subset:
                weight = factorial(len(subset)) * factorial(N - len(subset) - 1) / factorial(N)
                result[i] += weight * (value[subset | {i}] - base)
    return result


def band(score: float) -> str:
    return "Critical" if score >= 50 else "Moderate" if score >= 30 else "Low"


@lru_cache(maxsize=4)
def _train(rows: tuple, original: bool):
    """Trains on one table of rates. rows = ((state, six rates), ...)."""
    names = [r[0] for r in rows]
    gaps = 100 - np.array([r[1:] for r in rows], dtype=float)  # higher always means more need
    points = training_points(gaps)
    model = HistGradientBoostingRegressor(monotonic_cst=[1] * N, max_iter=300, learning_rate=0.08, random_state=42)
    model.fit(points, rule_score(points))
    predicted = model.predict(gaps)
    out = {}
    for i, state in enumerate(names):
        score = float(predicted[i])
        factors = sorted(
            ({"label": label, "gap": round(float(gaps[i, j]), 1), "effect": round(float(effect), 1)}
             for j, (label, effect) in enumerate(zip(FEATURES.values(), shapley(model, gaps, gaps[i])))),
            key=lambda f: -abs(f["effect"]))
        out[state] = {"state": state, "score": round(score, 1), "band": band(score),
                      "multiplier": round(1 + 2 * score / 100, 2), "factors": factors,
                      "lga_count": len(LGAS[state]),
                      "confidence": "Low (only 7 local governments surveyed)" if original and state == "Borno"
                      else "State-level"}
    return out, float(np.abs(predicted - rule_score(gaps)).mean()), model


def train(frame: pd.DataFrame):
    """Returns (scores by state, mean error, model) for a table indexed by state."""
    frame = frame.loc[STATES.index, list(FEATURES)]
    rows = tuple((state, *map(float, values)) for state, values in zip(frame.index, frame.to_numpy()))
    return _train(rows, frame.astype(float).equals(STATES[list(FEATURES)].astype(float)))


def activate(frame: pd.DataFrame, source: str) -> None:
    """Retrains and swaps the live scores."""
    global SCORES, MEAN_ERROR, MODEL, SOURCE, DATA
    scores, error, model = train(frame)
    SCORES, MEAN_ERROR, MODEL, SOURCE = scores, error, model, source
    DATA = frame.loc[STATES.index, list(FEATURES)]


activate(STATES, ORIGINAL_SOURCE)


def _key(text: str) -> str:
    return " ".join(text.casefold().replace("-", " ").replace("/", " ").split())


_STATE_KEYS = {_key(s): s for s in SCORES}
_STATE_KEYS.update({"abuja": "FCT", "federal capital territory": "FCT", "nassarawa": "Nasarawa"})
_LGA_KEYS: dict = {}
for _state, _names in LGAS.items():
    for _name in _names:
        _LGA_KEYS.setdefault(_key(_name), []).append((_name, _state))


def resolve(area: str):
    """Accepts "LGA, State", a state, or a local government name that is unique."""
    parts = [_key(p) for p in area.split(",") if p.strip()]
    if not parts:
        return None
    state = _STATE_KEYS.get(parts[-1].removesuffix(" state"))
    if len(parts) == 1 and state:
        return None, state
    found = _LGA_KEYS.get(parts[0], [])
    if len(parts) > 1:
        found = [f for f in found if f[1] == state]
        if not found and state:
            return None, state
    return found[0] if len(found) == 1 else None


def ranking() -> list:
    return sorted(SCORES.values(), key=lambda s: -s["score"])


def places() -> list:
    return [{"lga": name, "state": state} for state, names in LGAS.items() for name in names]
