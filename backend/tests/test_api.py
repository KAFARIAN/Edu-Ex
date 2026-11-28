from pathlib import Path
import sys
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)

def test_health():
    response = client.get('/api/health')
    assert response.status_code == 200
    assert response.json()['status'] == 'ok'

def test_overview_has_country_profiles():
    response = client.get('/api/overview')
    assert response.status_code == 200
    body = response.json()
    assert body['entities'] > 0
    assert body['scored_entities'] > 0

def test_nigeria_profile():
    response = client.get('/api/countries/Nigeria')
    assert response.status_code == 200
    body = response.json()
    assert body['entity'] == 'Nigeria'
    assert body['learning_adjusted_years'] is not None

def test_forecast_endpoint():
    response = client.get('/api/forecast/Nigeria?indicator=learning_adjusted_years&periods=3')
    assert response.status_code == 200
    assert len(response.json()['forecast']) == 3
