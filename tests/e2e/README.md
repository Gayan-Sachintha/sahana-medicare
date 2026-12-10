# API end-to-end checks

Run against a running API (`http://localhost:4000`) with demo data and `OTP_DEV_ECHO=true`.

| Script | What it checks |
|---|---|
| `flow.mjs` | Patient SMS sign-in, booking, chat, cashier payment, OPD token, doctor and admin pages |
| `chat.mjs` | Sinhala chat: symptoms -> doctor -> guest booking with SMS code |
| `sec.mjs` | Bad input, big requests, forged tokens, role access matrix, SMS code limits, weak passwords, disabled accounts |
| `attack.mjs` | Security attacks: password guessing from many addresses, old tokens after a password change, doctor reading other patients' history, unsafe picture links, booking hoarding, forged tokens, other patients' bookings (runs in CI) |
| `tryout.mjs` | Every planned feature: chat and voice in 3 languages, RAG, web/phone/service bookings, refunds, closures, doctor portal, leave, payouts, OPD + ML retrain, revenue, notifications, audit (retrain changes `ml-service/models`; restore with `git checkout ml-service/models`) |
| `brute.mjs` | Password guessing is locked after 10 wrong tries (restart the API afterwards to clear it) |
| `cache.mjs` | Free numbers update at once after a booking |
| `load.mjs` | Load test of public pages (`npm i autocannon` first; start the API with `RATE_LIMIT_PER_MIN=1000000`) |

```bash
node tests/e2e/flow.mjs
```
