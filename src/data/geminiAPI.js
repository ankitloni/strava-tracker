const API_PREFIX = process.env.REACT_APP_API_BASE_URL || '/api';

// Routes meal parsing through the local server proxy so GEMINI_API_KEY stays off the browser.
export async function analyzeMeal(description) {
  const trimmed = (description || '').trim();
  if (!trimmed) {
    throw new Error('Please describe what you ate first.');
  }

  const response = await fetch(`${API_PREFIX}/gemini/analyze-meal`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ description: trimmed }),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || `Gemini proxy error (HTTP ${response.status})`);
  }

  if (!Array.isArray(data.items)) {
    throw new Error('Could not parse Gemini response as a food array.');
  }
  return data.items;
}

// Multi-turn sports/nutrition coach + Critique verifier routed through the server proxy.
export async function askSportsCoach(
  messages,
  context = {},
  previousInteractionId = null,
  critiqueMode = 'auto',
  enableSearch = false
) {
  const response = await fetch(`${API_PREFIX}/gemini/coach`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      messages,
      context,
      previousInteractionId,
      critiqueMode,
      enableSearch,
    }),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || `Coach proxy error (HTTP ${response.status})`);
  }
  return {
    reply: data.reply,
    draftReply: data.draftReply || null,
    critique: data.critique || null,
    sources: Array.isArray(data.sources) ? data.sources : [],
    timings: data.timings || null,
    model: data.model,
    interactionId: data.interactionId || null,
  };
}

export async function resetCoachMemory() {
  await fetch(`${API_PREFIX}/gemini/coach/reset`, { method: 'POST' }).catch(() => {});
}
