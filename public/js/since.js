// "Since your last check": what was fixed between two comparisons of the same website and words.
// The previous result is kept in this browser only (localStorage), per website and keyword.
import { h, tone, longDate } from './dom.js';
import { section } from './parts.js';

export const snapKey = (data) => `ll_snap:${data.comparison.sites[0].host}|${(data.input?.keyword || '').toLowerCase()}`;

export function snapshot(data) {
  const me = data.comparison.ranking.find((s) => s.index === 0);
  return {
    at: data.comparedAt,
    score: Math.round(me.score),
    rank: me.rank,
    tie: me.tie,
    of: data.comparison.siteCount,
    position: data.search?.yourPosition || null,
    checks: Object.fromEntries(data.reports[0].checks.filter((c) => !c.unknown).map((c) => [c.id, { status: c.status, title: c.title }])),
    offers: Object.fromEntries(data.comparison.features.map((f) => [f.id, { label: f.label, v: f.values[0] }])),
  };
}

export function loadSnapshot(key) {
  try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch { return null; }
}
export function saveSnapshot(key, snap) {
  try { localStorage.setItem(key, JSON.stringify(snap)); } catch { /* storage full or blocked: the comparison still works */ }
}

/** What changed between the previous snapshot and now. */
export function diff(prev, now) {
  const fixed = [];
  const worse = [];
  for (const [id, was] of Object.entries(prev.checks)) {
    const is = now.checks[id];
    if (!is) continue;
    if (was.status !== 'pass' && is.status === 'pass') fixed.push({ before: was.title, after: is.title });
    else if (was.status === 'pass' && is.status !== 'pass') worse.push({ before: was.title, after: is.title });
  }
  for (const [id, was] of Object.entries(prev.offers)) {
    if (prev.checks[id] || now.checks[id]) continue; // already counted as a check
    const is = now.offers[id];
    if (was.v === 'no' && is?.v === 'yes') fixed.push({ before: `No ${was.label.toLowerCase()}`, after: `${was.label}: now offered` });
  }
  const open = Object.values(now.checks).filter((c) => c.status !== 'pass').length;
  return { fixed, worse, open };
}

export function sinceSection(data) {
  const prev = data.previous;
  if (!prev) return null;
  const now = snapshot(data);
  const d = diff(prev, now);
  const moved = now.score - prev.score;
  const rank = (s) => `${s.tie ? '=' : ''}${s.rank}`;
  const figure = (label, value, cls) => h('div', {}, h('dt', { text: label }), h('dd', { class: cls }, value));
  return section('since', 'Since your last check', `Compared with ${longDate(prev.at)}, same website and search words.`,
    h('dl', { class: 'figures since-figures' },
      figure('Score', `${prev.score} → ${now.score}`, moved > 0 ? 'good' : moved < 0 ? 'bad' : ''),
      figure('Rank', `${rank(prev)} → ${rank(now)}`, now.rank < prev.rank ? 'good' : now.rank > prev.rank ? 'bad' : ''),
      figure('Problems fixed', String(d.fixed.length), d.fixed.length ? 'good' : ''),
      figure('Still to fix', String(d.open), d.open ? tone(40) : 'good')),
    d.fixed.length
      ? h('ul', { class: 'fixed-list' }, d.fixed.map((f) => h('li', {}, h('span', { class: 'tick', 'aria-hidden': 'true', text: '✓' }), h('span', {}, h('s', { text: f.before }), ' → ', h('b', { text: f.after })))))
      : h('p', { class: 'empty', text: 'Nothing new was fixed since then.' }),
    d.worse.length ? h('p', { class: 'aside bad', text: `Got worse: ${d.worse.map((w) => w.after).join('; ')}.` }) : null);
}
