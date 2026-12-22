const http = require('http');
const os = require('os');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { loadEnv } = require('./env');
const {
  isSupabaseEnabled,
  testSupabaseConnection,
  loadWorkoutsFromSupabase,
  saveWorkoutsToSupabase,
  loadAppStateFromSupabase,
  saveAppStateToSupabase,
  loadCoachContextFromSupabase,
  saveCoachContextToSupabase,
  clearCoachContextInSupabase,
  insertWebhookEventToSupabase,
  loadStravaTokensFromSupabase,
  saveStravaTokensToSupabase,
  clearStravaTokensInSupabase,
} = require('./supabase');

loadEnv();

// ─── Configuration ───────────────────────────────────────────────────────────
const PORT = parseInt(process.env.PORT || '4000', 10);
const HOST = process.env.HOST || '0.0.0.0'; // Allows phone access on same Wi-Fi LAN & cloud hosts
const PUBLIC_BASE_URL = (process.env.RENDER_EXTERNAL_URL || process.env.PUBLIC_URL || '').replace(/\/+$/, '');
const FRONTEND_URL = (process.env.FRONTEND_URL || PUBLIC_BASE_URL || 'http://localhost:3000').replace(/\/+$/, '');
const STRAVA_CLIENT_ID = process.env.STRAVA_CLIENT_ID || process.env.REACT_APP_STRAVA_CLIENT_ID || '';
const STRAVA_CLIENT_SECRET = process.env.STRAVA_CLIENT_SECRET || process.env.REACT_APP_STRAVA_CLIENT_SECRET || '';
const BOOTSTRAP_REFRESH_TOKEN = process.env.STRAVA_REFRESH_TOKEN || process.env.REACT_APP_STRAVA_REFRESH_TOKEN || '';
const STRAVA_REDIRECT_URI =
  process.env.STRAVA_REDIRECT_URI ||
  (PUBLIC_BASE_URL
    ? `${PUBLIC_BASE_URL}/api/strava/auth/callback`
    : `http://localhost:${PORT}/api/strava/auth/callback`);
const STRAVA_WEBHOOK_VERIFY_TOKEN =
  process.env.STRAVA_WEBHOOK_VERIFY_TOKEN || 'runnalyze-webhook-verify';
const STRAVA_WEBHOOK_CALLBACK_URL =
  process.env.STRAVA_WEBHOOK_CALLBACK_URL ||
  (PUBLIC_BASE_URL ? `${PUBLIC_BASE_URL}/api/strava/webhook` : '');
// Optional passcode lock for public cloud hosting (Render/Railway/Fly)
const APP_PASSCODE = (process.env.APP_PASSCODE || '').trim();
const SESSION_SECRET =
  process.env.SESSION_SECRET ||
  (APP_PASSCODE
    ? crypto.createHash('sha256').update(`runnalyze:${APP_PASSCODE}:${STRAVA_CLIENT_SECRET}`).digest('hex')
    : '');
const SESSION_COOKIE_NAME = 'runnalyze_session';
const SESSION_MAX_AGE_SEC = 30 * 24 * 60 * 60; // 30 days

// Configurable for the Jan 4, 2027 switch to https://api-v3.strava.com (mandatory June 1, 2027)
const STRAVA_API_BASE_URL = (
  process.env.STRAVA_API_BASE_URL || 'https://www.strava.com/api/v3'
).replace(/\/+$/, '');
const STRAVA_OAUTH_AUTHORIZE_URL = 'https://www.strava.com/oauth/authorize';
const STRAVA_OAUTH_TOKEN_URL = 'https://www.strava.com/oauth/token';
const STRAVA_OAUTH_REVOKE_URL = 'https://www.strava.com/oauth/revoke';
const STRAVA_SCOPES = process.env.STRAVA_SCOPES || 'read,activity:read_all,profile:read_all';

const GEMINI_API_KEY = process.env.GEMINI_API_KEY || process.env.REACT_APP_GEMINI_API_KEY || '';
const RAW_GEMINI_MODEL = (process.env.GEMINI_MODEL || '').trim();
// Default to fast, reliable gemini-3.6-flash (avoids 3.8-flash high-demand stalls and truncation)
const GEMINI_MODEL =
  !RAW_GEMINI_MODEL || /^gemini-(1\.5|2\.0|2\.5)-flash/i.test(RAW_GEMINI_MODEL)
    ? 'gemini-3.6-flash'
    : RAW_GEMINI_MODEL;
// Automatic fast failover if primary model hits temporary high-demand spikes (503/429/timeout)
const GEMINI_FALLBACK_MODELS = Array.from(
  new Set([GEMINI_MODEL, 'gemini-3.5-flash-lite', 'gemini-3.8-flash'])
);
const GEMINI_INTERACTIONS_URL = 'https://generativelanguage.googleapis.com/v1beta/interactions';

// Cache retention constants (Strava API policy caps cached data at 7 days)
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
const ACTIVITIES_SOFT_TTL_MS = 5 * 60 * 1000;
const DETAIL_SOFT_TTL_MS = 60 * 60 * 1000;
const STREAMS_SOFT_TTL_MS = 6 * 60 * 60 * 1000;
const MAX_DETAIL_CACHE_ENTRIES = 60;
const MAX_STREAMS_CACHE_ENTRIES = 40;
const STATE_TTL_MS = 10 * 60 * 1000;
const MAX_BODY_BYTES = 2 * 1024 * 1024;

// Server-side storage directory (gitignored)
const ROOT_DIR = path.resolve(__dirname, '..');
const BUILD_DIR = path.join(ROOT_DIR, 'build');
const DATA_DIR = path.resolve(process.env.RUNNALYZE_DATA_DIR || path.join(ROOT_DIR, '.data'));
const TOKEN_FILE = path.join(DATA_DIR, 'strava-tokens.json');
const ACTIVITIES_CACHE_FILE = path.join(DATA_DIR, 'strava-activities-cache.json');
const DETAIL_CACHE_FILE = path.join(DATA_DIR, 'strava-detail-cache.json');
const STREAMS_CACHE_FILE = path.join(DATA_DIR, 'strava-streams-cache.json');
const WORKOUTS_FILE = path.join(DATA_DIR, 'workouts.json');
const APP_STATE_FILE = path.join(DATA_DIR, 'app-state.json');
const WEBHOOK_LOG_FILE = path.join(DATA_DIR, 'webhook-events.json');
const COACH_CONTEXT_FILE = path.join(DATA_DIR, 'coach-context.json');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.map': 'application/json',
};

// ─── In-memory state ─────────────────────────────────────────────────────────
const pendingStates = new Map(); // state -> createdAt ms
const sseClients = new Set(); // active SSE responses
let activeRefreshPromise = null;

// ─── Helpers ─────────────────────────────────────────────────────────────────
function getLanUrls() {
  const urls = [];
  const nets = os.networkInterfaces();
  for (const iface of Object.values(nets)) {
    for (const addr of iface || []) {
      if (addr.family === 'IPv4' && !addr.internal) {
        urls.push(`http://${addr.address}:${PORT}`);
      }
    }
  }
  return urls;
}

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function readJsonFile(filePath) {
  try {
    if (!fs.existsSync(filePath)) return null;
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return null;
  }
}

function writeJsonFile(filePath, data, restrictMode = false) {
  ensureDataDir();
  const options = restrictMode ? { encoding: 'utf8', mode: 0o600 } : { encoding: 'utf8' };
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), options);
}

function deleteFile(filePath) {
  try {
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
  } catch {
    // ignore cleanup error
  }
}

// ─── Server-Sent Events (Instant Push to PC & Phone Clients) ─────────────────
function broadcastEvent(eventName, payload = {}) {
  const frame = `event: ${eventName}\ndata: ${JSON.stringify({ ...payload, ts: Date.now() })}\n\n`;
  for (const client of sseClients) {
    try {
      client.write(frame);
    } catch {
      sseClients.delete(client);
    }
  }
}

function recordWebhookEvent(evt) {
  const list = readJsonFile(WEBHOOK_LOG_FILE) || [];
  const next = [{ ...evt, receivedAt: new Date().toISOString() }, ...list].slice(0, 30);
  writeJsonFile(WEBHOOK_LOG_FILE, next, false);
  if (isSupabaseEnabled()) {
    insertWebhookEventToSupabase(evt).catch((err) =>
      console.warn('[supabase] webhook log insert failed:', err.message)
    );
  }
  return next;
}

// ─── Strava Token Management ─────────────────────────────────────────────────
function getMissingConfig() {
  const missing = [];
  if (!STRAVA_CLIENT_ID) missing.push('STRAVA_CLIENT_ID');
  if (!STRAVA_CLIENT_SECRET) missing.push('STRAVA_CLIENT_SECRET');
  return missing;
}

function isStravaConfigured() {
  return getMissingConfig().length === 0;
}

// ─── Optional Passcode Session Helpers (for public cloud hosting) ────────────
function parseCookies(req) {
  const header = req.headers.cookie || '';
  const out = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    out[k] = decodeURIComponent(v);
  }
  return out;
}

function signSessionToken() {
  const exp = Math.floor(Date.now() / 1000) + SESSION_MAX_AGE_SEC;
  const payload = String(exp);
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('hex');
  return `${payload}.${sig}`;
}

function verifySessionCookie(req) {
  if (!APP_PASSCODE) return true;
  const token = parseCookies(req)[SESSION_COOKIE_NAME];
  if (!token) return false;
  const dot = token.indexOf('.');
  if (dot <= 0) return false;
  const payload = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  const exp = parseInt(payload, 10);
  if (!Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) return false;
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('hex');
  try {
    return crypto.timingSafeEqual(Buffer.from(sig, 'hex'), Buffer.from(expected, 'hex'));
  } catch {
    return false;
  }
}

function buildSessionCookieHeader(req, tokenValue, maxAgeSec = SESSION_MAX_AGE_SEC) {
  const isHttps =
    req.headers['x-forwarded-proto'] === 'https' || PUBLIC_BASE_URL.startsWith('https://');
  return `${SESSION_COOKIE_NAME}=${encodeURIComponent(tokenValue)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSec}${isHttps ? '; Secure' : ''}`;
}

function loadTokens() {
  return readJsonFile(TOKEN_FILE);
}

async function loadTokensWithCloudFallback() {
  const local = loadTokens();
  if (local?.refresh_token) return local;
  if (isSupabaseEnabled()) {
    try {
      const remote = await loadStravaTokensFromSupabase();
      if (remote?.refresh_token) {
        writeJsonFile(TOKEN_FILE, remote, true);
        return remote;
      }
    } catch (err) {
      console.warn('[supabase] token load failed:', err.message);
    }
  }
  return local;
}

function sanitizeAthlete(athlete) {
  if (!athlete) return null;
  return {
    id_str: athlete.id_str || (athlete.id != null ? String(athlete.id) : null),
    firstname: athlete.firstname || '',
    lastname: athlete.lastname || '',
    username: athlete.username || '',
    city: athlete.city || '',
    country: athlete.country || '',
    profile_medium: athlete.profile_medium || '',
    profile: athlete.profile || '',
    summit: Boolean(athlete.summit),
    shoes: Array.isArray(athlete.shoes) ? athlete.shoes : [],
    bikes: Array.isArray(athlete.bikes) ? athlete.bikes : [],
    weight: athlete.weight || null,
  };
}

function saveTokens(tokenPayload, existing = null) {
  const nowSec = Math.floor(Date.now() / 1000);
  const saved = {
    access_token: tokenPayload.access_token,
    refresh_token: tokenPayload.refresh_token || existing?.refresh_token || '',
    expires_at: tokenPayload.expires_at || nowSec + (tokenPayload.expires_in || 21600),
    scope: tokenPayload.scope || existing?.scope || STRAVA_SCOPES,
    athlete: sanitizeAthlete(tokenPayload.athlete) || existing?.athlete || null,
    connected_at: existing?.connected_at || new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };
  writeJsonFile(TOKEN_FILE, saved, true);
  if (isSupabaseEnabled()) {
    saveStravaTokensToSupabase(saved).catch((err) =>
      console.warn('[supabase] token save failed:', err.message)
    );
  }
  return saved;
}

function clearStravaCaches() {
  deleteFile(ACTIVITIES_CACHE_FILE);
  deleteFile(DETAIL_CACHE_FILE);
  deleteFile(STREAMS_CACHE_FILE);
}

function clearAllStravaState() {
  deleteFile(TOKEN_FILE);
  clearStravaCaches();
  if (isSupabaseEnabled()) {
    clearStravaTokensInSupabase().catch((err) =>
      console.warn('[supabase] token delete failed:', err.message)
    );
  }
}

function buildBasicAuthHeader() {
  const encoded = Buffer.from(`${STRAVA_CLIENT_ID}:${STRAVA_CLIENT_SECRET}`).toString('base64');
  return `Basic ${encoded}`;
}

async function exchangeAuthCode(code) {
  const body = new URLSearchParams({
    client_id: STRAVA_CLIENT_ID,
    client_secret: STRAVA_CLIENT_SECRET,
    code,
    grant_type: 'authorization_code',
  });

  const res = await fetch(STRAVA_OAUTH_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) {
    throw new Error(data.message || `Token exchange failed (HTTP ${res.status})`);
  }
  return saveTokens(data);
}

async function refreshTokensLocked(force = false) {
  if (!isStravaConfigured()) {
    const err = new Error('Missing STRAVA_CLIENT_ID or STRAVA_CLIENT_SECRET in .env');
    err.statusCode = 503;
    throw err;
  }

  const stored = await loadTokensWithCloudFallback();
  const refreshToken = stored?.refresh_token || BOOTSTRAP_REFRESH_TOKEN;
  if (!refreshToken) {
    const err = new Error('STRAVA_NOT_CONNECTED');
    err.statusCode = 401;
    throw err;
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (!force && stored?.access_token && stored.expires_at > nowSec + 120) {
    return stored;
  }

  if (activeRefreshPromise) return activeRefreshPromise;

  activeRefreshPromise = (async () => {
    try {
      const body = new URLSearchParams({
        client_id: STRAVA_CLIENT_ID,
        client_secret: STRAVA_CLIENT_SECRET,
        grant_type: 'refresh_token',
        refresh_token: refreshToken,
      });

      const res = await fetch(STRAVA_OAUTH_TOKEN_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: body.toString(),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.access_token) {
        if (res.status === 400 || res.status === 401) {
          deleteFile(TOKEN_FILE);
          const err = new Error('STRAVA_REAUTH_REQUIRED');
          err.statusCode = 401;
          throw err;
        }
        const err = new Error(data.message || `Strava token refresh failed (HTTP ${res.status})`);
        err.statusCode = 502;
        throw err;
      }

      const next = saveTokens(data, stored);
      if (!next.athlete) {
        try {
          const athleteRes = await fetch(`${STRAVA_API_BASE_URL}/athlete`, {
            headers: { Authorization: `Bearer ${next.access_token}` },
          });
          if (athleteRes.ok) {
            const athleteData = await athleteRes.json();
            saveTokens({ ...next, athlete: athleteData }, next);
          }
        } catch {
          // non-fatal
        }
      }
      return loadTokens();
    } finally {
      activeRefreshPromise = null;
    }
  })();

  return activeRefreshPromise;
}

async function revokeRemoteToken(stored) {
  if (!isStravaConfigured() || !stored) return { revoked: false, warning: null };
  const tokenToRevoke = stored.refresh_token || stored.access_token;
  if (!tokenToRevoke) return { revoked: false, warning: null };

  const body = new URLSearchParams({
    token: tokenToRevoke,
    token_type_hint: stored.refresh_token ? 'refresh_token' : 'access_token',
  });

  try {
    const res = await fetch(STRAVA_OAUTH_REVOKE_URL, {
      method: 'POST',
      headers: {
        Authorization: buildBasicAuthHeader(),
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: body.toString(),
    });
    if (res.ok) return { revoked: true, warning: null };
    return {
      revoked: false,
      warning: `Local tokens cleared, but Strava revoke returned HTTP ${res.status}.`,
    };
  } catch (err) {
    return {
      revoked: false,
      warning: `Local tokens cleared, but could not reach Strava revoke endpoint: ${err.message}`,
    };
  }
}

function parseRateLimitHeaders(headers) {
  const usage = headers.get('x-ratelimit-usage') || headers.get('x-readratelimit-usage');
  const limit = headers.get('x-ratelimit-limit') || headers.get('x-readratelimit-limit');
  if (!usage && !limit) return null;
  return { usage, limit };
}

async function stravaGet(endpointPath, retryOnAuthError = true) {
  const tokens = await refreshTokensLocked(false);
  const url = `${STRAVA_API_BASE_URL}${endpointPath}`;
  const res = await fetch(url, {
    headers: {
      Authorization: `Bearer ${tokens.access_token}`,
      Accept: 'application/json',
    },
  });

  if (res.status === 401 && retryOnAuthError) {
    await refreshTokensLocked(true);
    return stravaGet(endpointPath, false);
  }

  const rateLimit = parseRateLimitHeaders(res.headers);
  const data = await res.json().catch(() => null);

  if (!res.ok) {
    const err = new Error(data?.message || `Strava API error (HTTP ${res.status})`);
    err.statusCode = res.status;
    err.rateLimit = rateLimit;
    if (res.status === 429) err.retryAfter = res.headers.get('retry-after') || null;
    throw err;
  }

  return { data, rateLimit };
}

function withStringIds(activity) {
  if (!activity || typeof activity !== 'object') return activity;
  return {
    ...activity,
    id_str: activity.id_str || (activity.id != null ? String(activity.id) : ''),
  };
}

// ─── Bounded 7-Day Cache Helpers ─────────────────────────────────────────────
function getValidActivitiesCache(maxKey) {
  const cache = readJsonFile(ACTIVITIES_CACHE_FILE);
  if (!cache || !cache.fetchedAt || !Array.isArray(cache.activities)) return null;
  const ageMs = Date.now() - cache.fetchedAt;
  if (ageMs >= SEVEN_DAYS_MS || cache.expiresAt <= Date.now()) {
    deleteFile(ACTIVITIES_CACHE_FILE);
    return null;
  }
  if (maxKey && cache.key !== maxKey) return null;
  return { ...cache, isFresh: ageMs < ACTIVITIES_SOFT_TTL_MS };
}

function saveActivitiesCache(key, activities, rateLimit) {
  const now = Date.now();
  const payload = {
    key,
    fetchedAt: now,
    expiresAt: now + SEVEN_DAYS_MS,
    rateLimit: rateLimit || null,
    activities,
  };
  writeJsonFile(ACTIVITIES_CACHE_FILE, payload, false);
  return payload;
}

function getValidMapCache(filePath, idStr, softTtlMs) {
  const store = readJsonFile(filePath) || {};
  const entry = store[idStr];
  if (!entry || !entry.fetchedAt) return null;
  const ageMs = Date.now() - entry.fetchedAt;
  if (ageMs >= SEVEN_DAYS_MS || entry.expiresAt <= Date.now()) {
    delete store[idStr];
    writeJsonFile(filePath, store, false);
    return null;
  }
  return { ...entry, isFresh: ageMs < softTtlMs };
}

function saveMapCache(filePath, idStr, value, maxEntries) {
  const now = Date.now();
  const store = readJsonFile(filePath) || {};
  for (const [k, v] of Object.entries(store)) {
    if (!v?.fetchedAt || now - v.fetchedAt >= SEVEN_DAYS_MS) delete store[k];
  }
  store[idStr] = { fetchedAt: now, expiresAt: now + SEVEN_DAYS_MS, ...value };
  const keys = Object.keys(store).sort((a, b) => store[b].fetchedAt - store[a].fetchedAt);
  for (const staleKey of keys.slice(maxEntries)) delete store[staleKey];
  writeJsonFile(filePath, store, false);
  return store[idStr];
}

// ─── HTTP Helpers ────────────────────────────────────────────────────────────
function setCorsHeaders(req, res) {
  const origin = req.headers.origin;
  if (origin) {
    // Allow localhost, 127.0.0.1, private LAN origins, or configured FRONTEND_URL
    const isAllowed =
      origin === FRONTEND_URL ||
      /^https?:\/\/(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+|172\.(1[6-9]|2\d|3[0-1])\.\d+\.\d+)(:\d+)?$/.test(
        origin
      );
    if (isAllowed) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
    }
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
}

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(payload));
}

function sendRedirect(res, location) {
  res.writeHead(302, { Location: location });
  res.end();
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(Object.assign(new Error('Request body too large'), { statusCode: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (chunks.length === 0) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(Object.assign(new Error('Invalid JSON body'), { statusCode: 400 }));
      }
    });
    req.on('error', reject);
  });
}

function prunePendingStates() {
  const now = Date.now();
  for (const [state, createdAt] of pendingStates.entries()) {
    if (now - createdAt > STATE_TTL_MS) pendingStates.delete(state);
  }
}

// ─── Static React Production Build Serving (for Desktop EXE + Phone LAN) ────
function serveStatic(req, res, pathname) {
  if (!fs.existsSync(BUILD_DIR)) return false;
  const safePath = path.normalize(pathname).replace(/^(\.\.[/\\])+/, '');
  let filePath = path.join(BUILD_DIR, safePath === '/' ? 'index.html' : safePath);

  if (!filePath.startsWith(BUILD_DIR)) return false;
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    // SPA fallback to index.html
    filePath = path.join(BUILD_DIR, 'index.html');
    if (!fs.existsSync(filePath)) return false;
  }

  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  const headers = { 'Content-Type': contentType };
  // Never let browsers/iOS PWA cache index.html or service-worker.js across redeploys
  if (ext === '.html' || path.basename(filePath) === 'service-worker.js') {
    headers['Cache-Control'] = 'no-store, no-cache, must-revalidate';
  }
  res.writeHead(200, headers);
  fs.createReadStream(filePath).pipe(res);
  return true;
}

// ─── Shared Gemini Interactions API helper (gemini-3.8-flash) ────────────────
function extractInteractionText(data) {
  if (typeof data?.output_text === 'string' && data.output_text.trim()) {
    return data.output_text.trim();
  }
  if (Array.isArray(data?.steps)) {
    const chunks = [];
    for (const step of data.steps) {
      if (step?.type === 'model_output' && Array.isArray(step.content)) {
        for (const item of step.content) {
          if (item?.type === 'text' && typeof item.text === 'string') {
            chunks.push(item.text);
          }
        }
      }
    }
    if (chunks.length > 0) return chunks.join('\n').trim();
  }
  if (Array.isArray(data?.outputs)) {
    const last = data.outputs[data.outputs.length - 1];
    if (typeof last?.text === 'string') return last.text.trim();
  }
  return '';
}

function extractInteractionCitations(data) {
  const seen = new Set();
  const sources = [];
  if (Array.isArray(data?.steps)) {
    for (const step of data.steps) {
      if (step?.type === 'model_output' && Array.isArray(step.content)) {
        for (const item of step.content) {
          if (Array.isArray(item?.annotations)) {
            for (const ann of item.annotations) {
              if (ann?.type === 'url_citation' && ann.url && !seen.has(ann.url)) {
                seen.add(ann.url);
                sources.push({ url: ann.url, title: ann.title || ann.url });
              }
            }
          }
        }
      }
    }
  }
  return sources.slice(0, 6);
}

async function callGeminiInteraction({
  systemInstruction,
  input,
  fallbackInput,
  previousInteractionId,
  maxOutputTokens = 4096,
  thinkingLevel = 'low',
  enableSearch = false,
  timeoutMs = 20000,
  models = GEMINI_FALLBACK_MODELS,
}) {
  let lastErr = null;

  for (let i = 0; i < models.length; i++) {
    const model = models[i];
    const isPrimary = i === 0;
    const payload = {
      model,
      // Don't pass previous_interaction_id across fallback models if primary failed
      input: isPrimary ? input : (fallbackInput || input),
      generation_config: {
        max_output_tokens: maxOutputTokens,
        thinking_level: thinkingLevel,
      },
    };
    if (systemInstruction) payload.system_instruction = systemInstruction;
    if (isPrimary && previousInteractionId) {
      payload.previous_interaction_id = previousInteractionId;
    }
    if (enableSearch) payload.tools = [{ type: 'google_search' }];

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const apiRes = await fetch(GEMINI_INTERACTIONS_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': GEMINI_API_KEY,
          'Api-Revision': '2026-05-20',
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      clearTimeout(timer);

      const data = await apiRes.json().catch(() => ({}));
      if (apiRes.ok) {
        if (data?.status === 'incomplete') {
          console.warn(`[gemini] ${model} returned status=incomplete (consider raising max_output_tokens)`);
        }
        return {
          id: data?.id || null,
          text: extractInteractionText(data),
          sources: extractInteractionCitations(data),
          model,
        };
      }

      const msg = data?.error?.message || `Gemini API error (HTTP ${apiRes.status})`;
      const isRetryable =
        apiRes.status === 429 ||
        apiRes.status === 503 ||
        apiRes.status === 500 ||
        apiRes.status === 504 ||
        /high demand|overloaded|try again|unavailable|capacity/i.test(msg);

      lastErr = Object.assign(new Error(msg), {
        statusCode: apiRes.status >= 400 && apiRes.status < 600 ? apiRes.status : 502,
      });

      if (!isRetryable || i === models.length - 1) throw lastErr;
      console.warn(`[gemini] ${model} busy (${apiRes.status}), failing over to ${models[i + 1]}...`);
    } catch (err) {
      clearTimeout(timer);
      if (err.name === 'AbortError') {
        lastErr = Object.assign(
          new Error(`${model} timed out after ${Math.round(timeoutMs / 1000)}s`),
          { statusCode: 504 }
        );
        if (i === models.length - 1) throw lastErr;
        console.warn(`[gemini] ${model} timed out, failing over to ${models[i + 1]}...`);
        continue;
      }
      throw err;
    }
  }

  throw lastErr || new Error('All Gemini models failed.');
}

// ─── Gemini Nutrition Parser ─────────────────────────────────────────────────
const NUTRITION_SYSTEM_PROMPT = `You are a precise nutrition expert specializing in Indian and international foods.
The user will describe what they ate in natural language.
Return ONLY a valid JSON array (no markdown fences, no commentary) where each item has exactly these fields:
  - name: string (specific food item name)
  - calories: number (kcal, integer)
  - protein: number (grams, one decimal)
  - carbs: number (grams, one decimal)
  - fat: number (grams, one decimal)
  - quantity: string (e.g. "100g", "1 cup", "2 pieces")

Rules:
- Split combo meals into individual components (e.g. "dal rice" -> dal + rice separately)
- Use standard Indian portion sizes if not specified
- Be conservative and accurate — do not overestimate`;

async function handleGeminiAnalyzeMeal(req, res) {
  if (!GEMINI_API_KEY) {
    return sendJson(res, 503, { error: 'GEMINI_API_KEY is not configured in .env on the server.' });
  }
  const body = await readJsonBody(req);
  const description = typeof body.description === 'string' ? body.description.trim() : '';
  if (!description) return sendJson(res, 400, { error: 'Meal description is required.' });

  const { text: rawText } = await callGeminiInteraction({
    systemInstruction: NUTRITION_SYSTEM_PROMPT,
    input: `User ate: ${description}`,
    maxOutputTokens: 2048,
    thinkingLevel: 'low',
  });

  const cleaned = rawText.replace(/```json|```/gi, '').trim();
  try {
    const parsed = JSON.parse(cleaned);
    if (!Array.isArray(parsed)) return sendJson(res, 502, { error: 'Gemini response was not a JSON array.' });
    return sendJson(res, 200, { items: parsed, model: GEMINI_MODEL });
  } catch {
    return sendJson(res, 502, { error: 'Could not parse Gemini response as JSON.' });
  }
}

// ─── Gemini Sports Coach Agent (strict 4-domain guardrails) ──────────────────
const COACH_SYSTEM_INSTRUCTION = `You are the user's personal RUNNALYZE Performance Coach inside their training app.

STRICT SCOPE GUARDRAILS (MUST FOLLOW):
- You may ONLY discuss these four domains:
  1. Sports, running, endurance training, pacing, recovery, and HYROX racing
  2. Workouts, weekly programming, rest days, tapering, and load management
  3. Gym, strength training, mobility, exercise form, and progressive overload
  4. Sports nutrition, calories, macros, meal timing, hydration, and electrolytes
- If the user asks about ANY unrelated topic (e.g., coding, finance, movies, politics, general trivia, relationships, writing emails), politely refuse in 1–2 sentences and invite them to ask about their running, workouts, gym, or nutrition instead.
- Never claim to be a doctor or diagnose injuries/medical conditions. For sharp pain, chest pain, dizziness, fainting, or persistent swelling, advise stopping and seeing a doctor or sports physiotherapist.

COACHING STYLE:
- PRIMARY RULE — ANALYZE PREVIOUS TRAINING FIRST: Always start by inspecting and referencing the athlete's actual previous training data in CURRENT ATHLETE CONTEXT (recent runs, distances, paces, heart rates, weekly volume trend, training load CTL/ATL/TSB/ACWR, today's recommended distance allowance, logged gym workouts, and nutrition logs). Base every decision directly on what their body has actually been doing — never give generic cookie-cutter advice when personal data is present.
- EVIDENCE & WEB RESEARCH: You have Google Search enabled. Use it whenever verified, current sports-science guidance helps (e.g., carb loading g/kg ratios, sweat-rate/sodium electrolyte targets, pacing strategies, recovery protocols, HYROX station standards, or meal nutrition facts) and combine those evidence-based recommendations with the athlete's personal training history.
- Be practical, specific, and concise (aim for ~150–250 words unless the user asks for a multi-day plan) — give exact pacing, distance ranges, food/carb/protein/electrolyte suggestions, and simple bullet points tied to their numbers.
- If training/run data is NOT included in CURRENT ATHLETE CONTEXT (e.g., the user hasn't attached their training summary or hasn't logged a metric), explicitly state that in 1 line and ask for the missing detail instead of fabricating or guessing their history.
- Never fabricate data that is not present in the context. Avoid markdown tables if overly wide; prefer short sections and crisp bullet points.`;

// ─── Gemini Critique / Verifier Agent ────────────────────────────────────────
const CRITIQUE_SYSTEM_INSTRUCTION = `You are a strict, independent Sports Science & Performance Nutrition Reviewer (CSCS + Registered Sports Dietitian mindset).
Your job is to CRITIQUE and STRENGTHEN the draft answer written by the RUNNALYZE Coach Agent before the athlete sees it.

CHECK ALL 5 CRITERIA:
1. SCOPE GUARDRAILS: Did the coach stay strictly within running/sports/HYROX, workouts, gym/strength, and sports nutrition/hydration/electrolytes? If the question is off-topic, ensure it politely declines.
2. SAFETY & REALISM: Did the coach avoid recommending dangerous volume spikes (e.g., jumping into a 30 km run without checking weekly base/recent long run/fatigue), under-fueling, or diagnosing medical injuries?
3. DATA GROUNDING & PERSONALIZATION: Did the coach analyze and explicitly reference the athlete's ACTUAL previous training data (recent runs, paces, weekly volume, CTL/ATL/TSB/ACWR, daily allowance, gym logs, and nutrition) present in CURRENT ATHLETE CONTEXT — instead of giving generic advice? Remove or flag any invented numbers, and confirm the coach clearly called out any missing data.
4. PRACTICAL COMPLETENESS & EVIDENCE: Are pacing, fueling (carbs/protein), hydration/electrolytes, and recovery steps concrete, scientifically sound (leveraging sports-science best practices), and tailored to this athlete's profile/targets?
5. CONCISENESS & CLARITY: Cut fluff, fix contradictions, keep bullets crisp and immediately actionable.

OUTPUT RULES:
- Return ONLY a valid raw JSON object (NO markdown fences, NO text outside the JSON) with these exact keys:
  - "score": integer 1 to 10 (how realistic, safe, and complete the ORIGINAL draft was)
  - "verdict": "approved" (if score >= 9 and no meaningful flaws) or "revised" (if you improved/corrected anything)
  - "issues": array of 0 to 4 short bullet strings describing real flaws or gaps caught in the draft
  - "strengths": array of 1 to 2 short strings describing what the draft got right
  - "critiqueNote": 1 concise sentence summarizing what you verified or strengthened
  - "finalReply": string — the polished, realistic, stronger final answer to display to the athlete (if verdict is "approved", keep the draft; if "revised", rewrite it cleanly integrating every fix).`;

function parseCritiqueJson(rawText, fallbackReply) {
  const cleaned = String(rawText || '').replace(/```json|```/gi, '').trim();
  // Safely extract first {...} block if the model added surrounding text
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start === -1 || end <= start) return null;
  try {
    const obj = JSON.parse(cleaned.slice(start, end + 1));
    if (!obj || typeof obj !== 'object') return null;
    const score = Math.max(1, Math.min(10, Math.round(Number(obj.score) || 7)));
    const verdict = obj.verdict === 'approved' ? 'approved' : 'revised';
    const finalReply = typeof obj.finalReply === 'string' && obj.finalReply.trim()
      ? obj.finalReply.trim()
      : fallbackReply;
    return {
      score,
      verdict,
      issues: Array.isArray(obj.issues) ? obj.issues.filter((x) => typeof x === 'string').slice(0, 5) : [],
      strengths: Array.isArray(obj.strengths) ? obj.strengths.filter((x) => typeof x === 'string').slice(0, 3) : [],
      critiqueNote: typeof obj.critiqueNote === 'string' ? obj.critiqueNote.trim() : '',
      finalReply,
    };
  } catch {
    return null;
  }
}

// Smart routing: run the Critique Agent when web research, nutrition/electrolytes,
// supplements, or injury/medical risk is involved — skip for fast data-backed run checks.
function shouldRunCritique({ mode, enableSearch, questionText, hasTrainingSummary }) {
  if (mode === 'off' || mode === false) return false;
  if (mode === 'on' || mode === true) return true;
  // 'auto' mode
  if (enableSearch) return true;
  const q = String(questionText || '');
  const needsFactCheck =
    /\b(eat|food|meal|breakfast|lunch|dinner|snack|carb|protein|fat|calori|macro|diet|deficit|electrolyte|sodium|hydrat|water|gel|fuel|supplement|creatine|caffeine|magnesium|vitamin|iron|poha|rice|oats|egg|whey|dal|banana|pain|injur|swollen|swelling|ache|shin|knee|achilles|chest|dizzy|cramp|nausea)\b/i.test(
      q
    );
  if (needsFactCheck) return true;
  // Pure running/training question with real training data attached -> fast 1-call Coach!
  if (hasTrainingSummary) return false;
  return true;
}

async function handleGeminiCoach(req, res) {
  if (!GEMINI_API_KEY) {
    return sendJson(res, 503, {
      error: 'GEMINI_API_KEY is not configured in .env on the server. Add GEMINI_API_KEY to C:\\Users\\A\\projectallwork\\strava-tracker\\.env and restart npm start.',
    });
  }

  const startedAt = Date.now();
  const body = await readJsonBody(req);
  const messages = Array.isArray(body.messages) ? body.messages : [];
  const context = body.context && typeof body.context === 'object' ? body.context : {};
  const critiqueMode = body.critiqueMode ?? (body.enableCritique === false ? 'off' : 'auto');
  const enableSearch = body.enableSearch === true; // OFF by default for fast replies
  const requestedPrevId =
    typeof body.previousInteractionId === 'string' && body.previousInteractionId.trim()
      ? body.previousInteractionId.trim()
      : null;

  // Load saved context digest (Supabase first, local .data fallback) so we only re-inject when changed
  let savedMeta = readJsonFile(COACH_CONTEXT_FILE) || {};
  if (isSupabaseEnabled() && !savedMeta.interactionId) {
    try {
      const remoteMeta = await loadCoachContextFromSupabase();
      if (remoteMeta) savedMeta = remoteMeta;
    } catch {
      // fall back to local cache
    }
  }
  const contextJson = JSON.stringify(context);
  const contextHash = crypto.createHash('sha1').update(contextJson).digest('hex');
  const previousInteractionId = requestedPrevId || (messages.length > 1 ? savedMeta.interactionId || null : null);
  const contextChanged = !previousInteractionId || savedMeta.contextHash !== contextHash;

  const validMessages = messages
    .slice(-8) // keep prompt compact & snappy; full thread is chained via previousInteractionId
    .filter((m) => m && typeof m.text === 'string' && m.text.trim())
    .map((m) => ({
      role: m.role === 'assistant' || m.role === 'model' ? 'Coach' : 'Athlete',
      text: m.text.trim().slice(0, 2500),
    }));

  if (validMessages.length === 0 || validMessages[validMessages.length - 1].role !== 'Athlete') {
    return sendJson(res, 400, { error: 'Last message must be from the user.' });
  }

  const latestUserText = validMessages[validMessages.length - 1].text;
  const inputParts = [];
  if (contextChanged) {
    inputParts.push(`UPDATED ATHLETE CONTEXT (${new Date().toDateString()}):\n${contextJson}`);
  }
  if (!previousInteractionId && validMessages.length > 1) {
    inputParts.push(
      `Recent conversation:\n${validMessages
        .slice(0, -1)
        .map((m) => `${m.role}: ${m.text}`)
        .join('\n')}`
    );
  }
  inputParts.push(latestUserText);
  const input = inputParts.join('\n\n');
  // Fallback input includes context + recent turns in case primary model fails over
  const fallbackInputParts = [`UPDATED ATHLETE CONTEXT (${new Date().toDateString()}):\n${contextJson}`];
  if (validMessages.length > 1) {
    fallbackInputParts.push(
      `Recent conversation:\n${validMessages
        .slice(0, -1)
        .map((m) => `${m.role}: ${m.text}`)
        .join('\n')}`
    );
  }
  fallbackInputParts.push(latestUserText);
  const fallbackInput = fallbackInputParts.join('\n\n');

  // Step 1: Coach Agent (fast thinking_level: 'low' + hard timeout + model failover!)
  const coachStart = Date.now();
  let coachResult;
  if (enableSearch) {
    try {
      coachResult = await callGeminiInteraction({
        systemInstruction: COACH_SYSTEM_INSTRUCTION,
        input,
        fallbackInput,
        previousInteractionId,
        maxOutputTokens: 4096,
        thinkingLevel: 'low',
        enableSearch: true,
        timeoutMs: 18000,
      });
    } catch {
      // Fallback instantly without search if grounding times out or errors
      coachResult = await callGeminiInteraction({
        systemInstruction: COACH_SYSTEM_INSTRUCTION,
        input,
        fallbackInput,
        previousInteractionId,
        maxOutputTokens: 4096,
        thinkingLevel: 'low',
        enableSearch: false,
        timeoutMs: 20000,
      });
    }
  } else {
    coachResult = await callGeminiInteraction({
      systemInstruction: COACH_SYSTEM_INSTRUCTION,
      input,
      fallbackInput,
      previousInteractionId,
      maxOutputTokens: 4096,
      thinkingLevel: 'low',
      enableSearch: false,
      timeoutMs: 20000,
    });
  }
  const coachMs = Date.now() - coachStart;
  const { id: interactionId, text: draftReply, sources, model: usedModel } = coachResult;

  if (!draftReply) {
    return sendJson(res, 502, { error: 'Coach returned an empty response. Please try rephrasing.' });
  }

  // Persist compact context hash + interaction ID so subsequent turns are instant
  const coachMeta = {
    contextHash,
    interactionId: interactionId || previousInteractionId || null,
    context,
    updatedAt: new Date().toISOString(),
  };
  writeJsonFile(COACH_CONTEXT_FILE, coachMeta, false);
  if (isSupabaseEnabled()) {
    saveCoachContextToSupabase(coachMeta).catch((err) =>
      console.warn('[supabase] coach context save failed:', err.message)
    );
  }

  const hasTrainingSummary = Boolean(
    context.trainingSummary && typeof context.trainingSummary === 'object'
  );
  const runCritique = shouldRunCritique({
    mode: critiqueMode,
    enableSearch,
    questionText: latestUserText,
    hasTrainingSummary,
  });

  // Fast path: pure training questions with training data attached skip Critic for snappy replies
  if (!runCritique) {
    return sendJson(res, 200, {
      reply: draftReply,
      draftReply: null,
      critique: {
        score: null,
        verdict: 'fast_path',
        issues: [],
        strengths: [],
        critiqueNote: 'Fast 1-call reply grounded directly in your attached training data (Critic auto-skipped).',
      },
      sources: sources || [],
      model: usedModel || GEMINI_MODEL,
      interactionId,
      timings: { coachMs, critiqueMs: 0, totalMs: Date.now() - startedAt },
    });
  }

  // Step 2: Fast Independent Critic Agent (low thinking + 14s timeout + failover)
  const critiqueStart = Date.now();
  let critique = null;
  let finalReply = draftReply;
  try {
    const critiqueInput = [
      `ATHLETE CONTEXT:\n${contextJson}`,
      `ATHLETE QUESTION:\n${latestUserText}`,
      `COACH DRAFT ANSWER:\n${draftReply}`,
      'Review strictly and return the JSON object only.',
    ].join('\n\n');

    const { text: critiqueRaw } = await callGeminiInteraction({
      systemInstruction: CRITIQUE_SYSTEM_INSTRUCTION,
      input: critiqueInput,
      maxOutputTokens: 4096,
      thinkingLevel: 'low',
      enableSearch: false,
      timeoutMs: 20000,
    });

    const parsed = parseCritiqueJson(critiqueRaw, draftReply);
    if (parsed) {
      finalReply = parsed.finalReply;
      critique = {
        score: parsed.score,
        verdict: parsed.verdict,
        issues: parsed.issues,
        strengths: parsed.strengths,
        critiqueNote: parsed.critiqueNote,
      };
    }
  } catch (err) {
    critique = {
      score: null,
      verdict: 'skipped',
      issues: [],
      strengths: [],
      critiqueNote: err.statusCode === 504
        ? 'Critic timed out — showing Coach draft so you don’t have to wait.'
        : 'Critic pass was temporarily unavailable — showing Coach draft.',
    };
  }
  const critiqueMs = Date.now() - critiqueStart;

  return sendJson(res, 200, {
    reply: finalReply,
    draftReply: critique?.verdict === 'revised' ? draftReply : null,
    critique,
    sources: sources || [],
    model: usedModel || GEMINI_MODEL,
    interactionId,
    timings: { coachMs, critiqueMs, totalMs: Date.now() - startedAt },
  });
}

// ─── Request Router ──────────────────────────────────────────────────────────
const server = http.createServer(async (req, res) => {
  setCorsHeaders(req, res);

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    return res.end();
  }

  const url = new URL(req.url || '/', `http://localhost:${PORT}`);
  const pathname = url.pathname;

  try {
    // Auth status / login / logout (only enforced when APP_PASSCODE is set in env)
    if (req.method === 'GET' && pathname === '/api/auth/status') {
      return sendJson(res, 200, {
        required: Boolean(APP_PASSCODE),
        authenticated: verifySessionCookie(req),
      });
    }

    if (req.method === 'POST' && pathname === '/api/auth/login') {
      if (!APP_PASSCODE) return sendJson(res, 200, { ok: true, required: false });
      const body = await readJsonBody(req);
      const attempt = typeof body.passcode === 'string' ? body.passcode.trim() : '';
      const a = Buffer.from(attempt);
      const b = Buffer.from(APP_PASSCODE);
      const matches = a.length === b.length && crypto.timingSafeEqual(a, b);
      if (!matches) return sendJson(res, 401, { error: 'Incorrect passcode.' });
      res.setHeader('Set-Cookie', buildSessionCookieHeader(req, signSessionToken()));
      return sendJson(res, 200, { ok: true });
    }

    if (req.method === 'POST' && pathname === '/api/auth/logout') {
      res.setHeader('Set-Cookie', buildSessionCookieHeader(req, '', 0));
      return sendJson(res, 200, { ok: true });
    }

    // Health check + LAN URLs
    if (req.method === 'GET' && pathname === '/api/health') {
      return sendJson(res, 200, {
        ok: true,
        apiBaseUrl: STRAVA_API_BASE_URL,
        stravaConfigured: isStravaConfigured(),
        geminiConfigured: Boolean(GEMINI_API_KEY),
        supabaseEnabled: isSupabaseEnabled(),
        passcodeEnabled: Boolean(APP_PASSCODE),
        hasProductionBuild: fs.existsSync(path.join(BUILD_DIR, 'index.html')),
        lanUrls: getLanUrls(),
        connectedClients: sseClients.size,
      });
    }

    // Gate private API routes when APP_PASSCODE is enabled (health, webhooks & OAuth callback stay reachable)
    const isPublicApi =
      pathname === '/api/health' ||
      pathname === '/api/strava/webhook' ||
      pathname === '/api/strava/auth/callback' ||
      pathname.startsWith('/api/auth/');
    if (pathname.startsWith('/api/') && !isPublicApi && APP_PASSCODE && !verifySessionCookie(req)) {
      return sendJson(res, 401, { error: 'PASSCODE_REQUIRED', code: 'PASSCODE_REQUIRED' });
    }

    // Supabase connection diagnostics
    if (req.method === 'GET' && pathname === '/api/supabase/status') {
      const result = await testSupabaseConnection();
      return sendJson(res, result.ok || !result.enabled ? 200 : 502, result);
    }

    // Real-time Server-Sent Events stream (instant webhook pushes)
    if (req.method === 'GET' && pathname === '/api/events') {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
      });
      res.write(`event: connected\ndata: ${JSON.stringify({ ok: true, clients: sseClients.size + 1 })}\n\n`);
      sseClients.add(res);

      const keepAlive = setInterval(() => {
        try {
          res.write(': ping\n\n');
        } catch {
          clearInterval(keepAlive);
          sseClients.delete(res);
        }
      }, 25000);

      req.on('close', () => {
        clearInterval(keepAlive);
        sseClients.delete(res);
      });
      return;
    }

    // Strava status (never exposes secrets or tokens)
    if (req.method === 'GET' && pathname === '/api/strava/status') {
      const stored = await loadTokensWithCloudFallback();
      const cache = getValidActivitiesCache(null);
      return sendJson(res, 200, {
        configured: isStravaConfigured(),
        missingConfig: getMissingConfig(),
        connected: Boolean(stored?.refresh_token || BOOTSTRAP_REFRESH_TOKEN),
        connectionSource: stored?.refresh_token ? 'oauth' : BOOTSTRAP_REFRESH_TOKEN ? 'env_bootstrap' : null,
        athlete: stored?.athlete || null,
        scope: stored?.scope || null,
        expiresAt: stored?.expires_at || null,
        connectedAt: stored?.connected_at || null,
        redirectUri: STRAVA_REDIRECT_URI,
        apiBaseUrl: STRAVA_API_BASE_URL,
        scopes: STRAVA_SCOPES,
        lanUrls: getLanUrls(),
        webhook: {
          verifyTokenSet: Boolean(STRAVA_WEBHOOK_VERIFY_TOKEN),
          callbackUrl: STRAVA_WEBHOOK_CALLBACK_URL || null,
          recentEvents: (readJsonFile(WEBHOOK_LOG_FILE) || []).slice(0, 5),
        },
        cache: {
          maxRetentionDays: 7,
          fetchedAt: cache?.fetchedAt || null,
          expiresAt: cache?.expiresAt || null,
          activityCount: cache?.activities?.length || 0,
          rateLimit: cache?.rateLimit || null,
        },
      });
    }

    // Start OAuth 2.0 flow
    if (req.method === 'GET' && pathname === '/api/strava/auth/url') {
      if (!isStravaConfigured()) {
        return sendJson(res, 503, {
          error: `Missing ${getMissingConfig().join(', ')} in .env`,
          missingConfig: getMissingConfig(),
        });
      }
      prunePendingStates();
      const state = crypto.randomBytes(24).toString('hex');
      pendingStates.set(state, Date.now());

      const authParams = new URLSearchParams({
        client_id: STRAVA_CLIENT_ID,
        redirect_uri: STRAVA_REDIRECT_URI,
        response_type: 'code',
        approval_prompt: url.searchParams.get('force') === '1' ? 'force' : 'auto',
        scope: STRAVA_SCOPES,
        state,
      });
      const authUrl = `${STRAVA_OAUTH_AUTHORIZE_URL}?${authParams.toString()}`;
      if (url.searchParams.get('redirect') === '1') return sendRedirect(res, authUrl);
      return sendJson(res, 200, { url: authUrl });
    }

    // OAuth 2.0 callback
    if (req.method === 'GET' && pathname === '/api/strava/auth/callback') {
      const oauthError = url.searchParams.get('error');
      const targetBase =
        PUBLIC_BASE_URL ||
        (fs.existsSync(path.join(BUILD_DIR, 'index.html')) && process.env.SERVE_BUILD_ON_CALLBACK === '1'
          ? `http://localhost:${PORT}`
          : FRONTEND_URL);

      if (oauthError) {
        return sendRedirect(res, `${targetBase}/?strava=error&reason=${encodeURIComponent(oauthError)}`);
      }
      const state = url.searchParams.get('state') || '';
      const code = url.searchParams.get('code') || '';
      prunePendingStates();
      if (!state || !pendingStates.has(state)) {
        return sendRedirect(res, `${targetBase}/?strava=error&reason=invalid_state`);
      }
      pendingStates.delete(state);
      if (!code) return sendRedirect(res, `${targetBase}/?strava=error&reason=missing_code`);

      await exchangeAuthCode(code);
      clearStravaCaches();
      broadcastEvent('strava:connected', {});
      return sendRedirect(res, `${targetBase}/?strava=connected`);
    }

    // Disconnect & revoke via POST /oauth/revoke
    if (req.method === 'POST' && pathname === '/api/strava/disconnect') {
      const stored = await loadTokensWithCloudFallback();
      const revokeResult = await revokeRemoteToken(stored);
      clearAllStravaState();
      broadcastEvent('strava:disconnected', {});
      return sendJson(res, 200, {
        ok: true,
        revokedRemotely: revokeResult.revoked,
        warning: revokeResult.warning,
      });
    }

    // ─── Strava Webhook Endpoints (Instant Push!) ────────────────────────────
    // 1. Validation handshake (Strava sends GET ?hub.mode=subscribe&hub.verify_token=...&hub.challenge=...)
    if (req.method === 'GET' && pathname === '/api/strava/webhook') {
      const mode = url.searchParams.get('hub.mode');
      const token = url.searchParams.get('hub.verify_token');
      const challenge = url.searchParams.get('hub.challenge');
      if (mode === 'subscribe' && token === STRAVA_WEBHOOK_VERIFY_TOKEN && challenge) {
        return sendJson(res, 200, { 'hub.challenge': challenge });
      }
      return sendJson(res, 403, { error: 'Webhook verification failed.' });
    }

    // 2. Incoming Strava webhook event (activity create/update/delete, athlete deauth)
    if (req.method === 'POST' && pathname === '/api/strava/webhook') {
      const evt = await readJsonBody(req);
      // Respond 200 immediately per Strava's 2-second webhook requirement
      sendJson(res, 200, { received: true });

      recordWebhookEvent({
        object_type: evt.object_type,
        object_id: evt.object_id != null ? String(evt.object_id) : null,
        aspect_type: evt.aspect_type,
        owner_id: evt.owner_id != null ? String(evt.owner_id) : null,
        updates: evt.updates || null,
      });

      // Handle athlete deauthorization event
      if (evt.object_type === 'athlete' && evt.updates?.authorized === 'false') {
        clearAllStravaState();
        broadcastEvent('strava:disconnected', { reason: 'webhook_deauthorized' });
        return;
      }

      // Handle activity events: clear caches & push live SSE update to all clients
      if (evt.object_type === 'activity') {
        clearStravaCaches();
        broadcastEvent('strava:activity_event', {
          aspectType: evt.aspect_type,
          activityId: evt.object_id != null ? String(evt.object_id) : null,
          updates: evt.updates || null,
        });
      }
      return;
    }

    // 3. View current Strava webhook subscription(s)
    if (req.method === 'GET' && pathname === '/api/strava/webhook/subscriptions') {
      if (!isStravaConfigured()) {
        return sendJson(res, 503, { error: `Missing ${getMissingConfig().join(', ')} in .env` });
      }
      const query = new URLSearchParams({
        client_id: STRAVA_CLIENT_ID,
        client_secret: STRAVA_CLIENT_SECRET,
      });
      const apiRes = await fetch(`${STRAVA_API_BASE_URL}/push_subscriptions?${query.toString()}`);
      const data = await apiRes.json().catch(() => []);
      return sendJson(res, apiRes.ok ? 200 : apiRes.status, {
        subscriptions: Array.isArray(data) ? data : [],
        recentEvents: readJsonFile(WEBHOOK_LOG_FILE) || [],
        callbackUrl: STRAVA_WEBHOOK_CALLBACK_URL || null,
        ...(apiRes.ok ? {} : { error: data?.message || 'Could not list push subscriptions' }),
      });
    }

    // 4. Register a Strava webhook subscription (requires public HTTPS callback URL)
    if (req.method === 'POST' && pathname === '/api/strava/webhook/subscribe') {
      if (!isStravaConfigured()) {
        return sendJson(res, 503, { error: `Missing ${getMissingConfig().join(', ')} in .env` });
      }
      const body = await readJsonBody(req);
      const callbackUrl = (body.callbackUrl || STRAVA_WEBHOOK_CALLBACK_URL || '').trim();
      if (!callbackUrl || !/^https:\/\//.test(callbackUrl)) {
        return sendJson(res, 400, {
          error: 'A public HTTPS callbackUrl is required (e.g. from Cloudflare Tunnel or ngrok).',
        });
      }
      const form = new URLSearchParams({
        client_id: STRAVA_CLIENT_ID,
        client_secret: STRAVA_CLIENT_SECRET,
        callback_url: callbackUrl,
        verify_token: body.verifyToken || STRAVA_WEBHOOK_VERIFY_TOKEN,
      });
      const apiRes = await fetch(`${STRAVA_API_BASE_URL}/push_subscriptions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: form.toString(),
      });
      const data = await apiRes.json().catch(() => ({}));
      return sendJson(res, apiRes.ok ? 201 : apiRes.status, data);
    }

    // 5. Delete a webhook subscription
    const subDeleteMatch = pathname.match(/^\/api\/strava\/webhook\/subscriptions\/(\d+)$/);
    if (req.method === 'DELETE' && subDeleteMatch) {
      if (!isStravaConfigured()) {
        return sendJson(res, 503, { error: `Missing ${getMissingConfig().join(', ')} in .env` });
      }
      const query = new URLSearchParams({
        client_id: STRAVA_CLIENT_ID,
        client_secret: STRAVA_CLIENT_SECRET,
      });
      const apiRes = await fetch(
        `${STRAVA_API_BASE_URL}/push_subscriptions/${subDeleteMatch[1]}?${query.toString()}`,
        { method: 'DELETE' }
      );
      return sendJson(res, apiRes.ok ? 200 : apiRes.status, { ok: apiRes.ok });
    }

    // 6. Trigger a simulated webhook push locally (for testing SSE UI instantly)
    if (req.method === 'POST' && pathname === '/api/strava/webhook/test') {
      const evt = { object_type: 'activity', object_id: 'test', aspect_type: 'create', simulated: true };
      recordWebhookEvent(evt);
      broadcastEvent('strava:activity_event', {
        aspectType: 'create',
        activityId: 'test',
        simulated: true,
      });
      return sendJson(res, 200, { ok: true, clientsNotified: sseClients.size });
    }

    // ─── Strava Data Endpoints ───────────────────────────────────────────────
    if (req.method === 'GET' && pathname === '/api/strava/activities') {
      const pages = Math.min(5, Math.max(1, parseInt(url.searchParams.get('pages') || '3', 10)));
      const perPage = Math.min(200, Math.max(1, parseInt(url.searchParams.get('per_page') || '200', 10)));
      const forceRefresh = url.searchParams.get('refresh') === '1';
      const cacheKey = `p${pages}_pp${perPage}`;

      if (!forceRefresh) {
        const cached = getValidActivitiesCache(cacheKey);
        if (cached && cached.isFresh) {
          return sendJson(res, 200, {
            activities: cached.activities,
            cached: true,
            fetchedAt: cached.fetchedAt,
            expiresAt: cached.expiresAt,
            apiBaseUrl: STRAVA_API_BASE_URL,
            rateLimit: cached.rateLimit,
          });
        }
      }

      const all = [];
      let lastRateLimit = null;
      for (let page = 1; page <= pages; page++) {
        const { data, rateLimit } = await stravaGet(
          `/athlete/activities?per_page=${perPage}&page=${page}`
        );
        lastRateLimit = rateLimit || lastRateLimit;
        if (!Array.isArray(data)) break;
        all.push(...data.map(withStringIds));
        if (data.length < perPage) break;
      }

      const saved = saveActivitiesCache(cacheKey, all, lastRateLimit);
      return sendJson(res, 200, {
        activities: saved.activities,
        cached: false,
        fetchedAt: saved.fetchedAt,
        expiresAt: saved.expiresAt,
        apiBaseUrl: STRAVA_API_BASE_URL,
        rateLimit: saved.rateLimit,
      });
    }

    // Single activity detail
    const detailMatch = pathname.match(/^\/api\/strava\/activities\/(\d+)$/);
    if (req.method === 'GET' && detailMatch) {
      const idStr = detailMatch[1];
      const forceRefresh = url.searchParams.get('refresh') === '1';
      if (!forceRefresh) {
        const cached = getValidMapCache(DETAIL_CACHE_FILE, idStr, DETAIL_SOFT_TTL_MS);
        if (cached && cached.isFresh) {
          return sendJson(res, 200, {
            activity: cached.activity,
            cached: true,
            fetchedAt: cached.fetchedAt,
            expiresAt: cached.expiresAt,
          });
        }
      }
      const { data } = await stravaGet(`/activities/${idStr}`);
      const activity = withStringIds(data);
      const saved = saveMapCache(DETAIL_CACHE_FILE, idStr, { activity }, MAX_DETAIL_CACHE_ENTRIES);
      return sendJson(res, 200, {
        activity: saved.activity,
        cached: false,
        fetchedAt: saved.fetchedAt,
        expiresAt: saved.expiresAt,
      });
    }

    // Second-by-second Telemetry Streams (time, distance, heartrate, velocity_smooth, cadence, altitude)
    const streamsMatch = pathname.match(/^\/api\/strava\/activities\/(\d+)\/streams$/);
    if (req.method === 'GET' && streamsMatch) {
      const idStr = streamsMatch[1];
      const forceRefresh = url.searchParams.get('refresh') === '1';
      if (!forceRefresh) {
        const cached = getValidMapCache(STREAMS_CACHE_FILE, idStr, STREAMS_SOFT_TTL_MS);
        if (cached && cached.isFresh) {
          return sendJson(res, 200, { streams: cached.streams, cached: true, fetchedAt: cached.fetchedAt });
        }
      }
      const keys = 'time,distance,latlng,altitude,velocity_smooth,heartrate,cadence';
      const { data } = await stravaGet(`/activities/${idStr}/streams?keys=${keys}&key_by_type=true`);
      const streams = data && typeof data === 'object' ? data : {};
      const saved = saveMapCache(STREAMS_CACHE_FILE, idStr, { streams }, MAX_STREAMS_CACHE_ENTRIES);
      return sendJson(res, 200, { streams: saved.streams, cached: false, fetchedAt: saved.fetchedAt });
    }

    // Athlete profile (includes shoes & bikes gear list!)
    if (req.method === 'GET' && pathname === '/api/strava/athlete') {
      const { data } = await stravaGet('/athlete');
      const athlete = sanitizeAthlete(data);
      const stored = loadTokens();
      if (stored) saveTokens({ ...stored, athlete: data }, stored);
      return sendJson(res, 200, { athlete });
    }

    // Athlete HR / power zones
    if (req.method === 'GET' && pathname === '/api/strava/athlete/zones') {
      const { data } = await stravaGet('/athlete/zones');
      return sendJson(res, 200, { zones: data });
    }

    // ─── Persistent Storage (Supabase PostgreSQL + local .data mirror) ───────
    if (req.method === 'GET' && pathname === '/api/workouts') {
      if (isSupabaseEnabled()) {
        try {
          const remote = await loadWorkoutsFromSupabase();
          if (remote && (remote.template || Object.keys(remote.logsByDate || {}).length > 0)) {
            writeJsonFile(WORKOUTS_FILE, remote, false);
            return sendJson(res, 200, { ...remote, source: 'supabase' });
          }
        } catch (err) {
          console.warn('[supabase] workouts read failed, using local fallback:', err.message);
        }
      }
      const saved = readJsonFile(WORKOUTS_FILE);
      return sendJson(res, 200, { ...(saved || { template: null, logsByDate: {}, updatedAt: null }), source: 'local' });
    }

    if (req.method === 'PUT' && pathname === '/api/workouts') {
      const body = await readJsonBody(req);
      const next = {
        template: Array.isArray(body.template) ? body.template : null,
        logsByDate: body.logsByDate && typeof body.logsByDate === 'object' ? body.logsByDate : {},
        updatedAt: new Date().toISOString(),
      };
      writeJsonFile(WORKOUTS_FILE, next, false);
      let source = 'local';
      if (isSupabaseEnabled()) {
        try {
          next.updatedAt = await saveWorkoutsToSupabase(next);
          source = 'supabase';
        } catch (err) {
          console.warn('[supabase] workouts save failed, kept locally:', err.message);
        }
      }
      return sendJson(res, 200, { ...next, source });
    }

    if (req.method === 'GET' && pathname === '/api/state') {
      if (isSupabaseEnabled()) {
        try {
          const remote = await loadAppStateFromSupabase();
          if (remote && Object.keys(remote).length > 1) {
            writeJsonFile(APP_STATE_FILE, remote, false);
            return sendJson(res, 200, { ...remote, source: 'supabase' });
          }
        } catch (err) {
          console.warn('[supabase] state read failed, using local fallback:', err.message);
        }
      }
      const saved = readJsonFile(APP_STATE_FILE);
      return sendJson(res, 200, { ...(saved || { updatedAt: null }), source: 'local' });
    }

    if (req.method === 'PUT' && pathname === '/api/state') {
      const body = await readJsonBody(req);
      let prev = readJsonFile(APP_STATE_FILE) || {};
      // Hydrate from Supabase first when local mirror is empty so partial patches never wipe cloud keys
      if (isSupabaseEnabled() && Object.keys(prev).length <= 1) {
        try {
          const remote = await loadAppStateFromSupabase();
          if (remote && typeof remote === 'object') prev = remote;
        } catch {
          // keep local prev
        }
      }
      const next = { ...prev, ...body, updatedAt: new Date().toISOString() };
      writeJsonFile(APP_STATE_FILE, next, false);
      let source = 'local';
      if (isSupabaseEnabled()) {
        try {
          next.updatedAt = await saveAppStateToSupabase(next);
          source = 'supabase';
        } catch (err) {
          console.warn('[supabase] state save failed, kept locally:', err.message);
        }
      }
      return sendJson(res, 200, { ...next, source });
    }

    // Gemini nutrition meal analyzer (strictly separate from Strava data)
    if (req.method === 'POST' && pathname === '/api/gemini/analyze-meal') {
      return await handleGeminiAnalyzeMeal(req, res);
    }

    // Gemini Sports Coach agent (Me tab — guarded to sports/workouts/gym/nutrition)
    if (req.method === 'POST' && pathname === '/api/gemini/coach') {
      return await handleGeminiCoach(req, res);
    }

    // Clear saved coach interaction memory when user clicks Clear Chat
    if (req.method === 'POST' && pathname === '/api/gemini/coach/reset') {
      deleteFile(COACH_CONTEXT_FILE);
      if (isSupabaseEnabled()) {
        clearCoachContextInSupabase().catch(() => {});
      }
      return sendJson(res, 200, { ok: true });
    }

    // Serve built React app (for desktop EXE & phone LAN access)
    if (req.method === 'GET' && !pathname.startsWith('/api/')) {
      if (serveStatic(req, res, pathname)) return;
    }

    return sendJson(res, 404, { error: `Unknown API route: ${req.method} ${pathname}` });
  } catch (err) {
    const status = err.statusCode || 500;
    const isAuthError = err.message === 'STRAVA_NOT_CONNECTED' || err.message === 'STRAVA_REAUTH_REQUIRED';
    return sendJson(res, status, {
      error: err.message || 'Internal server error',
      ...(isAuthError ? { code: err.message } : {}),
      ...(err.rateLimit ? { rateLimit: err.rateLimit } : {}),
      ...(err.retryAfter ? { retryAfter: err.retryAfter } : {}),
    });
  }
});

server.listen(PORT, HOST, () => {
  const missing = getMissingConfig();
  const lanUrls = getLanUrls();
  console.log(`[runnalyze] server listening on http://localhost:${PORT}`);
  if (lanUrls.length > 0) {
    console.log(`[runnalyze] phone LAN access: ${lanUrls.join(', ')}`);
  }
  console.log(`[runnalyze] API base URL: ${STRAVA_API_BASE_URL}`);
  console.log(`[runnalyze] Callback URI: ${STRAVA_REDIRECT_URI}`);
  console.log(`[runnalyze] Webhook endpoint: /api/strava/webhook (verify token configured)`);
  if (fs.existsSync(path.join(BUILD_DIR, 'index.html'))) {
    console.log(`[runnalyze] Serving production build from ${BUILD_DIR}`);
  }
  if (missing.length > 0) {
    console.warn(`[runnalyze] Missing env vars: ${missing.join(', ')} (add them to .env)`);
  }
  if (!GEMINI_API_KEY) {
    console.warn('[runnalyze] GEMINI_API_KEY not set — AI nutrition logging will be disabled.');
  }
  if (isSupabaseEnabled()) {
    testSupabaseConnection().then((r) => {
      if (r.ok) {
        console.log(`[runnalyze] Supabase PostgreSQL: connected (${r.url})`);
      } else {
        console.warn(`[runnalyze] Supabase PostgreSQL error: ${r.error} (falling back to local .data/)`);
      }
    });
  } else {
    console.log('[runnalyze] Storage: local .data/ JSON files (add SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY to enable cloud Postgres)');
  }
  if (APP_PASSCODE) {
    console.log('[runnalyze] Passcode lock: ENABLED (APP_PASSCODE set)');
  }
});
