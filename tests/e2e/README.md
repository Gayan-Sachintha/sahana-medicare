# API end-to-end checks

Run against a running API (`http://localhost:4000`) with demo data and `OTP_DEV_ECHO=true`.

| Script | What it checks |
|---|---|
| `flow.mjs` | Patient SMS sign-in, booking, chat, cashier payment, OPD token, doctor and admin pages |
| `chat.mjs` | Sinhala chat: symptoms -> doctor -> guest booking with SMS code |
| `sec.mjs` | Bad input, big requests, forged tokens, role access matrix, SMS code limits, weak passwords, disabled accounts |
| `brute.mjs` | Password guessing is locked after 10 wrong tries (restart the API afterwards to clear it) |
| `cache.mjs` | Free numbers update at once after a booking |
| `load.mjs` | Load test of public pages (`npm i autocannon` first; start the API with `RATE_LIMIT_PER_MIN=1000000`) |

```bash
node tests/e2e/flow.mjs
```
