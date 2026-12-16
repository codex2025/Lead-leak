// The check after publishing: is the site still up, do the new pages load, and did the score hold?
// If not, the agent undoes its own change.

import { safeFetch } from './safeFetch.js';
import { scan } from '../api/scan.js';

/** A small drop can come from one slower response, so only a real fall counts. */
export const SCORE_TOLERANCE = 3;
const BROKEN = /There has been a critical error on this website|<b>Fatal error<\/b>|Parse error: syntax error/i;

export async function snapshot(origin, pages = [], { fetchImpl = safeFetch, scanImpl = scan } = {}) {
  const load = async (url) => {
    try {
      const r = await fetchImpl(url, { timeoutMs: 10_000 });
      return { url, status: r.status, broken: BROKEN.test(r.body || '') };
    } catch {
      return { url, status: 0, broken: false };
    }
  };
  // The extra word keeps a page cache from answering with the old copy.
  const fresh = (url) => `${url}${url.includes('?') ? '&' : '?'}ll_check=${Date.now()}`;
  const [home, ...rest] = await Promise.all([load(fresh(`${origin}/`)), ...pages.filter((u) => u.startsWith(origin)).map((u) => load(fresh(u)))]);
  let score = null;
  if (home.status === 200) {
    try { score = (await scanImpl(origin)).score ?? null; } catch { score = null; }
  }
  return { home, pages: rest, score };
}

export function judge(before, after) {
  // Without a good look before publishing there is nothing to compare with, so nothing is undone.
  if (before.home.status !== 200 || before.home.broken) return { checked: false, ok: true, problems: [], before: before.score, after: after.score };
  const problems = [];
  if (after.home.status !== 200 || after.home.broken) problems.push('The home page stopped loading properly.');
  const bad = after.pages.filter((p) => p.status !== 200 || p.broken).length;
  if (bad) problems.push(`${bad} new page${bad > 1 ? 's' : ''} did not load.`);
  if (before.score != null && after.score != null && after.score < before.score - SCORE_TOLERANCE) {
    problems.push(`The score fell from ${before.score} to ${after.score}.`);
  }
  return { checked: true, ok: !problems.length, problems, before: before.score, after: after.score };
}
