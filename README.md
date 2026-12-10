# Sahana Medicare

Hospital channeling and OPD queue system for Sahana Hospital (final year project).

- Patient website in **Sinhala, English and Tamil**: find a doctor, book a channeling or a service, live OPD queue, sign in with an SMS code.
- **AI assistant "Sahana"**: the patient describes the illness, the bot asks short follow-up questions, suggests the right specialty and doctor, shows free numbers and other free days, and books in the chat. Works by text and by **voice**.
- **ML model** that predicts the OPD wait time, with its own dashboard.
- Staff portals: **Admin**, **Doctor**, **Cashier**, **Reception**.
- No online payment. Patients pay at the counter, and the cashier issues the receipt.
- SMS and email notifications.

## Documentation

- [Architecture and database diagrams](docs/architecture.md): system, deployment, ER diagram, booking and queue flows
- [docs/deploy-vercel.md](docs/deploy-vercel.md): host the frontend on Vercel (and where to host the API, database and ML service)
- [docs/deploy-render.md](docs/deploy-render.md): host the API + ML service on Render (free) with a Neon database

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

The API (port 4000) is also published by docker-compose so the tests can reach it; the ML service is internal only.

Staff sign in at `/staff/login`. Patients sign in with their phone number. With `OTP_DEV_ECHO=true` the code is shown on screen and printed in the API log, so no real SMS is needed while testing.

## Settings (`backend/.env`)

| Setting | Meaning |
|---|---|
| `NODE_ENV` | `production` for the real hospital. The API then refuses to start with a weak `JWT_SECRET` and never shows SMS codes on screen. |
| `JWT_SECRET` | Random string, 32+ characters, used to sign sign-in tokens |
| `LLM_PROVIDER` | `auto` (default) uses the Claude API when `ANTHROPIC_API_KEY` is set, otherwise the built-in offline assistant. `anthropic` / `offline` force one. |
| `ANTHROPIC_BASE_URL` | Optional API gateway or proxy for Claude calls |
| `ML_API_TOKEN` | Shared secret between the API and the ML service |
| `BACKUP_DIR` | Where backups are kept, so the admin page can show them |
| `LLM_MODEL` | Claude model id, default `claude-opus-5-5` |
| `SMS_PROVIDER` | `console` prints SMS to the log. `notifylk` sends real SMS through Notify.lk. |
| `SMTP_*` | Email server. Leave `SMTP_HOST` empty to print emails to the log. |
| `ML_SERVICE_URL` | Address of the ML service. If it is down, the API falls back to a simple formula. |
| `TZ_NAME` | Hospital time zone, default `Asia/Colombo` |

## AI assistant (Claude API)

Text chat and voice booking use the same "brain" (`backend/src/services/chatbot/` and `services/llm/anthropic.ts`).

- **Claude with tools.** Claude never invents doctors, times or prices. It calls tools that read the database: find doctors by specialty, free days, propose a booking, OPD queue, the patient's bookings, hand over to staff.
- **RAG.** Hospital documents (Admin > AI chatbot > Knowledge base) are split into passages and ranked with BM25, which works for Sinhala, Tamil and English. The best passages are attached to every patient message, and Claude can also search again with the `search_hospital_info` tool.
- **Voice mode.** When the patient talks to "Sahana", Claude is told the answer will be read aloud, so it replies in 1-2 short spoken sentences. Speech to text and text to speech run in the browser (Web Speech API, `si-LK`, `ta-LK`, `en-US`).
- **Safety.** Danger signs (chest pain, breathing trouble, fainting, and so on) are caught by a keyword filter before the AI, and the reply always starts with the Emergency Unit / 1990 Suwa Seriya advice. The bot never diagnoses or suggests medicines.
- **Cost and speed.** The fixed instructions, specialty list and tool definitions are cached by the Claude API (prompt caching), so follow-up messages cost less and answer faster. Token usage is printed in the API log (`[claude] in=... cache_read=...`).
- **Never stuck.** If Claude cannot be reached (no internet, quota, timeout of 30 s with 2 retries), that message is answered by the offline assistant and the patient can still book.

## Security

- Staff passwords: bcrypt hashed; at least 8 characters with a letter and a number. Patients sign in with a one-time SMS code (6 digits, stored hashed, 5 minutes, 5 tries).
- Sign-in tokens: JWT (HS256 only, 12 hours). A disabled staff account or a changed role stops working within a minute, even with an old token.
- Role checks on every API area: Admin, Doctor (own patients and payouts only), Cashier (own collections only), Reception, Patient (own bookings only). Tested with a role matrix (`tests/e2e/sec.mjs`).
- Rate limits: whole API 300 requests/minute per IP; wrong sign-ins 10 per 15 minutes per account and IP; SMS codes 5 per 10 minutes per IP and 4 per 15 minutes per phone number; chat 30 messages/minute.
- Every input is checked with zod schemas. The database is only reached through Prisma (no string-built SQL).
- HTTP headers: Helmet on the API; Content-Security-Policy, X-Frame-Options and others on the web server (`frontend/nginx.conf`). Requests over 200 KB are refused.
- Audit log of every change by staff (old and new values, password hashes removed).
- The ML service is not published outside Docker and needs `ML_API_TOKEN`.
- Secrets live in `.env`, which is not committed.
- Rate limits use the real client address: `X-Forwarded-For` is only believed from proxies on a private network (`TRUST_PROXY`, default `loopback, linklocal, uniquelocal`), so a fake header cannot get around them. Password guessing is also limited per account from any address (30 wrong tries per hour, `LOGIN_ACCOUNT_LIMIT`).
- Changing a password (or an admin reset) signs that person out on every other device: older tokens are refused.
- A doctor sees medical history only for patients who booked or queued with them, on every route.
- Picture links must be `http(s)`, so a `javascript:` or `data:` link can never be stored.
- One patient can hold at most 6 upcoming online bookings (`MAX_ACTIVE_ONLINE_BOOKINGS`), so nobody can take all of a doctor's numbers. Staff phone and walk-in bookings are not limited.
- With `NODE_ENV=production` the API refuses to start without a strong `JWT_SECRET` and a real `ML_API_TOKEN`, and warns about the default database password. Set `POSTGRES_PASSWORD` and `ML_API_TOKEN` in a `.env` file next to `docker-compose.yml`.
- docker-compose publishes the API only on `127.0.0.1`; everyone else goes through the web server.
- Backup files are readable by their owner only.
- Attack tests: `tests/e2e/attack.mjs` (runs in CI) and `tests/e2e/sec.mjs`.

## Performance

- Database indexes on the columns used by the busy screens (sessions by doctor and date, appointments by session and status, payments by cashier and day, queue by session and status, and others).
- The doctor list and home page are cached for 15 seconds, and many requests at the same moment share one database query. A booking or any staff change clears the cache, so free numbers are always right.
- Hospital settings are cached for 30 seconds. API responses are gzip compressed. The web app is split into one file per page, and nginx caches those files for a year.
- Load test (20 users at once, laptop, `tests/e2e/load.mjs`):

| Page | Before | After |
|---|---|---|
| Home page data | 48 requests/s, p99 1019 ms | 822 requests/s, p99 71 ms |
| Doctor list | 54 requests/s, p99 1033 ms | 1356 requests/s, p99 34 ms |
| Doctor availability | 426 requests/s | 442 requests/s |
| Live OPD queue | 1106 requests/s | 1050 requests/s |

## Error handling

- API: one error handler turns every error into a clear JSON message (bad JSON 400, too large 413, duplicate 409, record in use 409, database down 503). Unknown errors return a request id that matches the line in the log (`X-Request-Id`).
- The server shuts down cleanly (finishes open requests, closes the database) and logs any unexpected crash. Docker restarts it.
- `GET /api/health/ready` checks the database and the ML service.
- ML service down: the queue falls back to the simple formula and tries again after 30 seconds. A damaged model file does not crash the service.
- Web app: a page crash shows "Something went wrong" with a reload button instead of a blank screen; no internet shows a bar at the top; requests time out after 20 s (70 s for chat) with a message in the patient's language; failed loads are retried for network and server errors only.

## Backups

The `backup` service in docker-compose makes a full database dump every night at 2:00 AM (Sri Lanka time), checks that it can be read back, and keeps 14 daily, 8 weekly and 12 monthly copies. Admin > Settings > Backups shows the list and warns when the last backup is older than a day.

```bash
# backup now
docker compose run --rm backup sh /ops/backup.sh
# test a restore into a separate database (safe)
docker compose run --rm backup sh /ops/restore.sh /backups/daily/<file>.dump
# restore over the live database (stop the api first)
docker compose stop api
docker compose run --rm backup sh /ops/restore.sh /backups/daily/<file>.dump sahana
```

Without Docker, run `ops/backup/backup.sh` from cron with the `PG*` variables and `BACKUP_DIR` set. Keep a copy off this computer too (set `BACKUP_COPY_CMD`, for example with rclone to Google Drive): a backup on the same disk is lost if the disk fails.

## Before going live

1. In `backend/.env`: `NODE_ENV=production`, a new `JWT_SECRET`, `SMS_PROVIDER=notifylk` with the Notify.lk keys, SMTP settings, `ANTHROPIC_API_KEY`.
2. Set `ML_API_TOKEN` and change the database password in `docker-compose.yml`.
3. Change every demo password, or start from an empty database.
4. Put the site behind HTTPS (for example Caddy or Cloudflare in front of port 8080).
5. Set `BACKUP_COPY_CMD` for an off-site copy and try one restore.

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

Every pull request runs all of these on GitHub Actions (`.github/workflows/ci.yml`).

| What | Command | Count |
|---|---|---|
| Backend unit tests (phone numbers, dates, fee split, danger signs, language detection, RAG) + type check | `cd backend && npm test && npm run typecheck` | 8 |
| Frontend unit tests (components, SMS sign-in, API errors, Sinhala/Tamil translations complete) | `cd frontend && npm test` | 23 |
| ML service tests (token, predictions, bad input) | `cd ml-service && pip install -r requirements-dev.txt && pytest -q` | 6 |
| Browser end-to-end (Playwright): every page for every role, language switch, booking, AI chat booking, cashier payment, access control, mobile layout | `cd frontend && npx playwright test` | 15 |
| API scripts (security matrix, load test) | see `tests/e2e/README.md` | |

The browser tests need the API (`OTP_DEV_ECHO=true OTP_IP_LIMIT=1000`) and the web app running with demo data.
