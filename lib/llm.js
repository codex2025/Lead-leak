// The agent's language models. The owner picks one on screen; only the models set up here are offered,
// and the browser can only name one, never supply an address or a key. Without any, the agent falls
// back to fixed templates, so nothing breaks.
//
// LeadLeak's own AI (any OpenAI-compatible endpoint):
//   LLM_BASE_URL    default https://api.groq.com/openai/v1
//                   Ollama on this computer: http://127.0.0.1:11434/v1 (no key needed)
//   LLM_API_KEY     the key for a hosted model
//   LLM_MODEL       default llama-3.3-70b-versatile, or qwen2.5:7b on this computer
//   LLM_TIMEOUT_MS  optional
//
// Other choices, each offered only when its key is set (in .env.local or Vercel, never in code):
//   OPENROUTER_API_KEY, OPENROUTER_MODEL (up to three ids, comma separated; the next is used if one fails)
//   OPENCODE_API_KEY and OPENCODE_MODEL  (paid models: OpenCode's free ones only work inside OpenCode)

const base = () => (process.env.LLM_BASE_URL || 'https://api.groq.com/openai/v1').replace(/\/$/, '');
export const llmLocal = () => /^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?(\/|$)/.test(base());
export const llmModel = () => process.env.LLM_MODEL || (llmLocal() ? 'qwen2.5:7b' : 'llama-3.3-70b-versatile');

// Timed on 2026-12-16: the first finished every job; the others are tried if it fails.
const OPENROUTER_FREE = 'nvidia/nemotron-3-ultra-550b-a55b:free,z-ai/glm-5.3:free,openrouter/free';

/** Every model that is ready to use, LeadLeak's own first. */
export function providers() {
  const env = process.env;
  const list = [];
  if (env.LLM_API_KEY || llmLocal()) {
    list.push({ id: 'leadleak', label: 'LeadLeak AI', base: base(), key: env.LLM_API_KEY, models: [llmModel()], local: llmLocal() });
  }
  if (env.OPENROUTER_API_KEY) {
    const models = (env.OPENROUTER_MODEL || OPENROUTER_FREE).split(',').map((m) => m.trim()).filter(Boolean).slice(0, 3);
    // Reasoning models think for a long time by default; this copy does not need it.
    list.push({ id: 'openrouter', label: 'OpenRouter', base: 'https://openrouter.ai/api/v1', key: env.OPENROUTER_API_KEY, models, extra: { reasoning: { effort: 'low' } }, timeoutMs: 80_000 });
  }
  if (env.OPENCODE_API_KEY && env.OPENCODE_MODEL) {
    list.push({ id: 'opencode', label: 'OpenCode Zen', base: 'https://opencode.ai/inference/openai/v1', key: env.OPENCODE_API_KEY, models: [env.OPENCODE_MODEL] });
  }
  return list;
}

/** What the browser is told: names only. */
export const modelChoices = () => providers().map((p) => ({ id: p.id, label: p.label, model: p.models[0], local: Boolean(p.local) }));
export const llmConfigured = () => providers().length > 0;

/** Models do not always answer with bare JSON: drop any thinking aloud and code fences around it. */
export function readJson(text) {
  const clean = String(text || '').replace(/<think>[\s\S]*?<\/think>/g, '');
  const from = clean.indexOf('{');
  const to = clean.lastIndexOf('}');
  if (from < 0 || to < from) throw new Error('it did not answer in the expected form');
  return JSON.parse(clean.slice(from, to + 1));
}

export async function llmJson(system, user, { provider, timeoutMs, fetchImpl = fetch } = {}) {
  const p = provider || providers()[0] || { label: 'The language model', base: base(), key: process.env.LLM_API_KEY, models: [llmModel()] };
  // A model on this computer is slower, above all on its first answer while it loads.
  const limit = timeoutMs || p.timeoutMs || Number(process.env.LLM_TIMEOUT_MS) || (p.local ? 120_000 : 45_000);
  const signal = AbortSignal.timeout(limit);
  const send = (json) => fetchImpl(`${p.base}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(p.key ? { Authorization: `Bearer ${p.key}` } : {}) },
    body: JSON.stringify({
      model: p.models[0],
      ...(p.models.length > 1 ? { models: p.models } : {}),
      temperature: 0.3,
      ...(json ? { response_format: { type: 'json_object' } } : {}),
      ...p.extra,
      messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
    }),
    signal,
  });
  let res = await send(true);
  if (res.status === 400) res = await send(false); // some models refuse the JSON setting
  const data = await res.json().catch(() => null);
  // Free models can queue for minutes: say so instead of "returned nothing".
  if (signal.aborted) throw new Error(`${p.label} took longer than ${Math.round(limit / 1000)} seconds`);
  if (!res.ok) {
    const why = String(data?.error?.message || '').slice(0, 160);
    throw new Error(`${p.label} answered ${res.status}${why ? `: ${why}` : ''}`);
  }
  const text = data?.choices?.[0]?.message?.content;
  if (!text) throw new Error(`${p.label} returned nothing`);
  return readJson(text);
}
