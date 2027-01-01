# DrySense backend

Node HTTP API for the DrySense prototype. Drying sessions/auth stay in-memory, while
DHT11 sensor data pushed by the ESP32 is persisted to MongoDB Atlas via `MONGO_URL`
(loaded from `backend/.env`, see `.env.example`).

## Run

```powershell
cd backend
npm install
npm start        # loads .env, connects MongoDB, listens on :4000
```

Set `PORT` to use another port.

## Endpoints

### Core (in-memory)

- `GET /api/health`
- `GET /api/options`
- `POST /api/analyze`
- `POST /api/auth/signup` · `POST /api/auth/login`
- `GET /api/sessions` · `POST /api/sessions`
- `GET /api/sessions/:id` · `PATCH /api/sessions/:id`
- `POST /api/sessions/:id/readings` with temperature, humidity numbers

### Sensor data (MongoDB, from the ESP32)

The ESP32 pushes one reading every few seconds; each is stored in the
`sensor_readings` collection:

```json
{ "deviceId": "esp32-01", "temperature": 28.6, "humidity": 68.3, "recordedAt": "2026-10-24T02:11:47.523Z" }
```

- `POST /api/sensor/data` — body `{ temperature, humidity, deviceId?, recordedAt? }`
- `GET /api/sensor/data?deviceId=&limit=&since=` — newest-first-fetch, returned
  oldest→newest so it can be graphed directly (default limit 200, max 1000)
- `GET /api/sensor/latest?deviceId=` — latest reading plus `online` status
  (online = last reading ≤ 45 s old)
- `GET /api/sensor/devices` — distinct device ids with counts and lastSeen

Sensor endpoints return `503` while the database is not connected.

### Device command

- `GET /api/device/command` — the ESP32 polls this every 5 s and runs its
  drying-control loop **only while a session is active**:
  `{ "running": true, "sessionId": "...", "product": "Coconut", "estimatedHours": 12 }`
  → Start button (`POST /api/sessions`) sets it running; Stop button
  (`PATCH /api/sessions/:id`, status `stopped`) turns everything off. A failed
  poll never flips the device's local running state.

## Deploy on Render

The repo root has a Render Blueprint (`render.yaml`) defining one free web
service, **`drysense-backend-tarun`** (`rootDir: backend`, region `singapore`):

| Setting | Value |
|---|---|
| Runtime | Node (`node >= 18`) |
| Build command | `npm install` |
| Start command | `npm start` |
| Health check path | `/api/health` |
| Env var | `MONGO_URL` = your MongoDB Atlas connection string |

1. In the Render Dashboard choose **New -> Blueprint**, pick this repo, Apply.
2. When prompted, paste `MONGO_URL` (same value as local `backend/.env`).
3. In MongoDB Atlas -> Network Access allow Render (`0.0.0.0/0` for a demo).
4. Verify: `https://drysense-backend-tarun.onrender.com/api/health` returns
   `{ "ok": true, ..., "mongo": "connected" }`. `GET /` lists the endpoints.

Notes for the free plan:

- The service sleeps after ~15 min idle; the next request can take 30-60 s.
  ESP32 polling keeps it awake while a session is running; a free uptime
  monitor (e.g. cron-job.org / UptimeRobot) pinging `/api/health` every
  10 min keeps it warm.
- Users (`users` collection) and sensor readings are persisted in MongoDB. If
  MongoDB is unavailable, auth falls back to an in-memory admin account.
  Drying sessions are still in memory and reset when the instance restarts.
- Auth endpoints: `POST /api/auth/signup`, `POST /api/auth/login`,
  `POST /api/auth/google` (Google OAuth access/ID token), and
  `POST /api/auth/forgot-password` + `POST /api/auth/reset-password`
  (emailed 6-digit code, 15 min expiry).
- Auth env vars (all optional, set on the Render service):
  - `GOOGLE_CLIENT_ID` — OAuth Web client ID used to verify Google tokens
    (frontend static site also needs `EXPO_PUBLIC_GOOGLE_CLIENT_ID` with the
    same value at build time).
  - Password reset email: `RESEND_API_KEY` (+ `RESEND_FROM`/`MAIL_FROM`) **or**
    `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`,
    `MAIL_FROM`.
  - `AUTH_DEBUG_CODES=1` — local development only; returns reset codes in the
    API response instead of emailing them.

## Firmware (ESP32) with the cloud backend

The deployed API is HTTPS only, so the sketch must use `WiFiClientSecure`
for `https://drysense-backend-tarun.onrender.com` (branch on the URL prefix
in `pollCommand()` / `postReading()`; `client.setInsecure()` is fine for a
prototype). The local sketch with real WiFi credentials is intentionally not
committed to this public repo — keep `SERVER_HOST` / `WIFI_PASSWORD` in a
local-only copy or build flag. Local LAN mode (`http://<PC-LAN-IP>:4000`) is
still supported by the same sketch when the URL starts with `http://`.
