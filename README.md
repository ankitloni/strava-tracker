# RUNNALYZE — Performance Tracker

Full-stack running, HYROX, strength, and nutrition dashboard powered by React, Recharts, and a zero-dependency Node.js backend (Strava OAuth 2.0, Webhooks/SSE push, Gemini nutrition proxy, disk persistence, PWA, and Windows `.exe` packaging).

## Features

- **Overview (`Dashboard.js`)** — Year/month/sport filters, KPIs with period deltas, editable distance goal, Volume Load chart, real HR zones, Easy vs. Tempo pace trend, **Training Load (CTL / ATL / TSB) & ACWR gauge**, **52-week Consistency Heatmap**, **Personal Records**, **Gear & Shoe Mileage tracker**, and **Webhooks / Phone LAN / EXE** panel.
- **Activities (`Activities.js` + `UI.js` + `RouteMap.js`)** — Search, filter, sort, pagination, CSV export, offline **GPS Route Maps** (Strava polyline decoder), **second-by-second Telemetry Streams** (HR, Pace, Elevation, Cadence + true Time-in-Zone), and km split bar chart.
- **Workout Plan (`Timetable.js`)** — Date-stamped (`YYYY-MM-DD`) workout logger synced to `.data/workouts.json` + `localStorage`, progressive overload hints (`Last: 60 kg`), **Progressive Overload chart**, Rest Timer, week switcher, and full history drawer.
- **Race & HYROX Projections (`RacePredictor.js`)** — Real Riegel-formula 5K / 10K / Half / Marathon predictions, training pace zones, detected qualifying efforts, and interactive HYROX simulator.
- **Nutrition (`CalorieTracker.js`)** — Date-scoped calories & macros synced to `.data/app-state.json`, Gemini AI meal parser, searchable Food DB with multipliers, manual entry, and Mifflin-St Jeor target settings.
- **Strava OAuth 2.0 + Webhooks (`server/index.js`)** — Secure server-side token exchange & rotation, `POST /oauth/revoke`, `id_str` 64-bit IDs, configurable `STRAVA_API_BASE_URL` (ready for `https://api-v3.strava.com`), 7-day cache cap, and **live Server-Sent Events (`/api/events`)** push when webhook events arrive.

---

## Run in Development
```powershell
cd C:\Users\A\projectallwork\strava-tracker
npm start
```

## Open on Your Phone (Same Wi-Fi PWA)
1. Build once:
   ```powershell
   npm run build
   ```
2. Run the server (serves both API & built app on `0.0.0.0:4000`):
   ```powershell
   npm run serve:prod
   ```
3. Open the LAN URL printed in your terminal (e.g. `http://192.168.1.x:4000`) on your phone → browser menu → **Add to Home Screen**.

## Desktop App (`.exe`)
**Option A — Instant launcher (no extra installs):**
Double-click `RUNNALYZE.bat` (builds once if needed and opens a frameless Edge/Chrome desktop window).

**Option B — Real standalone Windows `.exe` installer (Electron):**
```powershell
npm install --save-dev electron electron-builder
npm run build:exe
```
Outputs both an NSIS installer (with Desktop shortcut) and a portable `.exe` into `release/`.

## Live Strava Webhooks (Instant Push)
1. Start a free HTTPS tunnel to your running server:
   ```powershell
   cloudflared tunnel --url http://localhost:4000
   ```
2. In RUNNALYZE Overview → **Strava Webhooks & Push**, paste:
   `https://<your-tunnel-url>/api/strava/webhook`
   and click **Register**.
3. Strava validates the handshake automatically; whenever you finish a run, RUNNALYZE pushes an instant SSE event and auto-syncs all open PC & phone windows.

## Upcoming Strava 2027 Switch
On **January 4, 2027** (mandatory **June 1, 2027**), set in `.env`:
```env
STRAVA_API_BASE_URL=https://api-v3.strava.com
```
