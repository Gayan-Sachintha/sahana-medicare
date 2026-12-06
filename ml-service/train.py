"""
Train the OPD wait-time model.

Compares three approaches on a held-out test set and keeps the best:
  1. Baseline formula: patients_ahead x avg_consult_mins / doctors_on_duty (what the hospital does by hand)
  2. Random forest regressor
  3. Gradient boosting regressor
Metrics: MAE (minutes), RMSE, R2 and "within 10 minutes" accuracy.

Usage:
    python train.py data/synthetic_opd.csv
"""
import json
import sys
from datetime import datetime, timezone
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import GradientBoostingRegressor, RandomForestRegressor
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from sklearn.model_selection import KFold, cross_val_score, train_test_split

from data_prep import clean
from features import FEATURES, TARGET

MODEL_DIR = Path(__file__).parent / "models"
MODEL_PATH = MODEL_DIR / "wait_model.joblib"
META_PATH = MODEL_DIR / "wait_model.json"


def baseline(X: pd.DataFrame) -> np.ndarray:
    return (X["patients_ahead"] * X["avg_consult_mins"] / X["doctors_on_duty"].clip(lower=1)).to_numpy()


def scores(y, p) -> dict:
    err = np.abs(np.asarray(y) - np.asarray(p))
    return {
        "mae": round(float(mean_absolute_error(y, p)), 2),
        "rmse": round(float(np.sqrt(mean_squared_error(y, p))), 2),
        "r2": round(float(r2_score(y, p)), 3),
        "within_10_min": round(float((err <= 10).mean()) * 100, 1),
    }


def hour_profile(df: pd.DataFrame) -> dict:
    """Typical queue at each weekday/hour, used for the 'expected peak' forecast."""
    g = df.groupby(["weekday", "hour"]).agg(patients_ahead=("patients_ahead", "mean"), arrivals=("arrivals_last_hour", "mean"), consult=("avg_consult_mins", "mean"))
    return {f"{int(w)}-{int(h)}": {k: round(float(v), 2) for k, v in row.items()} for (w, h), row in g.iterrows()}


def train_df(raw: pd.DataFrame, version: str | None = None) -> dict:
    df, report = clean(raw)
    if len(df) < 50:
        raise ValueError(f"Need at least 50 clean rows, got {len(df)}")
    X, y = df[FEATURES], df[TARGET]
    X_tr, X_te, y_tr, y_te = train_test_split(X, y, test_size=0.2, random_state=42)

    candidates = {
        "Random forest regressor": RandomForestRegressor(n_estimators=200, min_samples_leaf=3, random_state=42, n_jobs=-1),
        "Gradient boosting regressor": GradientBoostingRegressor(n_estimators=300, learning_rate=0.05, max_depth=4, subsample=0.9, random_state=42),
    }
    results = {"Baseline formula": scores(y_te, baseline(X_te))}
    fitted = {}
    for name, model in candidates.items():
        model.fit(X_tr, y_tr)
        results[name] = scores(y_te, model.predict(X_te))
        cv = cross_val_score(model, X, y, cv=KFold(5, shuffle=True, random_state=1), scoring="neg_mean_absolute_error")
        results[name]["cv_mae"] = round(float(-cv.mean()), 2)
        fitted[name] = model

    best_name = min(fitted, key=lambda n: results[n]["mae"])
    best = fitted[best_name]
    best.fit(X, y)  # final model on all data
    importances = dict(sorted(zip(FEATURES, [round(float(v), 3) for v in best.feature_importances_]), key=lambda kv: -kv[1]))

    MODEL_DIR.mkdir(exist_ok=True)
    version = version or "v" + datetime.now(timezone.utc).strftime("%Y%m%d.%H%M")
    joblib.dump(best, MODEL_PATH)
    meta = {
        "model_name": "opd-wait-time", "version": version, "algorithm": best_name, "mae_minutes": results[best_name]["mae"],
        "trained_at": datetime.now(timezone.utc).isoformat(), "rows": int(len(df)), "features": FEATURES,
        "metrics": {"test": results, "data_cleaning": report, "feature_importance": importances},
        "hour_profile": hour_profile(df),
    }
    META_PATH.write_text(json.dumps(meta, indent=2))
    return meta


if __name__ == "__main__":
    path = sys.argv[1] if len(sys.argv) > 1 else "data/synthetic_opd.csv"
    m = train_df(pd.read_csv(path))
    print(f"Saved {m['algorithm']} {m['version']} trained on {m['rows']} rows")
    print("Data cleaning:", json.dumps(m["metrics"]["data_cleaning"]))
    for name, s in m["metrics"]["test"].items():
        print(f"  {name:30s} MAE {s['mae']:5.2f}  RMSE {s['rmse']:5.2f}  R2 {s['r2']:.3f}  within 10 min {s['within_10_min']}%")
    print("Feature importance:", m["metrics"]["feature_importance"])
