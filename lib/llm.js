// Optional wording by a language model. Any OpenAI-compatible endpoint works: Groq and Google
// Gemini both have free tiers, and a local server (Ollama, LM Studio) works too. Without a key the
// agent falls back to fixed templates, so nothing depends on this being set up.
//
//   LLM_API_KEY   the key (set it in Vercel, never in code)
//   LLM_BASE_URL  default https://api.groq.com/openai/v1
//                 Gemini: https://generativelanguage.googleapis.com/v1beta/openai
//   LLM_MODEL     default llama-3.3-70b-versatile (Gemini: gemini-2.0-flash)

export const llmConfigured = () => Boolean(process.env.LLM_API_KEY);

export async function llmJson(system, user, { timeoutMs = 25_000, fetchImpl = fetch } = {}) {
  const base = (process.env.LLM_BASE_URL || 'https://api.groq.com/openai/v1').replace(/\/$/, '');
  const res = await fetchImpl(`${base}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.LLM_API_KEY}` },
    body: JSON.stringify({
      model: process.env.LLM_MODEL || 'llama-3.3-70b-versatile',
      temperature: 0.4,
      response_format: { type: 'json_object' },
      messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
    }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`The language model answered ${res.status}.`);
  const data = await res.json();
  const text = data?.choices?.[0]?.message?.content;
  if (!text) throw new Error('The language model returned nothing.');
  return JSON.parse(text);
}
