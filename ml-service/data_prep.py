"""
Cleaning and checking the OPD dataset before training.

The hospital dataset can have different column names. Map them in COLUMN_MAP, or export from the
system (Admin > Queue Prediction > Retrain) which already uses the right names.

Usage:
    python data_prep.py data/raw_opd.csv data/clean_opd.csv
"""
import sys

import numpy as np
import pandas as pd

from features import FEATURES, TARGET

# common alternative names -> our names
COLUMN_MAP = {
    "queue_length": "patients_ahead", "queue_position": "patients_ahead", "position": "patients_ahead",
    "doctors": "doctors_on_duty", "num_doctors": "doctors_on_duty", "counters": "doctors_on_duty",
    "arrival_hour": "hour", "day_of_week": "weekday", "dow": "weekday",
    "avg_service_time": "avg_consult_mins", "service_time": "avg_consult_mins",
    "holiday": "is_holiday", "poya": "is_holiday",
    "waiting_time": "wait_mins", "wait_time": "wait_mins", "wait_minutes": "wait_mins",
}


def derive_from_timestamps(df: pd.DataFrame) -> pd.DataFrame:
    """If the raw data has arrival / consult start times instead of ready features, build the features."""
    if "arrival_time" not in df.columns or "consult_start_time" not in df.columns:
        return df
    df = df.copy()
    df["arrival_time"] = pd.to_datetime(df["arrival_time"], errors="coerce")
    df["consult_start_time"] = pd.to_datetime(df["consult_start_time"], errors="coerce")
    if "consult_end_time" in df.columns:
        df["consult_end_time"] = pd.to_datetime(df["consult_end_time"], errors="coerce")
    df = df.dropna(subset=["arrival_time", "consult_start_time"]).sort_values("arrival_time")
    df["wait_mins"] = (df["consult_start_time"] - df["arrival_time"]).dt.total_seconds() / 60
    df["hour"] = df["arrival_time"].dt.hour
    df["weekday"] = (df["arrival_time"].dt.dayofweek + 1) % 7  # pandas Monday=0 -> our Sunday=0
    day = df["arrival_time"].dt.date
    if "patients_ahead" not in df.columns:
        ahead = []
        for _, g in df.groupby(day):
            arr = g["arrival_time"].to_numpy()
            start = g["consult_start_time"].to_numpy()
            ahead += [int(((arr < a) & (start > a)).sum()) for a in arr]
        df["patients_ahead"] = ahead
    if "arrivals_last_hour" not in df.columns:
        counts = []
        for _, g in df.groupby(day):
            arr = g["arrival_time"].to_numpy()
            counts += [int(((arr <= a) & (arr > a - np.timedelta64(60, "m"))).sum()) for a in arr]
        df["arrivals_last_hour"] = counts
    if "avg_consult_mins" not in df.columns:
        if "consult_end_time" in df.columns:
            dur = (df["consult_end_time"] - df["consult_start_time"]).dt.total_seconds() / 60
            df["avg_consult_mins"] = dur.groupby(day).transform(lambda s: s.rolling(10, min_periods=1).mean().shift(1)).fillna(6)
        else:
            df["avg_consult_mins"] = 6.0
    return df


def clean(df: pd.DataFrame) -> tuple[pd.DataFrame, dict]:
    """Returns the clean data and a report of what was removed."""
    report: dict = {"rows_in": int(len(df))}
    df = df.rename(columns={c: COLUMN_MAP.get(c.strip().lower(), c.strip().lower()) for c in df.columns})
    df = derive_from_timestamps(df)
    for col, default in [("doctors_on_duty", 1), ("priority", 0), ("is_holiday", 0), ("arrivals_last_hour", 0), ("avg_consult_mins", 6.0)]:
        if col not in df.columns:
            df[col] = default
            report.setdefault("filled_missing_columns", []).append(col)
    missing = [c for c in FEATURES + [TARGET] if c not in df.columns]
    if missing:
        raise ValueError(f"Dataset is missing columns: {missing}. Add them or map them in COLUMN_MAP.")
    raw_cols = set(df.columns)
    id_col0 = next((c for c in ("visit_id", "id", "queue_entry_id", "token_id") if c in raw_cols), None)
    if id_col0:
        df = df.drop_duplicates(subset=[id_col0])
    raw_ids = df[id_col0] if id_col0 else pd.Series(dtype=float)
    df = df[FEATURES + [TARGET]].apply(pd.to_numeric, errors="coerce")
    before = len(df)
    df = df.dropna()
    report["dropped_missing"] = before - len(df)
    # exact duplicate visits (only when the export has a visit id; equal feature rows are normal)
    id_col = next((c for c in ("visit_id", "id", "queue_entry_id", "token_id") if c in raw_cols), None)
    report["dropped_duplicates"] = 0
    if id_col:
        report["dropped_duplicates"] = int(raw_ids.duplicated().sum())
    # impossible values
    before = len(df)
    df = df[(df[TARGET] >= 0) & (df[TARGET] <= 300)]
    df = df[(df["patients_ahead"] >= 0) & (df["doctors_on_duty"] >= 1)]
    df = df[df["hour"].between(0, 23) & df["weekday"].between(0, 6)]
    df = df[df["avg_consult_mins"].between(0.5, 60)]
    report["dropped_invalid"] = before - len(df)
    # records that do not make sense: the wait is far away from what the queue size explains
    # (for example a patient who left and came back, or a clock error). Waits are skewed, so a plain
    # IQR rule would wrongly remove real long waits; we compare with the simple queue formula instead.
    before = len(df)
    expected = df["patients_ahead"] * df["avg_consult_mins"] / df["doctors_on_duty"].clip(lower=1)
    df = df[(df[TARGET] - expected).abs() <= 60]
    report["dropped_outliers"] = before - len(df)
    report["rows_out"] = int(len(df))
    report["wait_mins"] = {"mean": round(float(df[TARGET].mean()), 1), "median": round(float(df[TARGET].median()), 1), "max": round(float(df[TARGET].max()), 1)}
    return df.reset_index(drop=True), report


if __name__ == "__main__":
    if len(sys.argv) < 3:
        print(__doc__)
        sys.exit(1)
    raw = pd.read_csv(sys.argv[1])
    out, rep = clean(raw)
    out.to_csv(sys.argv[2], index=False)
    for k, v in rep.items():
        print(f"{k}: {v}")
