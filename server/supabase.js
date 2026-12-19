/**
 * Zero-dependency Supabase PostgreSQL adapter using PostgREST (built-in fetch).
 * Server-side only: uses SUPABASE_SERVICE_ROLE_KEY so RLS stays locked down.
 * Gracefully disables itself if env vars are not set (falls back to local .data/*.json).
 */

function normalizeSupabaseUrl(raw) {
  let url = (raw || '').trim().replace(/\/+$/, '');
  // Auto-convert pasted dashboard URLs like https://supabase.com/dashboard/project/<ref>
  const dashMatch = url.match(/supabase\.com\/dashboard\/project\/([a-z0-9]+)/i);
  if (dashMatch) {
    url = `https://${dashMatch[1]}.supabase.co`;
  }
  // Strip accidentally pasted /rest/v1 suffix
  url = url.replace(/\/rest\/v1$/i, '');
  return url;
}

function getConfig() {
  const url = normalizeSupabaseUrl(process.env.SUPABASE_URL);
  const key = (
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SECRET_KEY ||
    ''
  ).trim();
  return {
    url,
    key,
    enabled: Boolean(url && key),
  };
}

function isSupabaseEnabled() {
  return getConfig().enabled;
}

function buildHeaders(key, extra = {}) {
  return {
    apikey: key,
    Authorization: `Bearer ${key}`,
    'Content-Type': 'application/json',
    ...extra,
  };
}

async function restRequest(path, options = {}) {
  const { url, key, enabled } = getConfig();
  if (!enabled) return null;

  const res = await fetch(`${url}/rest/v1/${path}`, {
    ...options,
    headers: buildHeaders(key, options.headers || {}),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Supabase REST HTTP ${res.status}: ${errText.slice(0, 200)}`);
  }

  if (res.status === 204) return null;
  const text = await res.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(
      `Expected JSON from Supabase (${url}/rest/v1/...) but received HTML/text. Check SUPABASE_URL uses https://<project-ref>.supabase.co (not the dashboard URL).`
    );
  }
}

async function testSupabaseConnection() {
  const cfg = getConfig();
  if (!cfg.enabled) return { enabled: false, ok: false, error: 'Not configured' };
  try {
    await restRequest('runnalyze_app_state?id=eq.primary&select=id,updated_at', { method: 'GET' });
    return { enabled: true, ok: true, url: cfg.url };
  } catch (err) {
    return { enabled: true, ok: false, url: cfg.url, error: err.message };
  }
}

// ─── Workouts (template + date-stamped logsByDate) ───────────────────────────
async function loadWorkoutsFromSupabase() {
  const rows = await restRequest(
    'runnalyze_workouts?id=eq.primary&select=template,logs_by_date,updated_at',
    { method: 'GET' }
  );
  const row = Array.isArray(rows) ? rows[0] : null;
  if (!row) return null;
  return {
    template: Array.isArray(row.template) ? row.template : null,
    logsByDate: row.logs_by_date && typeof row.logs_by_date === 'object' ? row.logs_by_date : {},
    updatedAt: row.updated_at || null,
  };
}

async function saveWorkoutsToSupabase({ template, logsByDate }) {
  const updatedAt = new Date().toISOString();
  await restRequest('runnalyze_workouts?on_conflict=id', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify({
      id: 'primary',
      template: Array.isArray(template) ? template : null,
      logs_by_date: logsByDate && typeof logsByDate === 'object' ? logsByDate : {},
      updated_at: updatedAt,
    }),
  });
  return updatedAt;
}

// ─── Full App State (nutrition logs, profile, shoe limits, coach chat) ───────
async function loadAppStateFromSupabase() {
  const rows = await restRequest(
    'runnalyze_app_state?id=eq.primary&select=data,updated_at',
    { method: 'GET' }
  );
  const row = Array.isArray(rows) ? rows[0] : null;
  if (!row) return null;
  const data = row.data && typeof row.data === 'object' ? row.data : {};
  return { ...data, updatedAt: row.updated_at || null };
}

async function saveAppStateToSupabase(mergedData) {
  const updatedAt = new Date().toISOString();
  const payload = { ...mergedData };
  delete payload.updatedAt;
  await restRequest('runnalyze_app_state?on_conflict=id', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify({
      id: 'primary',
      data: payload,
      updated_at: updatedAt,
    }),
  });
  return updatedAt;
}

// ─── Coach Context Memory ────────────────────────────────────────────────────
async function loadCoachContextFromSupabase() {
  const rows = await restRequest(
    'runnalyze_coach_context?id=eq.primary&select=context_hash,interaction_id,context,updated_at',
    { method: 'GET' }
  );
  const row = Array.isArray(rows) ? rows[0] : null;
  if (!row) return null;
  return {
    contextHash: row.context_hash || null,
    interactionId: row.interaction_id || null,
    context: row.context || {},
    updatedAt: row.updated_at || null,
  };
}

async function saveCoachContextToSupabase({ contextHash, interactionId, context }) {
  const updatedAt = new Date().toISOString();
  await restRequest('runnalyze_coach_context?on_conflict=id', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify({
      id: 'primary',
      context_hash: contextHash || null,
      interaction_id: interactionId || null,
      context: context || {},
      updated_at: updatedAt,
    }),
  });
  return updatedAt;
}

async function clearCoachContextInSupabase() {
  await restRequest('runnalyze_coach_context?id=eq.primary', { method: 'DELETE' });
}

// ─── Webhook Event Log ───────────────────────────────────────────────────────
async function insertWebhookEventToSupabase(evt) {
  await restRequest('runnalyze_webhook_events', {
    method: 'POST',
    headers: { Prefer: 'return=minimal' },
    body: JSON.stringify({
      object_type: evt.object_type || null,
      object_id: evt.object_id || null,
      aspect_type: evt.aspect_type || null,
      owner_id: evt.owner_id || null,
      updates: evt.updates || null,
      simulated: Boolean(evt.simulated),
    }),
  });
}

// ─── Server-Only Strava OAuth Tokens (for ephemeral cloud hosts like Render) ─
async function loadStravaTokensFromSupabase() {
  const rows = await restRequest(
    'runnalyze_strava_tokens?id=eq.primary&select=tokens,updated_at',
    { method: 'GET' }
  );
  const row = Array.isArray(rows) ? rows[0] : null;
  if (!row || !row.tokens || typeof row.tokens !== 'object' || !row.tokens.refresh_token) {
    return null;
  }
  return row.tokens;
}

async function saveStravaTokensToSupabase(tokens) {
  await restRequest('runnalyze_strava_tokens?on_conflict=id', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify({
      id: 'primary',
      tokens: tokens || {},
      updated_at: new Date().toISOString(),
    }),
  });
}

async function clearStravaTokensInSupabase() {
  await restRequest('runnalyze_strava_tokens?id=eq.primary', { method: 'DELETE' });
}

module.exports = {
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
};
