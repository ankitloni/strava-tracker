# RUNNALYZE — Complete Project Guide

**RUNNALYZE** is a personal, full-stack athletic performance dashboard built for running, HYROX, gym strength training, nutrition tracking, and AI-assisted coaching. It connects to **Strava (OAuth 2.0 + REST API v3 + Webhooks)**, **Google Gemini (`gemini-3.6-flash` Interactions API)**, and **Supabase PostgreSQL**, and runs locally, as a **Windows `.exe`**, or **24/7 in the cloud on Render** as an installable **iPhone/Android PWA**.

---

## 1. High-Level Architecture

```mermaid
flowchart LR
  subgraph Client["Frontend (React 18 + Recharts · PWA)"]
    UI["6 Tabs: Overview · Activities · Workout · Projections · Nutrition · Me (Coach)"]
    Ctx["StravaContext (OAuth + SSE live push + shared cache)"]
    LS[("localStorage (7-day Strava TTL + fast mirror)")]
  end

  subgraph Server["Backend Proxy (Node.js · zero runtime deps · server/index.js)"]
    API["REST API + SSE (/api/events) + Static build/ server"]
    Auth["Optional APP_PASSCODE (30d HMAC HttpOnly cookie)"]
    SupaClient["server/supabase.js (PostgREST client)"]
  end

  subgraph External["External Services"]
    Strava["Strava OAuth 2.0 + API v3 + Webhooks"]
    Gemini["Gemini Interactions API (Coach + Auto Critic + Meal Parser)"]
    Supa[("Supabase PostgreSQL (RLS enabled)")]
  end

  Disk[(".data/*.json (Local offline mirror)")]

  UI <--> Ctx
  Ctx <--> LS
  Ctx <-->|"REST + SSE"| API
  API --- Auth
  API <-->|"OAuth + Bearer + /oauth/revoke"| Strava
  API <-->|"x-goog-api-key + failover"| Gemini
  API <--> SupaClient
  SupaClient <-->|"service_role key"| Supa
  API <--> Disk
```

### Core Design Principles
* **Zero secrets in the browser:** `STRAVA_CLIENT_SECRET`, Strava tokens, `GEMINI_API_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` live **strictly on the server**.
* **Zero extra backend npm dependencies:** `server/index.js`, `server/env.js`, and `server/supabase.js` use only Node's built-in `http`, `fs`, `path`, `crypto`, `os`, and `fetch` (Node 18+; tested on Node 22/24).
* **Dual persistence:** Cloud **Supabase PostgreSQL** is the primary store when configured, mirrored to local **`.data/*.json`** files so the app works even offline.
* **Strava policy compliance:** Cached Strava activities/details/streams enforce a **strict 7-day TTL cap**. Strava training data is only sent to Gemini when you explicitly turn **`Training Data ON`** in the `Me` tab (with clear policy transparency).
* **2027 Strava-ready:** Uses `Authorization: Bearer` headers, `id_str` 64-bit safe IDs, the new **`POST /oauth/revoke`** disconnect endpoint (HTTP Basic Auth), and a configurable **`STRAVA_API_BASE_URL`** for the upcoming `https://api-v3.strava.com` migration.

---

## 2. Project File Map

```text
strava-tracker/
├── server/
│   ├── index.js              # Full backend server: Strava OAuth/proxy/webhooks/SSE,
│   │                         # Gemini Coach+Critic+Meal APIs, workouts/state APIs,
│   │                         # optional APP_PASSCODE auth, and static build/ serving
│   ├── supabase.js           # Zero-dependency Supabase PostgREST client (auto-normalizes dashboard URLs)
│   └── env.js                # Minimal .env loader (never overrides process.env)
├── scripts/
│   └── dev.js                # Starts Node server (:4000) + React dev server (:3000) together
├── electron/
│   └── main.js               # Windows desktop wrapper (boots embedded server + native window)
├── supabase/
│   └── schema.sql            # One-shot Postgres schema, RLS policies & service_role grants
├── public/
│   ├── index.html            # Dark theme shell, Google Fonts, PWA & iOS Safari viewport meta
│   ├── manifest.json         # Installable PWA manifest
│   ├── service-worker.js     # Static-shell caching only (never caches /api/*)
│   └── icon.svg              # Vector app icon
├── src/
│   ├── index.js              # React entry point + production service worker registration
│   ├── App.js                # App shell: desktop sidebar, mobile topbar & 6-tab bottom bar
│   ├── styles/
│   │   ├── theme.js          # Modern Athletic Dark color, font, radius & shadow tokens
│   │   └── global.css        # Fluid clamp() spacing, safe-area insets, iOS overflow/zoom fixes
│   ├── context/
│   │   └── StravaContext.js  # Unified Strava status, OAuth redirect handling, shared fetch,
│   │                         # SSE webhook listener, detail/stream loaders, athlete zones & gear
│   ├── data/
│   │   ├── stravaAPI.js      # Proxy-backed Strava client, canonical normalizeActivity(),
│   │   │                     # pace/weekly builders, HR zones, Riegel & best-effort helpers
│   │   ├── analytics.js      # Polyline decoder, CTL/ATL/TSB/ACWR, Morning Distance Allowance,
│   │   │                     # 52-week heatmap, gear mileage, PRs & stream downsampling
│   │   ├── geminiAPI.js      # Client helpers for meal parser, Coach+Critic chat & reset
│   │   ├── storage.js        # localStorage helpers + 7-day TTL wrapper (saveWithTTL/loadWithTTL)
│   │   ├── foods.js          # Built-in Indian & international FOOD_DB + Mifflin-St Jeor calculator
│   │   ├── activities.js     # Legacy mock data (unused)
│   │   └── timetable.js      # Legacy template (unused)
│   ├── services/
│   │   └── strava.js         # Compatibility re-export shim pointing to src/data/stravaAPI.js
│   └── components/
│       ├── Icons.js          # Minimal inline SVG icon set
│       ├── UI.js             # Card, StatCard, Tag, ProgressBar, FilterPills, EmptyState,
│       │                     # CustomTooltip, and ActivityModal (map + streams + splits)
│       ├── PasscodeGate.js   # Passcode unlock screen (active only when APP_PASSCODE is set)
│       ├── StravaStatusBar.js# Live connection badge, athlete/PRO badge, quota, Sync/Disconnect
│       ├── RouteMap.js       # Offline pure-SVG GPS route renderer (cosine-lat projection)
│       ├── AnalyticsWidgets.js # TrainingLoadPanel, ConsistencyHeatmap, GearMileagePanel,
│       │                       # PersonalRecordsPanel & ConnectivityPanel (Webhooks/LAN/EXE)
│       ├── Dashboard.js      # Tab 1: Overview
│       ├── Activities.js     # Tab 2: Activity log (search, filter, sort, paginate, CSV export)
│       ├── Timetable.js      # Tab 3: Date-stamped gym logger + Rest Timer + Progressive Overload
│       ├── RacePredictor.js  # Tab 4: Real Riegel race predictor + HYROX simulator
│       ├── CalorieTracker.js # Tab 5: Date-scoped Nutrition & macro tracker
│       └── CoachTab.js       # Tab 6: Me · AI Sports Coach + Smart Auto Critic
├── RUNNALYZE.bat             # Double-click Windows desktop launcher (frameless Edge/Chrome window)
├── render.yaml               # Render Blueprint for free 24/7 cloud hosting
├── Dockerfile                # Multi-stage Docker build (for Fly.io / Railway / Render Docker)
├── .dockerignore             # Docker build exclusions
├── .env.example              # Safe documented environment variable template
└── package.json              # Scripts + electron-builder Windows EXE config
```

---

## 3. All 6 Application Tabs

### 1. Overview (`Dashboard.js`)
* **Today's Recommended Distance (Morning Prescription):** Full-width hero KPI calculated strictly from days *before* today — combines **weekday volume pattern**, **ACWR guardrail**, **Form (`TSB = CTL - ATL`)**, and **back-to-back long-run fatigue check**. Displays ideal km, ideal range, hard safety ceiling (`max safe cap`), effort badge (`Rest Day`, `Easy Z2 Only`, `Steady / Quality OK`, `Long Run Z2`, etc.), **Done Today**, **Left Today**, and **Yesterday**.
* **Filters:** Year, Month (`All Months` + `JAN–DEC`), and Sport (`All Sports`, `Runs`, `HYROX / Workout`, `Other`).
* **KPIs:** Total Distance (with % delta vs. previous period), Moving Time, Avg Run Pace (excludes GPS spikes/walks outside `2:30–12:00/km`), and Elevation Gain + Avg HR.
* **Editable Distance Goal** (monthly/yearly, synced to Supabase).
* **Charts & Widgets:**
  * Volume Load bar chart (weekly or monthly)
  * Intensity / HR Zone distribution (uses Strava `/athlete/zones` when available)
  * Easy vs. Tempo Pace Trend (last 10 running weeks)
  * Recent Sessions list (click any item to open full `ActivityModal`)
  * **Training Load & ACWR Readiness** (`CTL`, `ATL`, `TSB`, `ACWR`, 30/60/90-day toggle)
  * **52-Week Consistency Heatmap** (combines Strava sessions + completed Gym workouts + streak counters)
  * **Personal Records & Highlights** (Longest Run, Fastest 3K+ Pace, Biggest Climb, Biggest Week, Peak Load Session)
  * **Gear & Shoe Mileage Tracker** (Strava shoes/bikes with editable retirement km thresholds synced to Supabase)
  * **Strava Webhooks, Phone LAN & Desktop EXE** panel

### 2. Activities (`Activities.js` + `UI.js` + `RouteMap.js`)
* Live **search** (name, sport, date), **dynamic type filter pills** (auto-includes extra sports like `Hike`, `Ride`, `Walk`), **sort** (date, distance, pace, elevation, avg HR), pagination (25/page), and **CSV export**.
* Clicking any activity opens **`ActivityModal`**:
  * Offline **SVG GPS route map** decoded from Strava polyline (uses high-res `polyline` inside detail, falls back to `summary_polyline`)
  * **Second-by-second Telemetry Streams** (`Heart Rate`, `Pace`, `Elevation`, `Cadence`) + **true per-second Time-in-Zone** bar
  * **Km Split Pace bar chart** (highlights fastest km) + split-by-split table
  * Direct **Open in Strava** link, refresh button, Escape/backdrop close

### 3. Workout Plan (`Timetable.js`)
* **Two-layer persistence:** Separate recurring **Weekly Routine Template** (`template`) and **Date-Stamped Daily Logs** (`logsByDate`, keyed by `YYYY-MM-DD`). Logging Monday never overwrites next Monday or Tuesday.
* **Progressive Overload:** Shows previous logged weight & reps beneath each exercise (`Last (Dec 14): 60 kg · 4×5`) plus a **Progressive Overload line chart** across calendar dates.
* **Week Navigator** (`Prev Week`, `Next Week`, `Jump to Today`) with color-coded day dots (green = done, amber = in progress, purple = planned, hollow = rest).
* **Built-in Rest Timer** (`60s`, `90s`, `120s`, `180s`).
* **History Drawer** + **Save as Default `<DAY>`** (pushes routine changes to future weeks without altering past logs).
* Live sync badge: **`Synced to Supabase`**, **`Saved to disk`**, **`Saving...`**, or **`Saved locally`**.

### 4. Race & HYROX Projections (`RacePredictor.js`)
* **Real Riegel-formula predictions** (`5K`, `10K`, `Half Marathon`, `Marathon`) computed from your strongest qualifying Strava run (window: `90d / 180d / 365d / All time`) with mild 4-week mileage readiness adjustment and optional **manual 5K override**.
* **Training Pace Zones** (Recovery, Easy Z2, Marathon, Threshold, VO2 Max) and **Detected Qualifying Runs** per distance bucket.
* **Interactive HYROX Race Simulator:** Uses your predicted 10K pace + adjustable **Compromised Run Fatigue %** slider (`8×1km`) + editable splits for all **8 HYROX stations + Roxzone** (synced to Supabase) + horizontal duration breakdown chart.

### 5. Nutrition (`CalorieTracker.js`)
* **Date-scoped calories & macros** (prev/next day + date picker; strictly sums only the selected date).
* **3 Logging Modes:**
  1. **AI Parser** (server-proxied Gemini `gemini-3.6-flash` Interactions API, example meal chips, visible error states)
  2. **Food DB** (searchable Indian & international database with `0.5×–3×` serving multipliers)
  3. **Manual Entry**
* **Grouped Meal Log** (`Breakfast`, `Pre-Workout`, `Post-Workout`, `Lunch`, `Dinner`, `Snacks`) with inline delete & Clear Day confirmation.
* **Athlete Profile & Targets Modal** (Mifflin-St Jeor equation: gender, age, weight, height, activity factor, deficit/surplus goal — synced to Supabase).

### 6. Me · AI Sports Coach (`CoachTab.js`)
* **Strict 4-domain guardrails:** Running/Sports/HYROX, Workouts & Load Management, Gym & Strength, and Sports Nutrition/Hydration/Electrolytes. Off-topic requests are declined; injury red flags advise seeing a doctor/physio.
* **Coach + Independent Critic Pipeline:**
  * Primary model: **`gemini-3.6-flash`** (with automatic failover to **`gemini-3.5-flash-lite`** → **`gemini-3.8-flash`** on `503`/`429`/timeout).
  * Uses **`thinking_level: 'low'`**, **`max_output_tokens: 4096`** (prevents mid-sentence truncation), and hard `AbortController` timeouts (`18–20s`).
  * **Smart `Critic AUTO` mode** (default; cycles `AUTO` / `ON` / `OFF`): fast 1-call **`Direct · Data-Grounded`** replies for straightforward running checks with training data attached; automatically triggers the independent **Critic Verifier** on nutrition, hydration, electrolytes, supplements, injury/pain, or Web Search questions.
  * Expandable **View critique** panel with score, verdict, issues fixed, strengths, and **Compare original Coach draft**.
* **Context Memory Caching:** Stores a SHA-1 `contextHash` + Gemini `interactionId` in Supabase (`runnalyze_coach_context`) and `.data/coach-context.json` so follow-up turns skip re-sending unchanged context.
* **Opt-in `Training Data ON / OFF` toggle:** OFF by default (respecting Strava API policy restricting third-party LLM ingestion). When toggled ON for private coaching, attaches a compact summary (no GPS routes): **today & tomorrow allowance**, **`CTL/ATL/TSB/ACWR`**, **day-by-day `last7Days`**, **`longestRunLast30Days`**, **8-week volume**, and **last 12 runs/HYROX sessions**.
* **Optional `Web Search ON / OFF` toggle:** Enables Google Search grounding with clickable `Sources:` citations (OFF by default for faster responses).
* **Morning Check-In** card (sleep hours, energy 1–10, soreness, optional note) synced to Supabase.

---

## 4. Backend API Routes (`server/index.js`)

| Method & Route | Purpose | Auth Required (when `APP_PASSCODE` set) |
|---|---|---|
| `GET /api/health` | Health check, config flags, LAN URLs, SSE client count | Public |
| `GET /api/auth/status` | `{ required, authenticated }` | Public |
| `POST /api/auth/login` | Verifies passcode (`timingSafeEqual`), sets 30d `HttpOnly` cookie | Public |
| `POST /api/auth/logout` | Clears session cookie | Public |
| `GET /api/supabase/status` | Diagnostics test query against Supabase | Yes |
| `GET /api/events` | Real-time Server-Sent Events stream for instant webhook pushes | Yes |
| `GET /api/strava/status` | Safe connection status, athlete summary, quota & webhook log | Yes |
| `GET /api/strava/auth/url` | Generates CSRF `state` and returns Strava OAuth URL | Yes |
| `GET /api/strava/auth/callback` | Validates `state`, exchanges `code`, saves tokens (Supabase + `.data`) | Public (OAuth redirect) |
| `POST /api/strava/disconnect` | Revokes token via `POST /oauth/revoke` (Basic Auth) & clears state | Yes |
| `GET /api/strava/activities` | Fetches/caches activities (`pages`, `per_page`, `refresh=1`, 7d cap) | Yes |
| `GET /api/strava/activities/:id` | Detailed activity + splits (numeric ID validated, 7d cap) | Yes |
| `GET /api/strava/activities/:id/streams` | Per-second telemetry streams (`key_by_type=true`, 7d cap) | Yes |
| `GET /api/strava/athlete` | Athlete profile + shoes/bikes gear | Yes |
| `GET /api/strava/athlete/zones` | Configured Strava HR/power zones | Yes |
| `GET /api/strava/webhook` | Strava webhook subscription validation (`hub.challenge`) | Public |
| `POST /api/strava/webhook` | Receives Strava `activity`/`athlete` events & broadcasts SSE | Public |
| `GET /api/strava/webhook/subscriptions` | Lists active Strava push subscriptions | Yes |
| `POST /api/strava/webhook/subscribe` | Registers public HTTPS webhook callback URL | Yes |
| `DELETE /api/strava/webhook/subscriptions/:id` | Removes a webhook subscription | Yes |
| `POST /api/strava/webhook/test` | Triggers a simulated local SSE push | Yes |
| `GET / PUT /api/workouts` | Reads/saves recurring template & `logsByDate` (Supabase + `.data`) | Yes |
| `GET / PUT /api/state` | Reads/merges nutrition, profile, goals, splits, shoe limits & chat | Yes |
| `POST /api/gemini/analyze-meal` | Natural language food → JSON macro array | Yes |
| `POST /api/gemini/coach` | Multi-turn Coach + Smart Auto Critic (+ optional Google Search) | Yes |
| `POST /api/gemini/coach/reset` | Clears cached coach memory (`coach-context.json` + Supabase) | Yes |

*(Any non-`/api/` GET request serves the built React SPA from `build/` when present.)*

---

## 5. Supabase Database Schema (`supabase/schema.sql`)

All 5 tables enable **Row Level Security (RLS)** with explicit `service_role` grants so public `anon` keys cannot read or modify your data:

1. **`public.runnalyze_workouts`** — Singleton row (`id = 'primary'`) storing `template` (`jsonb`) and `logs_by_date` (`jsonb`).
2. **`public.runnalyze_app_state`** — Singleton row storing `data` (`jsonb`): `calorieLog`, `userProfile`, `goals`, `hyroxSplits`, `shoeLimits`, `coachChat`, `coachCheckIn`.
3. **`public.runnalyze_coach_context`** — Singleton row storing `context_hash`, `interaction_id`, and cached `context`.
4. **`public.runnalyze_webhook_events`** — Append-only audit log of received Strava webhook events.
5. **`public.runnalyze_strava_tokens`** — Server-only singleton row storing Strava OAuth tokens so logins survive Render restarts/sleep.

---

## 6. Key Analytics Formulas (`src/data/analytics.js`)

* **Activity Training Load:** Uses Strava's `suffer_score` when present; otherwise `durationMinutes × intensityFactor` (scaled from `avgHR` or sport type).
* **Fitness (`CTL`) & Fatigue (`ATL`):** Exponential moving averages with decays $e^{-1/42}$ (CTL) and $e^{-1/7}$ (ATL).
* **Form (`TSB`):** $TSB = CTL - ATL$.
* **ACWR:** $\frac{\text{Last 7 days load}}{\text{Last 28 days load} / 4}$ (`< 0.8` Undertraining · `0.8–1.3` Sweet Spot · `1.3–1.5` Caution · `> 1.5` High Risk).
* **Morning Distance Allowance:** Uses strictly *prior* days (`CTL`/`ATL`/`TSB`/`ACWR`), 8-week weekday weighting, back-to-back long-run dampening, and an ACWR `1.3×` safety cap on rolling 7-day km.
* **Race Predictions (Riegel):** $T_2 = T_1 \times (D_2 / D_1)^e$, where $e = 1.06$ (mildly increased up to `1.10` for 21K+ when 4-week mileage is below ideal target).

---

## 7. Environment Variables (`.env`)

| Variable | Required | Purpose |
|---|---|---|
| `STRAVA_CLIENT_ID` | Yes | From Strava API Settings |
| `STRAVA_CLIENT_SECRET` | Yes | From Strava API Settings *(keep secret)* |
| `STRAVA_API_BASE_URL` | No | Default `https://www.strava.com/api/v3` *(switch to `https://api-v3.strava.com` on Jan 4 / before June 1, 2027)* |
| `STRAVA_SCOPES` | No | Default `read,activity:read_all,profile:read_all` |
| `STRAVA_REDIRECT_URI` | No | Auto-derived from `RENDER_EXTERNAL_URL` or `http://localhost:4000/api/strava/auth/callback` |
| `STRAVA_WEBHOOK_VERIFY_TOKEN` | No | Handshake secret for `GET /api/strava/webhook` |
| `STRAVA_WEBHOOK_CALLBACK_URL` | No | Auto-derived from `RENDER_EXTERNAL_URL` when hosted |
| `GEMINI_API_KEY` | Optional | Enables AI Nutrition parser & `Me · Coach` *(fallback: `REACT_APP_GEMINI_API_KEY`)* |
| `GEMINI_MODEL` | No | Default `gemini-3.6-flash` *(auto-upgrades deprecated 1.5/2.0/2.5 Flash)* |
| `SUPABASE_URL` | Optional | `https://<project-ref>.supabase.co` *(auto-converts pasted dashboard URLs)* |
| `SUPABASE_SERVICE_ROLE_KEY` | Optional | Server-only `service_role` / `sb_secret_...` key |
| `APP_PASSCODE` | Cloud only | Locks your public hosted URL behind a 30-day signed cookie |
| `PORT` / `HOST` | No | Defaults `4000` / `0.0.0.0` |
| `FRONTEND_URL` | No | Defaults to `RENDER_EXTERNAL_URL` or `http://localhost:3000` |

---

## 8. Running, Packaging & Cloud Deployment

### Local Development
```powershell
cd C:\Users\A\projectallwork\strava-tracker
npm start
```
Starts the API proxy at `http://localhost:4000` and React dev server at `http://localhost:3000`.

### Production Build & Phone on Same Wi-Fi
```powershell
npm run build
npm run serve:prod
```
Open the LAN URL printed in the terminal (e.g., `http://192.168.0.111:4000`) on your phone → **Add to Home Screen**.

### Windows Desktop App (`.exe`)
* **Instant launcher (no extra installs):** Double-click `RUNNALYZE.bat`.
* **Standalone Electron `.exe` installer:**
  ```powershell
  npm install --save-dev electron electron-builder
  npm run build:exe
  ```
  Outputs installer + portable `.exe` to `release/`. *(Do not share the compiled `.exe` publicly — it bundles `.env` so your personal keys work offline.)*

### 24/7 Cloud Hosting (Render + iPhone PWA)
* Hosted via **`render.yaml`** on Render (`https://runnalyze.onrender.com`).
* Set **Authorization Callback Domain** in Strava (`strava.com/settings/api`) to **`runnalyze.onrender.com`**.
* Set `STRAVA_CLIENT_ID`, `STRAVA_CLIENT_SECRET`, `GEMINI_API_KEY`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, and **`APP_PASSCODE`** in Render → **Environment**.
* Open on **iPhone Safari** → unlock with `APP_PASSCODE` → tap **Connect Strava** once → **Share → Add to Home Screen**.
* Optional webhook registration: in **Overview → Strava Webhooks & Push**, register `https://runnalyze.onrender.com/api/strava/webhook`.

---

## 9. Security & Upcoming Deadlines
* **Keep the GitHub repo Private** (and rotate Strava secrets if older commits ever held hardcoded credentials).
* **Never commit `.env`, `.data/`, `build/`, or `release/`** — all are in `.gitignore`.
* **Strava API 2027 migration:** On **January 4, 2027** (mandatory **June 1, 2027**), set `STRAVA_API_BASE_URL=https://api-v3.strava.com` in `.env` and Render Environment. Header-only auth, `POST /oauth/revoke`, and `id_str` are already implemented.
* **Supabase Free Tier pause:** Projects pause after 7 days with zero DB queries (1-click resume; normal app use or webhooks keeps it active).
* **Render Free Tier sleep:** Spins down after ~15 min of inactivity; first wake-up takes ~30–50s.
