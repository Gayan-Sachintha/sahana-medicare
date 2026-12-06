"""
Makes a realistic synthetic OPD dataset (a queue simulation) so the model can be built and tested
before the hospital dataset is cleaned. Replace it with the real data for the final results.

Usage: python generate_synthetic.py data/synthetic_opd.csv 120
"""
import sys

import numpy as np
import pandas as pd

rng = np.random.default_rng(7)


def simulate_day(weekday: int, holiday: int, shift: str):
    start, end = (7 * 60, 12 * 60 + 30) if shift == "morning" else (16 * 60, 20 * 60)
    peak = 9 * 60 if shift == "morning" else 18 * 60
    doctors = int(rng.choice([1, 2, 2, 3])) if shift == "morning" else int(rng.choice([1, 1, 2]))
    base = 46 if shift == "morning" else 26
    base *= 1.25 if weekday in (1, 5) else 0.6 if weekday == 0 else 1.0
    base *= 0.7 if holiday else 1.0
    n = max(8, int(rng.normal(base, 6)))
    arrivals = np.sort(np.clip(rng.normal(peak, 55, n), start, end - 20))
    servers = np.full(doctors, start + 15.0)
    consult_hist: list[float] = []
    rows = []
    starts = []
    for a in arrivals:
        prio = int(rng.choice([0, 1, 2], p=[0.9, 0.08, 0.02]))
        i = int(np.argmin(servers))
        begin = max(a, servers[i])
        if prio == 2:
            begin = max(a, servers[i] - 0)  # emergencies jump the queue in practice; keep simple
        service = max(2.0, rng.normal(6.5, 2.2))
        servers[i] = begin + service
        ahead = int(sum(1 for s, aa in zip(starts, arrivals[: len(starts)]) if aa < a and s > a))
        recent = consult_hist[-10:]
        rows.append({
            "patients_ahead": ahead, "doctors_on_duty": doctors, "hour": int(a // 60), "weekday": weekday,
            "avg_consult_mins": round(float(np.mean(recent)) if len(recent) >= 3 else 6.0, 2), "priority": prio,
            "is_holiday": holiday, "arrivals_last_hour": int(((arrivals <= a) & (arrivals > a - 60)).sum()),
            "wait_mins": round(begin - a + rng.normal(0, 1.5), 1),
        })
        starts.append(begin)
        consult_hist.append(service)
    return rows


def main(path: str, days: int):
    rows = []
    for d in range(days):
        weekday = d % 7
        holiday = int(rng.random() < 0.04)
        for shift in ("morning", "evening"):
            rows += simulate_day(weekday, holiday, shift)
    df = pd.DataFrame(rows)
    df["wait_mins"] = df["wait_mins"].clip(lower=0)
    # add a little dirt like a real export: missing values and impossible rows (data_prep removes them)
    dirty = df.sample(frac=0.01, random_state=1).index
    df.loc[dirty, "avg_consult_mins"] = np.nan
    df.loc[df.sample(n=5, random_state=2).index, "wait_mins"] = -3
    df.to_csv(path, index=False)
    print(f"Wrote {len(df)} rows to {path}")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "data/synthetic_opd.csv", int(sys.argv[2]) if len(sys.argv) > 2 else 120)
