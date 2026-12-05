# Sahana Medicare

Hospital channeling and OPD queue system for Sahana Hospital (final year project).

- Patient website in **Sinhala, English and Tamil**: find a doctor, book a channeling or a service, live OPD queue, sign in with an SMS code.
- **AI assistant "Sahana"**: the patient describes the illness, the bot asks short follow-up questions, suggests the right specialty and doctor, shows free numbers and other free days, and books in the chat. Works by text and by **voice**.
- **ML model** that predicts the OPD wait time, with its own dashboard.
- Staff portals: **Admin**, **Doctor**, **Cashier**, **Reception**.
- No online payment. Patients pay at the counter, and the cashier issues the receipt.
- SMS and email notifications.

## Project structure

| Folder | What it is | Tech |
|---|---|---|
| `frontend/` | Patient website and staff portals | React 19, Vite, Tailwind CSS 4, TanStack Query, i18next |
| `backend/` | REST API, chatbot, notifications, scheduled jobs | Node.js 22, Express 5, TypeScript, Prisma, PostgreSQL |
| `ml-service/` | Wait-time prediction model | Python 3.13, FastAPI, scikit-learn |

## Run with Docker (easiest)

```bash
cp backend/.env.example backend/.env      # edit if needed
docker compose up --build
```

Open http://localhost:8080. On the first run the database is filled with demo data.

## Run without Docker (for development)

You need Node.js 22+, Python 3.11+ and PostgreSQL 14+.

```bash
# 1. Database
createdb sahana            # or create it in pgAdmin

# 2. ML service  (http://localhost:8000)
cd ml-service
python -m venv .venv && source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -r requirements.txt
python train.py data/synthetic_opd.csv              # trains and saves models/wait_model.joblib
uvicorn app:app --port 8000

# 3. Backend  (http://localhost:4000)
cd backend
cp .env.example .env        # set DATABASE_URL to your Postgres
npm install
npm run db:push             # create tables
npm run db:seed             # demo data (WARNING: clears all tables)
npm run dev

# 4. Frontend  (http://localhost:5173)
cd frontend
npm install
npm run dev
```

## Demo accounts

| Role | Login | Password |
|---|---|---|
| Admin | admin@sahanahospital.lk | Admin@123 |
| Reception | reception@sahanahospital.lk | Reception@123 |
| Cashier | cashier@sahanahospital.lk | Cashier@123 |
| Doctor | doctor@sahanahospital.lk | Doctor@123 |
| Patient | phone 0771234567 | SMS code |

Staff sign in at `/staff/login`. Patients sign in with their phone number. With `OTP_DEV_ECHO=true` the code is shown on screen and printed in the API log, so no real SMS is needed while testing.

## Settings (`backend/.env`)

| Setting | Meaning |
|---|---|
| `LLM_PROVIDER` | `anthropic` uses the Claude API (set `ANTHROPIC_API_KEY`). `offline` uses the built-in rule-based assistant, so the bot works without an API key. |
| `LLM_MODEL` | Claude model id, default `claude-opus-5-5` |
| `SMS_PROVIDER` | `console` prints SMS to the log. `notifylk` sends real SMS through Notify.lk. |
| `SMTP_*` | Email server. Leave `SMTP_HOST` empty to print emails to the log. |
| `ML_SERVICE_URL` | Address of the ML service. If it is down, the API falls back to a simple formula. |
| `TZ_NAME` | Hospital time zone, default `Asia/Colombo` |

## The ML model

`ml-service/train.py` compares three methods on a held-out test set and keeps the best one:

1. The baseline formula used by hand: patients ahead × average consultation time ÷ doctors on duty
2. Random forest
3. Gradient boosting

It reports MAE, RMSE, R² and the share of predictions within 10 minutes. The admin ML dashboard shows these numbers and can retrain the model.

The current model is trained on **synthetic data** (`generate_synthetic.py`). To use the hospital's real OPD records:

```bash
python data_prep.py raw_opd_export.csv data/opd_clean.csv   # clean and validate
python train.py data/opd_clean.csv
```

## Tests

```bash
cd backend && npm run typecheck
cd frontend && npm run build && npm run lint
```
