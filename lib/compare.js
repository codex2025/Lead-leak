// Compares one client site with its competitors using the single-site reports from analyzeSite().
// Pure and deterministic. Method (docs/04-methodology.md §5, simplified for the MVP):
//  - only checks that were measured on EVERY site count (the "common basis"), so nobody is
//    rewarded or punished for what the scanner could not see;
//  - score = weighted share of points on that basis (pass 1, warn 0.5, fail 0);
//  - sites within TIE_POINTS of their group's leader share a rank;
//  - the gap to each site above splits exactly into per-check contributions;
//  - the path to the next rank picks fixes with the most points per minute of effort.
import { CATEGORIES } from './analyze.js';
import { OFFERS } from './offers.js';

export const TIE_POINTS = 3;
const VALUE = { pass: 1, warn: 0.5, fail: 0 };
// Checks that only appear when a problem is found: absence means "no problem".
const IMPLICIT_PASS = { form_security: { weight: 2, category: 'trust', title: 'Form sends details securely' } };
// Opinion rather than a leak: shown in site details, never used to rank.
const EXCLUDED = new Set(['email_exposed']);

export const FEATURES = [
  { id: 'click_to_call', label: 'Tap-to-call phone number' },
  { id: 'whatsapp', label: 'WhatsApp chat link' },
  { id: 'contact_form', label: 'Enquiry form' },
  { id: 'map', label: 'Map or directions' },
  { id: 'https', label: 'Secure (HTTPS)' },
  { id: 'viewport', label: 'Set up for phones' },
  { id: 'share_preview', label: 'Preview when shared on WhatsApp' },
  { id: 'local_schema', label: 'Business details for Google' },
  { id: 'analytics', label: 'Measures visitors' },
];

export function displayName(report) {
  const host = hostOf(report);
  // Page titles are often search phrases ("Best Gold Shop in …"), so only use a part of the title
  // that matches the web address; otherwise the address is the clearest name.
  const flat = (s) => String(s).toLowerCase().replace(/[^a-z0-9]/g, '');
  const labels = host.split('.').slice(0, -1); // drop the ending, then a second-level one like "co"
  if (labels.length > 1 && /^(co|com|net|org|ac)$/.test(labels.at(-1))) labels.pop();
  const brand = flat(labels.at(-1) || host);
  // "Zaveri Bros" matches zaveribros; "Buy Indian Jewellery at Zaveri Bros" is a slogan, not a name.
  const part = String(report.title || '').split(/\s*[|–—·:,]\s*|\s-\s/).map((s) => s.trim())
    .find((s) => flat(s).length >= 3 && s.length <= 40 && (brand.includes(flat(s)) || (flat(s).includes(brand) && flat(s).length <= brand.length + 10)));
  return part || host;
}

export function hostOf(report) {
  try { return new URL(report.url).hostname.replace(/^www\./, ''); } catch { return report.url; }
}

/** Effort text like "5 min", "1 hr", "1–2 hrs" → minutes (upper bound); unknown → 30. */
export function effortMinutes(effort) {
  const s = String(effort || '').toLowerCase();
  const nums = (s.match(/\d+(?:\.\d+)?/g) || []).map(Number);
  if (!nums.length) return 30;
  const n = Math.max(...nums);
  return /hr|hour/.test(s) ? Math.round(n * 60) : Math.round(n);
}

/** Map of check id → { status, value, weight, category, check } for checks that can be scored. */
function scorableChecks(report) {
  const out = new Map();
  for (const c of report.checks) {
    if (EXCLUDED.has(c.id) || c.unknown || !(c.status in VALUE) || !(c.weight > 0)) continue;
    out.set(c.id, { status: c.status, value: VALUE[c.status], weight: c.weight, category: c.category, check: c });
  }
  for (const [id, def] of Object.entries(IMPLICIT_PASS)) {
    const hasForm = report.checks.some((c) => c.id === 'contact_form' && !c.unknown && c.status !== 'fail');
    if (!out.has(id) && hasForm) out.set(id, { status: 'pass', value: 1, weight: def.weight, category: def.category, check: { id, title: def.title, category: def.category, status: 'pass', weight: def.weight } });
  }
  return out;
}

/**
 * @param {object} client analyzeSite() report for the client
 * @param {object[]} competitors analyzeSite() reports for competitors
 */
export function compareSites(client, competitors) {
  const reports = [client, ...competitors];
  const sites = reports.map((r, i) => ({ index: i, role: i === 0 ? 'client' : 'competitor', name: displayName(r), host: hostOf(r), url: r.url, singleScore: r.score }));
  // Two sites with the same title would be indistinguishable: show their addresses instead.
  const names = sites.map((s) => s.name);
  sites.forEach((s) => { if (names.filter((n) => n === s.name).length > 1) s.name = s.host; });
  const maps = reports.map(scorableChecks);

  // Common basis: measured on every site. Order follows the client's report for stable output.
  const basis = [...maps[0].keys()].filter((id) => maps.every((m) => m.has(id)));
  const weightOf = (id) => maps[0].get(id).weight;
  const totalW = basis.reduce((a, id) => a + weightOf(id), 0);
  const clientScorable = maps[0].size;

  const pointsOf = (m) => basis.reduce((a, id) => a + weightOf(id) * m.get(id).value, 0);
  const scores = maps.map((m) => (totalW ? (100 * pointsOf(m)) / totalW : 0));

  // Category scores on the same basis.
  const categories = CATEGORIES.map((cat) => {
    const ids = basis.filter((id) => maps[0].get(id).category === cat.id);
    const w = ids.reduce((a, id) => a + weightOf(id), 0);
    const values = maps.map((m) => (w ? (100 * ids.reduce((a, id) => a + weightOf(id) * m.get(id).value, 0)) / w : null));
    return { id: cat.id, title: cat.title, checks: ids.length, scores: values, ranks: rankScores(values, 5) };
  });

  const ranks = rankScores(scores, TIE_POINTS);
  const ranking = sites.map((s, i) => ({ ...s, score: scores[i], rank: ranks[i].rank, tie: ranks[i].tie }))
    .sort((a, b) => b.score - a.score || a.index - b.index);

  const clientRank = ranks[0].rank;
  // Sites clearly ahead of the client (not tied with it), closest first.
  const ahead = ranking.filter((s) => s.index !== 0 && s.rank < clientRank).sort((a, b) => a.score - b.score);

  const contribution = (id, vHigh, vLow) => (100 * weightOf(id) * (vHigh - vLow)) / totalW;
  const gaps = ahead.map((s) => {
    const m = maps[s.index];
    const contributions = basis.map((id) => ({ id, points: contribution(id, m.get(id).value, maps[0].get(id).value), title: m.get(id).check.title, clientTitle: maps[0].get(id).check.title }))
      .filter((c) => Math.abs(c.points) > 1e-12)
      .sort((a, b) => b.points - a.points);
    return { siteIndex: s.index, name: s.name, total: scores[s.index] - scores[0], ahead: contributions.filter((c) => c.points > 0), behind: contributions.filter((c) => c.points < 0) };
  });

  // Fixes available to the client, best value first.
  const fixes = basis.filter((id) => maps[0].get(id).value < 1).map((id) => {
    const c = maps[0].get(id).check;
    const minutes = effortMinutes(c.effort);
    const gain = contribution(id, 1, maps[0].get(id).value);
    const value = maps[0].get(id).value;
    const competitorsPassing = maps.slice(1).filter((m) => m.get(id).value > value).length; // "do better than you"
    return { id, title: c.title, fix: c.fix || c.why || '', status: c.status, minutes, gain, competitorsPassing };
  }).sort((a, b) => b.gain / b.minutes - a.gain / a.minutes || b.gain - a.gain || a.id.localeCompare(b.id));

  const pathTo = (target) => {
    if (!target) return null;
    const needed = scores[target.index] + TIE_POINTS + 0.01 - scores[0];
    const chosen = [];
    let got = 0;
    for (const f of fixes) { if (got >= needed) break; chosen.push(f); got += f.gain; }
    return { siteIndex: target.index, name: target.name, pointsNeeded: needed, reachable: got >= needed, fixes: chosen, minutes: chosen.reduce((a, f) => a + f.minutes, 0) };
  };
  const leader = ranking[0].index === 0 || ranking[0].rank === clientRank ? null : ranking[0];
  const next = ahead[0] || null;

  const features = FEATURES.map((f) => ({
    ...f,
    values: reports.map((r) => {
      const c = r.checks.find((x) => x.id === f.id);
      if (!c || c.unknown) return 'unknown';
      if (f.id === 'contact_form') return c.status === 'fail' ? 'no' : 'yes';
      return c.status === 'pass' ? 'yes' : 'no';
    }),
  }));

  const competitorCount = competitors.length;
  const strengths = basis.filter((id) => maps[0].get(id).value === 1)
    .map((id) => ({ id, title: maps[0].get(id).check.title, competitorsMissing: maps.slice(1).filter((m) => m.get(id).value < 1).length }))
    .filter((s) => s.competitorsMissing > 0 && s.competitorsMissing * 2 >= competitorCount)
    .sort((a, b) => b.competitorsMissing - a.competitorsMissing || weightOf(b.id) - weightOf(a.id));
  const weaknesses = fixes.filter((f) => f.competitorsPassing > 0)
    .sort((a, b) => b.competitorsPassing - a.competitorsPassing || b.gain - a.gain);

  // What each site offers visitors, and the two lists an owner asks for.
  for (const o of OFFERS) {
    features.push({ id: o.id, label: o.label, values: reports.map((r) => {
      const v = r.offers ? r.offers[o.id] : null;
      return v === true ? 'yes' : v === false ? 'no' : 'unknown';
    }) });
  }
  const who = (f, want) => f.values.slice(1).map((v, i) => (v === want ? sites[i + 1].name : null)).filter(Boolean);
  const theyHave = features.filter((f) => f.values[0] === 'no').map((f) => ({ id: f.id, label: f.label, names: who(f, 'yes') }))
    .filter((f) => f.names.length).sort((a, b) => b.names.length - a.names.length);
  const youHave = features.filter((f) => f.values[0] === 'yes').map((f) => ({ id: f.id, label: f.label, names: who(f, 'no') }))
    .filter((f) => f.names.length).sort((a, b) => b.names.length - a.names.length);
  const working = client.checks.filter((c) => c.status === 'pass').map((c) => c.title);
  const broken = client.checks.filter((c) => c.status !== 'pass' && !c.unknown).sort((a, b) => (a.status === 'fail' ? 0 : 1) - (b.status === 'fail' ? 0 : 1) || b.weight - a.weight).map((c) => c.title);

  return {
    theyHave, youHave, working, broken,
    method: { version: 'mvp-1', tiePoints: TIE_POINTS, basisChecks: basis.length, clientScorableChecks: clientScorable,
      provisional: clientScorable > 0 && basis.length / clientScorable < 0.6, excluded: [...EXCLUDED] },
    sites, scores, ranking, clientRank, siteCount: reports.length,
    categories, gaps, fixes,
    paths: { next: pathTo(next), leader: leader && leader !== next ? pathTo(leader) : null },
    features, strengths, weaknesses,
  };
}

/** Ranks with tie groups: a site within `band` points of its group's leader shares the leader's rank. */
export function rankScores(scores, band) {
  const order = scores.map((s, i) => ({ s, i })).filter((x) => x.s !== null).sort((a, b) => b.s - a.s || a.i - b.i);
  const out = scores.map(() => ({ rank: null, tie: false }));
  let leaderScore = null;
  let leaderRank = 0;
  order.forEach((x, pos) => {
    if (leaderScore === null || leaderScore - x.s > band) { leaderScore = x.s; leaderRank = pos + 1; }
    out[x.i] = { rank: leaderRank, tie: false };
  });
  for (const x of order) out[x.i].tie = order.filter((y) => out[y.i].rank === out[x.i].rank).length > 1;
  return out;
}
