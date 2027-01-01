# DrySense — Smart Solar Dryer (IoT + App)

Final-year multidisciplinary project: an ESP32-controlled solar dehydrator with
a persistent React Native / web dashboard.

```
esp32/     ESP32 firmware (DHT11, 3 relays, I2C LCD, WiFi)
backend/   Node HTTP API (sessions/auth in-memory, sensor data in MongoDB Atlas)
frontend/  Expo React Native app (Android + web) — DrySense dashboard
ml/        Drying-time prediction model (Random Forest, synthetic dataset)
render.yaml  Render Blueprint for the cloud backend
```

## Cloud deployment (Render)

The **frontend** is already deployed as a Render static site. The **backend**
is a separate Render web service defined in `render.yaml`:

| Item | Value |
|---|---|
| Service name | `drysense-backend-tarun` |
| Public URL | https://drysense-backend-tarun.onrender.com |
| Root directory | `backend` |
| Build / start | `npm install` / `npm start` |
| Health check | `/api/health` |
| Required env var | `MONGO_URL` (MongoDB Atlas connection string) |
| Plan / region | `free` / `singapore` |

### 1. Create the backend service

**Option A — Blueprint (recommended):**

1. Open <https://dashboard.render.com> -> **New -> Blueprint**.
2. Select the GitHub repo `tarun12-12/drysense-workspace` (branch `main`).
3. Render reads `render.yaml` and proposes the `drysense-backend-tarun` service.
4. Enter `MONGO_URL` when asked (copy from local `backend/.env`).
5. Click **Apply** and wait for the deploy to go live (first build ~1-2 min).

**Option B — Manual web service:** New -> Web Service -> same repo, Root
Directory `backend`, Runtime Node, Build `npm install`, Start `npm start`,
Health Check Path `/api/health`, Environment Variable `MONGO_URL`.

### 2. Allow Render to reach MongoDB Atlas

In MongoDB Atlas -> **Network Access**, add `0.0.0.0/0` (demo) or the Render
egress addresses, otherwise `/api/sensor/*` returns 503. Verify:

```powershell
curl https://drysense-backend-tarun.onrender.com/api/health
# {"ok":true,"service":"drysense-backend","mongo":"connected","timestamp":"..."}
```

### 3. Frontend

`frontend/src/api.js` now resolves the backend automatically:

- deployed web build -> `https://drysense-backend-tarun.onrender.com`
- local web dev -> `http://localhost:4000`, cloud as fallback
- phone (Expo Go) -> PC LAN IP, Android emulator, then cloud
- any override -> `EXPO_PUBLIC_API_BASE` env var or Settings tab

Optional: set `EXPO_PUBLIC_API_BASE=https://drysense-backend-tarun.onrender.com`
in the Render static-site environment and redeploy (not required — the cloud
URL is the built-in default). Push to `main` triggers auto-deploy.

### 4. Firmware

Point the sketch's `SERVER_HOST` at the Render URL and use HTTPS
(`WiFiClientSecure` with `setInsecure()` — free Render services only serve
TLS). The committed sketch stays offline/LAN; real WiFi credentials and the
deployed host live only in the local untracked copy. Keep `#include
<WiFiClientSecure.h>` and call `http.begin(tlsClient, url)` when the URL
starts with `https://`. The firmware then pushes DHT11 readings every 10 s
to `/api/sensor/data` and polls `/api/device/command` every 5 s.

### 5. Free-plan notes

- Idle services spin down after ~15 min; next request has a 30-60 s cold
  start. While a drying session is running the ESP32 polls keep it awake.
  For always-on demo readiness, ping `/api/health` every 10 min from a free
  uptime monitor (UptimeRobot / cron-job.org).
- Users and sensor readings live in MongoDB Atlas (`users` and
  `sensor_readings` collections). Drying sessions are still in memory and
  reset on restart.

## Google sign-in, password reset & auth environment

The login/signup pages have **Continue with Google / Sign up with Google** and
**Forgot password?** (emailed 6-digit reset code).

**Google sign-in (required env vars):**

1. Google Cloud Console -> APIs & Services -> Credentials -> Create OAuth
   client ID -> **Web application**. Add authorized JavaScript origins:
   `https://<your-frontend>.onrender.com` (and `http://localhost:8091` for
   local testing).
2. Backend (Render service env): `GOOGLE_CLIENT_ID=<client id>`.
3. Frontend (Render static site env, build-time): `EXPO_PUBLIC_GOOGLE_CLIENT_ID=<same client id>`
   then redeploy the static site so the value is baked into the web build.

**Password reset email (choose one):**

- Resend: `RESEND_API_KEY`, optional `RESEND_FROM` / `MAIL_FROM`.
- SMTP (e.g. Gmail with an App Password): `SMTP_HOST`, `SMTP_PORT` (587),
  `SMTP_USER`, `SMTP_PASS`, optional `MAIL_FROM`.

Without either, the backend replies that reset email is not configured
(`503`). For local development only, `AUTH_DEBUG_CODES=1` returns the reset
code in the API response and the app fills it in automatically (never enable
this on production). See `backend/.env.example`.

## Local development

```powershell
# backend
cd backend
npm install
npm start            # http://localhost:4000 (reads backend/.env)

# frontend (Expo)
cd frontend
npm install
npm start            # press w for web, or scan with Expo Go
```

Copy `backend/.env.example` -> `backend/.env` and fill `MONGO_URL` locally.
Real credentials are never committed.

## Drying-time prediction model (`ml/`)

A Random Forest regressor trained on a reproducible synthetic dataset (750
batches anchored to the preset drying table) predicts drying time from
product, moisture level and chamber conditions (MAE 0.47 h, R² 0.946).
See `ml/README.md` to regenerate, retrain, or plug in real trial data.
