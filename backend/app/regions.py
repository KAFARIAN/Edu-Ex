"""Regional need from mean years of schooling.

Source: Global Data Lab, Subnational Human Development Index (https://globaldatalab.org/shdi/),
latest year available for each region (gdl_regions.csv). This is one measure only, so it is
rougher than the country score. Nigeria's states use need_model.py instead.
"""
import re
import unicodedata
from pathlib import Path

import pandas as pd

TABLE = pd.read_csv(Path(__file__).resolve().parent / "gdl_regions.csv")
# 0-100 position among all regions worldwide: fewer years of schooling means a higher score.
TABLE["region_score"] = (TABLE["years"].rank(ascending=False, pct=True) * 100).round(1)


def _key(text: str) -> str:
    plain = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode()
    return " ".join(plain.casefold().replace("-", " ").split())


def _names(region: str) -> set:
    """"Zone 1 (N'Djamena)" can be found as the whole name, "Zone 1" or "N'Djamena"."""
    outside = region.split("(")[0]
    inside = re.findall(r"\(([^)]*)\)", region)
    parts = [p for group in inside for p in re.split(r",|&| and ", group)]
    return {_key(n) for n in [region, outside, *parts] if _key(n)}


BY_COUNTRY: dict = {}
for _row in TABLE.to_dict("records"):
    BY_COUNTRY.setdefault(_row["country"].casefold(), []).append({**_row, "names": _names(_row["region"])})


def in_country(country: str) -> list:
    return [{k: v for k, v in r.items() if k != "names"} for r in BY_COUNTRY.get(country.casefold(), [])]


def find(country: str, area: str):
    """Matches "Town, Region" or a region name. Returns None if unsure."""
    rows = BY_COUNTRY.get(country.casefold(), [])
    parts = [p for p in area.split(",") if p.strip()]
    for part in [area, *reversed(parts)]:
        full = [r for r in rows if _key(r["region"]) == _key(part)]
        found = full or [r for r in rows if _key(part) in r["names"]]
        if len(found) == 1:
            return found[0]
    return None


def counts() -> dict:
    return TABLE.groupby("country").size().to_dict()
