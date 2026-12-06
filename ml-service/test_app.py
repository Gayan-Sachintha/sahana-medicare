"""Tests for the ML service. Run: pytest -q"""
import os

os.environ.setdefault("ML_API_TOKEN", "test-token")

from fastapi.testclient import TestClient  # noqa: E402

import app as ml  # noqa: E402

ml.API_TOKEN = "test-token"
client = TestClient(ml.app)
H = {"x-ml-token": "test-token"}
ITEM = {"patients_ahead": 8, "doctors_on_duty": 2, "hour": 9, "weekday": 1, "avg_consult_mins": 6, "priority": 0, "is_holiday": 0, "arrivals_last_hour": 10}


def test_health_is_open():
    r = client.get("/health")
    assert r.status_code == 200 and r.json()["ok"] is True


def test_predict_needs_token():
    assert client.post("/predict", json={"items": [ITEM]}).status_code == 401


def test_predict_returns_sensible_minutes():
    r = client.post("/predict", headers=H, json={"items": [ITEM, {**ITEM, "patients_ahead": 0}]})
    assert r.status_code == 200
    p = r.json()["predictions"]
    assert len(p) == 2
    assert 0 < p[0] < 240
    assert p[1] == 0  # nobody ahead means no wait


def test_more_people_ahead_means_longer_wait():
    r = client.post("/predict", headers=H, json={"items": [{**ITEM, "patients_ahead": 2}, {**ITEM, "patients_ahead": 30}]})
    a, b = r.json()["predictions"]
    assert b > a


def test_bad_input_is_rejected():
    r = client.post("/predict", headers=H, json={"items": [{**ITEM, "hour": 30}]})
    assert r.status_code == 422


def test_train_needs_enough_rows():
    r = client.post("/train", headers=H, json={"rows": [{}] * 10})
    assert r.status_code == 400
