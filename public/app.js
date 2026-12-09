'use strict';
// LeadLeak front end. Everything that comes from a scanned website is inserted as text
// (textContent), never as HTML, so a hostile page title cannot inject script here.

const $ = (sel) => document.querySelector(sel);
const STATUS_LABEL = { fail: 'Leak', warn: 'Improve', pass: 'OK' };
const COLORS = { good: '#16a34a', mid: '#f59e0b', bad: '#dc2626' };

function h(tag, props, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k === 'style') el.style.cssText = v; // CSSOM: allowed under a strict CSP, unlike style attributes
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) {
    if (c === undefined || c === null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

function svg(tag, attrs, ...children) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs || {})) el.setAttribute(k, v);
  children.forEach((c) => el.append(c));
  return el;
}

const colorFor = (score) => (score >= 75 ? COLORS.good : score >= 50 ? COLORS.mid : COLORS.bad);
const hostOf = (u) => { try { return new URL(u).host; } catch { return u; } };

function toast(msg) {
  let t = $('.toast');
  if (!t) { t = h('div', { class: 'toast', role: 'status' }); document.body.append(t); }
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(t._h);
  t._h = setTimeout(() => t.classList.remove('show'), 2200);
}

async function copy(text, okMsg) {
  try { await navigator.clipboard.writeText(text); toast(okMsg); }
  catch {
    const ta = h('textarea', { 'aria-hidden': 'true' }); ta.value = text;
    document.body.append(ta); ta.select(); document.execCommand('copy'); ta.remove(); toast(okMsg);
  }
}

// ------------------------------------------------------------------ scanning
let stepTimer = null;
function showLoading(host) {
  $('#loadingHost').textContent = host;
  $('#loading').hidden = false;
  $('#report').hidden = true;
  const steps = [...document.querySelectorAll('#steps li')];
  steps.forEach((s) => s.classList.remove('on', 'done'));
  let i = 0;
  steps[0].classList.add('on');
  clearInterval(stepTimer);
  stepTimer = setInterval(() => {
    if (i < steps.length - 1) { steps[i].classList.replace('on', 'done'); steps[++i].classList.add('on'); }
  }, 1100);
  $('#loading').scrollIntoView({ behavior: 'smooth', block: 'center' });
}
function hideLoading() { clearInterval(stepTimer); $('#loading').hidden = true; }

function showError(msg) {
  const e = $('#formError');
  e.textContent = msg;
  e.hidden = false;
}

async function runScan(raw) {
  const value = String(raw || '').trim();
  $('#formError').hidden = true;
  if (!value) { showError('Enter a website address, for example yourbusiness.com.'); $('#url').focus(); return; }
  const btn = $('#scanBtn');
  btn.disabled = true;
  btn.textContent = 'Scanning…';
  showLoading(value.replace(/^https?:\/\//i, '').replace(/\/$/, ''));
  try {
    const res = await fetch('/api/scan?url=' + encodeURIComponent(value), { headers: { Accept: 'application/json' } });
    const data = await res.json().catch(() => ({ error: 'The scanner returned an unexpected answer.' }));
    hideLoading();
    if (!res.ok) { showError(data.error || 'The scan failed.'); $('#scan').scrollIntoView({ behavior: 'smooth' }); return; }
    renderReport(data);
    saveRecent(data);
    const u = new URL(location.href);
    u.searchParams.set('url', value);
    history.replaceState(null, '', u);
  } catch {
    hideLoading();
    showError('Could not reach the scanner. Check your connection and try again.');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Scan website';
  }
}

// ------------------------------------------------------------------ report
function scoreRing(score) {
  const r = 64, c = 2 * Math.PI * r;
  const arc = svg('circle', { cx: 75, cy: 75, r, fill: 'none', stroke: colorFor(score), 'stroke-width': 14, 'stroke-linecap': 'round',
    'stroke-dasharray': `${c}`, 'stroke-dashoffset': `${c}` });
  const ring = h('div', { class: 'ring', role: 'img', 'aria-label': `Score ${score} out of 100` },
    svg('svg', { viewBox: '0 0 150 150' },
      svg('circle', { cx: 75, cy: 75, r, fill: 'none', stroke: '#e2e8f0', 'stroke-width': 14 }), arc),
    h('div', { class: 'num' }, h('b', { text: String(score) }), h('span', { text: 'out of 100' })));
  requestAnimationFrame(() => requestAnimationFrame(() => {
    arc.style.transition = 'stroke-dashoffset 1s ease';
    arc.setAttribute('stroke-dashoffset', String(c * (1 - score / 100)));
  }));
  return ring;
}

function verdict(r) {
  const n = r.counts.fail + r.counts.warn;
  if (r.score >= 85) return `In good shape. ${n ? `${n} small thing${n > 1 ? 's' : ''} left to tidy up.` : 'Nothing to fix.'}`;
  if (r.score >= 65) return `Decent, but ${n} issue${n > 1 ? 's' : ''} may be costing enquiries. Start with the fixes below.`;
  return `This site may be losing customers in ${n} places. The fixes below are the fastest wins.`;
}

function checkItem(c) {
  const d = h('details', { class: `check ${c.status}`, id: `check-${c.id}` },
    h('summary', {},
      h('span', { class: `tag ${c.status}`, text: STATUS_LABEL[c.status] || c.status }),
      h('span', { class: 't', text: c.title }),
      h('span', { class: 'eff', text: c.effort && c.status !== 'pass' ? `Fix: ~${c.effort}` : '' })),
    h('div', { class: 'body' },
      h('p', { class: 'ev', text: c.evidence }),
      h('p', {}, h('span', { class: 'lbl', text: 'Why it matters: ' }), c.why),
      c.fix ? h('p', {}, h('span', { class: 'lbl', text: 'Fix: ' }), c.fix) : null));
  if (c.status === 'fail') d.open = true;
  return d;
}

function calculator() {
  const saved = JSON.parse(localStorage.getItem('ll_calc') || 'null') || { visitors: 1000, now: 1, target: 2, close: 20, value: 15000 };
  const fields = [
    ['visitors', 'Visitors / month', 1, 10_000_000],
    ['now', 'Enquiry rate now (%)', 0, 100],
    ['target', 'Rate after fixes (%)', 0, 100],
    ['close', 'Enquiries that buy (%)', 0, 100],
    ['value', 'Value of a customer (₹)', 0, 1e9],
  ];
  const inputs = {};
  const out = h('div', { class: 'calc-out', 'aria-live': 'polite' });
  const inr = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });
  const update = () => {
    const v = Object.fromEntries(Object.entries(inputs).map(([k, el]) => [k, Math.max(0, Number(el.value) || 0)]));
    localStorage.setItem('ll_calc', JSON.stringify(v));
    const extraEnq = v.visitors * Math.max(0, v.target - v.now) / 100;
    const extraCust = extraEnq * v.close / 100;
    const extraRev = extraCust * v.value;
    out.replaceChildren(
      h('div', {}, h('b', { text: inr.format(extraEnq) }), h('span', { text: 'extra enquiries / month' })),
      h('div', {}, h('b', { text: inr.format(extraCust) }), h('span', { text: 'extra customers / month' })),
      h('div', {}, h('b', { text: '₹' + inr.format(extraRev) }), h('span', { text: 'extra revenue / month' })));
  };
  const grid = h('div', { class: 'calc' }, fields.map(([k, label, min, max]) => {
    inputs[k] = h('input', { type: 'number', min, max, step: 'any', value: saved[k], inputmode: 'decimal', oninput: update });
    return h('label', {}, label, inputs[k]);
  }));
  update();
  return h('div', { class: 'card no-print-break' },
    h('h2', { text: 'What could fixing this be worth?' }),
    grid, out,
    h('p', { class: 'note', text: 'Your numbers, your estimate. The defaults are placeholders, not measurements, and LeadLeak does not claim a fixed uplift per fix. Use your analytics to fill in real visitors and enquiry rates.' }));
}

function fixListText(r) {
  const order = { fail: 0, warn: 1 };
  const items = r.checks.filter((c) => c.status === 'fail' || c.status === 'warn')
    .sort((a, b) => order[a.status] - order[b.status] || b.weight - a.weight);
  const lines = [`LeadLeak report for ${hostOf(r.url)} — score ${r.score}/100 (${r.grade})`, `Scanned ${new Date(r.scannedAt).toLocaleString('en-IN')}`, ''];
  items.forEach((c, i) => lines.push(`${i + 1}. [${STATUS_LABEL[c.status]}] ${c.title}${c.effort ? ` (~${c.effort})` : ''}`, `   Found: ${c.evidence}`, c.fix ? `   Fix: ${c.fix}` : '', ''));
  return lines.filter((l, i, a) => !(l === '' && a[i - 1] === '')).join('\n').trim();
}

function whatsappText(r) {
  const top = r.topFixes.map((id) => r.checks.find((c) => c.id === id)).filter(Boolean);
  return [
    `Hi! I ran a quick check on ${hostOf(r.url)} — it scored ${r.score}/100 for turning visitors into enquiries.`,
    '',
    'Top things that may be costing you customers:',
    ...top.map((c, i) => `${i + 1}. ${c.title}`),
    '',
    `Full report: ${location.origin}/?url=${encodeURIComponent(r.inputUrl || r.url)}`,
    '',
    'Happy to help fix these if useful.',
  ].join('\n');
}

function renderReport(r) {
  const el = $('#report');
  const byId = Object.fromEntries(r.checks.map((c) => [c.id, c]));
  const top = r.topFixes.map((id) => byId[id]).filter(Boolean);

  const summary = h('div', { class: 'card summary' },
    scoreRing(r.score),
    h('div', {},
      h('div', { class: 'sum-title', text: r.title || hostOf(r.url) }),
      h('div', { class: 'sum-url', text: r.url }),
      h('p', { class: 'verdict', text: verdict(r) }),
      h('div', { class: 'pills' },
        h('span', { class: 'pill fail', text: `${r.counts.fail} leak${r.counts.fail === 1 ? '' : 's'}` }),
        h('span', { class: 'pill warn', text: `${r.counts.warn} to improve` }),
        h('span', { class: 'pill pass', text: `${r.counts.pass} OK` }),
        h('span', { class: 'pill', style: `background:${colorFor(r.score)};color:#fff`, text: `Grade ${r.grade}` })),
      h('div', { class: 'metaline', text:
        `First byte ${r.meta.ttfbMs} ms · ${r.meta.htmlKb} KB HTML · ${r.meta.linksChecked} links checked` +
        (r.meta.contactPage ? ' · contact page checked' : '') +
        ` · ${new Date(r.scannedAt).toLocaleString('en-IN')}` }),
      r.meta.jsRendered ? h('p', { class: 'note', text: 'This site builds its content with JavaScript, so some items may exist in a browser that are not in the page HTML. Those are marked “Improve”, not “Leak”.' }) : null));

  const fixes = h('div', { class: 'card' },
    h('h2', { text: top.length ? 'Fix these first' : 'Nothing urgent to fix' }),
    top.length ? h('ol', { class: 'fixes' }, top.map((c) =>
      h('li', {}, h('div', {},
        h('b', { text: c.title }),
        h('span', { text: c.fix || c.why }),
        c.effort ? h('em', { text: ` · about ${c.effort}` }) : null)))) : h('p', { text: 'Every check passed. Nice work.' }));

  const cats = h('div', { class: 'card' },
    h('h2', { text: 'Where the leaks are' }),
    h('div', { class: 'cats' }, r.categories.filter((c) => c.score !== null).map((c) =>
      h('div', { class: 'cat-row' },
        h('a', { href: `#cat-${c.id}`, text: c.title }),
        h('span', { class: 'cat-score', style: `color:${colorFor(c.score)}`, text: String(c.score) }),
        h('div', { class: 'bar', role: 'presentation' }, h('i', { style: `width:${c.score}%;background:${colorFor(c.score)}` }))))));

  const sections = r.categories.map((cat) => {
    const list = r.checks.filter((c) => c.category === cat.id);
    if (!list.length) return null;
    const issues = list.filter((c) => c.status !== 'pass').sort((a, b) => (a.status === 'fail' ? -1 : 1) - (b.status === 'fail' ? -1 : 1));
    const ok = list.filter((c) => c.status === 'pass');
    const okWrap = h('div', { class: 'checks', hidden: true }, ok.map(checkItem));
    return h('section', { id: `cat-${cat.id}` },
      h('div', { class: 'section-h' }, h('h2', { text: cat.title }), h('p', { text: cat.blurb })),
      h('div', { class: 'checks' },
        issues.map(checkItem),
        ok.length ? h('button', { class: 'passed-toggle', type: 'button', onclick: (e) => {
          okWrap.hidden = !okWrap.hidden;
          e.target.textContent = okWrap.hidden ? `Show ${ok.length} passed check${ok.length > 1 ? 's' : ''}` : 'Hide passed checks';
        } , text: `Show ${ok.length} passed check${ok.length > 1 ? 's' : ''}` }) : null,
        okWrap));
  });

  const actions = h('div', { class: 'card' },
    h('h2', { text: 'Share or act on this report' }),
    h('div', { class: 'actions' },
      h('button', { class: 'btn primary', type: 'button', text: 'Copy fix list', onclick: () => copy(fixListText(r), 'Fix list copied') }),
      h('button', { class: 'btn', type: 'button', text: 'Copy WhatsApp message', onclick: () => copy(whatsappText(r), 'WhatsApp message copied') }),
      h('a', { class: 'btn', href: 'https://wa.me/?text=' + encodeURIComponent(whatsappText(r)), target: '_blank', rel: 'noopener', text: 'Send on WhatsApp' }),
      h('button', { class: 'btn', type: 'button', text: 'Save as PDF', onclick: () => window.print() }),
      h('button', { class: 'btn', type: 'button', text: 'Scan another site', onclick: () => { $('#url').value = ''; $('#scan').scrollIntoView({ behavior: 'smooth' }); $('#url').focus(); } })),
    h('p', { class: 'note', text: 'Freelancers: the WhatsApp message lists this site’s top three issues and a link to this report, ready to send to the owner.' }));

  el.replaceChildren(h('div', { class: 'wrap grid' },
    summary,
    h('div', { class: 'two' }, fixes, cats),
    ...sections.filter(Boolean),
    calculator(),
    actions));
  el.hidden = false;
  el.focus({ preventScroll: true });
  el.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// ------------------------------------------------------------------ recent scans
function saveRecent(r) {
  const list = JSON.parse(localStorage.getItem('ll_recent') || '[]').filter((x) => x.host !== hostOf(r.url));
  list.unshift({ host: hostOf(r.url), input: r.inputUrl || r.url, score: r.score });
  localStorage.setItem('ll_recent', JSON.stringify(list.slice(0, 6)));
  renderRecent();
}
function renderRecent() {
  const list = JSON.parse(localStorage.getItem('ll_recent') || '[]');
  $('#recentWrap').hidden = !list.length;
  $('#recent').replaceChildren(...list.map((x) => h('li', {},
    h('button', { type: 'button', onclick: () => { $('#url').value = x.input; runScan(x.input); } },
      x.host, h('b', { style: `color:${colorFor(x.score)}`, text: String(x.score) })))));
}

// ------------------------------------------------------------------ wiring
document.addEventListener('DOMContentLoaded', () => {
  $('#scanForm').addEventListener('submit', (e) => { e.preventDefault(); runScan($('#url').value); });
  document.querySelectorAll('[data-try]').forEach((b) => b.addEventListener('click', () => { $('#url').value = b.dataset.try; runScan(b.dataset.try); }));
  window.addEventListener('beforeprint', () => document.querySelectorAll('details.check').forEach((d) => { d.dataset.wasOpen = d.open; d.open = true; }));
  window.addEventListener('afterprint', () => document.querySelectorAll('details.check').forEach((d) => { d.open = d.dataset.wasOpen === 'true'; }));
  renderRecent();
  const preset = new URL(location.href).searchParams.get('url');
  if (preset) { $('#url').value = preset; runScan(preset); }
});
