# Hosting the frontend on Vercel

Vercel hosts only the **frontend** (a static React build). The backend API, PostgreSQL database and
ML service are long-running servers and must be hosted somewhere else (see the end of this page).

```
Browser ──► Vercel (frontend, https://<project>.vercel.app)
   │
   └──► Backend API (https://<api-host>/api) ──► PostgreSQL
                                              └─► ML service (private)
```

## 1. Host the backend first

You need the backend's public https address (for example `https://sahana-api.onrender.com`) before
building the frontend, because it is baked into the build.

On the backend set:

| Variable | Value |
| --- | --- |
| `NODE_ENV` | `production` |
| `APP_URL` | your Vercel address, e.g. `https://sahana-medicare.vercel.app` (comma-separate several sites, no trailing `/`) |
| `TRUST_PROXY` | the number of proxies in front of the API on that host (usually `1`), so rate limits see the real client address |
| `JWT_SECRET`, `ML_API_TOKEN`, `DATABASE_URL`, ... | as in `backend/.env.example` |

`APP_URL` is the CORS allow-list: only those sites can call the API from a browser. In production the
server refuses to start if an entry is not a plain `https://host` address.

## 2. Import the repository in Vercel

1. Sign in at https://vercel.com with GitHub and click **Add New… → Project**.
2. Pick the `sahana-medicare` repository (give the Vercel GitHub app access to it if it is not listed).
3. **Root Directory:** click *Edit* and choose `frontend`. (Everything else is read from `frontend/vercel.json`.)
4. **Environment Variables:** add `VITE_API_URL` = the backend address, e.g. `https://sahana-api.onrender.com`
   (https only, no `/api`, no trailing `/`).
5. Click **Deploy**. When it finishes, copy the `https://<project>.vercel.app` address into the backend's
   `APP_URL` and restart the backend.

After changing `VITE_API_URL` you must **redeploy** (Deployments → … → Redeploy), because it is read at build time.

## What `frontend/vercel.json` does

- builds with `npm ci && npm run build` and serves `dist/`
- sends every page address (e.g. `/doctors/12`, `/staff/login`) to `index.html` so page refreshes work
- security headers: HSTS, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`
  (microphone allowed for the voice assistant only on this site), `frame-ancestors 'none'`
- caches the hashed files in `/assets/` for a year, `index.html` is never cached

The full Content-Security-Policy is added to `index.html` at build time (see `vite.config.ts`), with the
backend address from `VITE_API_URL` in `connect-src`, so the page can only talk to its own API.

## Preview deployments

Vercel also builds every pull request at a random `*.vercel.app` address. Those previews can only call the
API if their address is in `APP_URL`; normally test against the production address only.

## Where to host the backend, database and ML service

| Part | Suggested | Notes |
| --- | --- | --- |
| Backend API (`backend/Dockerfile`) | Render web service or Railway | Render free web services sleep after 15 min idle (first request ~30 s+); paid from about $7/month. Railway keeps it awake while credit lasts. |
| PostgreSQL | Neon or Supabase (free tier), or the same host's Postgres | Render free Postgres expires after a limited time, so use Neon/Supabase for a free database that stays. |
| ML service (`ml-service/`) | Same host as the API, as a **private** service | Do not expose it publicly; the API calls it with `ML_API_TOKEN`. |

For the final demo, a paid plan for the API (or a VPS running `docker-compose.yml`) avoids the sleep delay.
