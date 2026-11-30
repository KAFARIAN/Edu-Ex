from test_exchange import X, client
from app import regions


def test_regions_load_and_match():
    assert len(regions.TABLE) > 1700 and len(regions.counts()) > 140
    assert regions.find("Chad", "N'Djamena")["region"] == "Zone 1 (N'Djamena)"
    assert regions.find("Kenya", "Kibera, Nairobi")["region"] == "Nairobi"
    assert regions.find("Ghana", "Tamale") is None


def test_fewer_school_years_means_higher_score():
    ordered = regions.TABLE.sort_values("years")["region_score"].tolist()
    assert ordered == sorted(ordered, reverse=True)


def test_region_changes_credits_and_follows_the_rule():
    data = client.get(f"{X}/regions/India").json()
    first, last = data["regions"][0], data["regions"][-1]
    assert first["multiplier"] > last["multiplier"]
    assert abs(first["score"] - (data["country_score"] + first["region_score"]) / 2) < 0.1
    need = client.get(f"{X}/need/India", params={"area": first["region"]}).json()
    assert need["rates"] == first["rates"]


def test_country_without_score_uses_region_only():
    data = client.get(f"{X}/regions/Somalia").json()
    assert data["regions"]
    if data["country_score"] is None:
        assert data["regions"][0]["score"] == data["regions"][0]["region_score"]
