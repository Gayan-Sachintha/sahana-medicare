"""
Sahana Medicare - OPD wait time prediction service.

Run:  uvicorn app:app --port 8000
"""
import json
import threading

import joblib
import numpy as np
import pandas as pd
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field

from features import FEATURES
from train import META_PATH, MODEL_PATH, train_df

app = FastAPI(title="Sahana Medicare ML", version="1.0")
_lock = threading.Lock()
_model = None
_meta: dict = {}


def load():
    global _model, _meta
    if MODEL_PATH.exists() and META_PATH.exists():
        _model = joblib.load(MODEL_PATH)
        _meta = json.loads(META_PATH.read_text())


load()


class Item(BaseModel):
    patients_ahead: float = Field(ge=0)
    doctors_on_duty: float = Field(ge=1)
    hour: int = Field(ge=0, le=23)
    weekday: int = Field(ge=0, le=6)
    avg_consult_mins: float = Field(gt=0)
    priority: int = Field(0, ge=0, le=2)
    is_holiday: int = Field(0, ge=0, le=1)
    arrivals_last_hour: float = Field(0, ge=0)


class PredictRequest(BaseModel):
    items: list[Item]


class TrainRequest(BaseModel):
    rows: list[dict]


class ForecastRequest(BaseModel):
    weekday: int = Field(ge=0, le=6)
    doctors_on_duty: int = Field(1, ge=1)
    is_holiday: int = 0


@app.get("/health")
def health():
    return {"ok": True, "model_loaded": _model is not None, "version": _meta.get("version"), "algorithm": _meta.get("algorithm"), "mae_minutes": _meta.get("mae_minutes"), "rows": _meta.get("rows")}


@app.get("/model")
def model_info():
    if not _meta:
        raise HTTPException(404, "No model trained yet")
    return {k: v for k, v in _meta.items() if k != "hour_profile"}


@app.post("/predict")
def predict(req: PredictRequest):
    if not req.items:
        return {"predictions": [], "model_version": _meta.get("version")}
    X = pd.DataFrame([i.model_dump() for i in req.items])[FEATURES]
    if _model is None:
        # no model yet: same formula as the backend fallback
        p = X["patients_ahead"] * X["avg_consult_mins"] / X["doctors_on_duty"]
        return {"predictions": [round(float(v), 1) for v in p], "model_version": "formula"}
    with _lock:
        p = _model.predict(X)
    # nobody ahead means no wait
    p = np.where(X["patients_ahead"].to_numpy() <= 0, 0, np.clip(p, 0, None))
    return {"predictions": [round(float(v), 1) for v in p], "model_version": _meta.get("version")}


@app.post("/forecast")
def forecast(req: ForecastRequest):
    """Expected wait for a new patient at each hour of a typical day (for the dashboard)."""
    profile = _meta.get("hour_profile", {})
    rows = []
    for h in range(7, 20):
        prof = profile.get(f"{req.weekday}-{h}")
        if not prof:
            continue
        rows.append({"hour": h, "patients_ahead": prof["patients_ahead"], "doctors_on_duty": req.doctors_on_duty, "weekday": req.weekday,
                     "avg_consult_mins": prof["consult"], "priority": 0, "is_holiday": req.is_holiday, "arrivals_last_hour": prof["arrivals"]})
    if not rows or _model is None:
        return {"hours": []}
    X = pd.DataFrame(rows)[FEATURES]
    with _lock:
        p = _model.predict(X)
    return {"hours": [{"hour": r["hour"], "predicted_wait": round(float(v), 1), "typical_queue": round(r["patients_ahead"], 1)} for r, v in zip(rows, p)]}


@app.post("/train")
def train(req: TrainRequest):
    if len(req.rows) < 50:
        raise HTTPException(400, "Need at least 50 rows")
    try:
        meta = train_df(pd.DataFrame(req.rows))
    except ValueError as e:
        raise HTTPException(400, str(e)) from e
    with _lock:
        load()
    return {k: v for k, v in meta.items() if k != "hour_profile"}
