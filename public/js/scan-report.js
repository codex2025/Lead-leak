// The report for a single website.
import { $, h, tone, hostOf, longDate, copy } from './dom.js';
import { STATUS_LABEL, reportHead, layout, section, meter, table, fixList, checkRow, sortChecks } from './parts.js';

function verdict(r) {
  const n = r.counts.fail + r.counts.warn;
  if (r.score >= 85) return `In good shape. ${n ? `${n} small thing${n > 1 ? 's' : ''} left to tidy up.` : 'Nothing to fix.'}`;
  if (r.score >= 65) return `Decent, but ${n} issue${n > 1 ? 's' : ''} may be costing enquiries. Start with the fixes below.`;
  return `This website may be losing customers in ${n} places. The fixes below are the fastest wins.`;
}

function calculator() {
  const saved = JSON.parse(localStorage.getItem('ll_calc') || 'null') || { visitors: 1000, now: 1, target: 2, close: 20, value: 15000 };
  const fields = [
    ['visitors', 'Visitors a month', 1, 10_000_000], ['now', 'Enquiry rate now (%)', 0, 100], ['target', 'Rate after fixes (%)', 0, 100],
    ['close', 'Enquiries that buy (%)', 0, 100], ['value', 'Value of a customer (₹)', 0, 1e9],
  ];
  const inputs = {};
  const out = h('div', { class: 'calc-out', 'aria-live': 'polite' });
  const inr = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });
  const figure = (value, label) => h('div', {}, h('b', { text: value }), h('span', { text: label }));
  const update = () => {
    const v = Object.fromEntries(Object.entries(inputs).map(([k, el]) => [k, Math.max(0, Number(el.value) || 0)]));
    localStorage.setItem('ll_calc', JSON.stringify(v));
    const enquiries = v.visitors * Math.max(0, v.target - v.now) / 100;
    const customers = enquiries * v.close / 100;
    out.replaceChildren(figure(inr.format(enquiries), 'more enquiries a month'), figure(inr.format(customers), 'more customers a month'), figure('₹' + inr.format(customers * v.value), 'more revenue a month'));
  };
  const grid = h('div', { class: 'calc' }, fields.map(([k, label, min, max]) => {
    inputs[k] = h('input', { type: 'number', min, max, step: 'any', value: saved[k], inputmode: 'decimal', oninput: update });
    return h('label', {}, label, inputs[k]);
  }));
  update();
  return [grid, out];
}

function fixListText(r) {
  const items = sortChecks(r.checks.filter((c) => c.status === 'fail' || c.status === 'warn'));
  const lines = [`LeadLeak report for ${hostOf(r.url)}: score ${r.score}/100 (${r.grade})`, `Checked ${longDate(r.scannedAt)}`, ''];
  items.forEach((c, i) => lines.push(`${i + 1}. [${STATUS_LABEL[c.status]}] ${c.title}${c.effort ? ` (about ${c.effort})` : ''}`, `   Found: ${c.evidence}`, c.fix ? `   Fix: ${c.fix}` : '', ''));
  return lines.filter((l, i, a) => !(l === '' && a[i - 1] === '')).join('\n').trim();
}

function whatsappText(r) {
  const top = r.topFixes.map((id) => r.checks.find((c) => c.id === id)).filter(Boolean);
  return [
    `Hi! I ran a quick check on ${hostOf(r.url)}. It scored ${r.score}/100 for turning visitors into enquiries.`, '',
    'Top things that may be costing you customers:', ...top.map((c, i) => `${i + 1}. ${c.title}`), '',
    `Full report: ${location.origin}/app?url=${encodeURIComponent(r.inputUrl || r.url)}`, '', 'Happy to help fix these if useful.',
  ].join('\n');
}

export function renderScanReport(r) {
  const byId = Object.fromEntries(r.checks.map((c) => [c.id, c]));
  const top = r.topFixes.map((id) => byId[id]).filter(Boolean);
  const areas = r.categories.filter((c) => c.score !== null);
  const notes = [`First byte ${r.meta.ttfbMs} ms, ${r.meta.htmlKb} KB of HTML, ${r.meta.linksChecked} links checked${r.meta.contactPage ? ', contact page checked' : ''}.`];
  if (r.meta.jsRendered) notes.push('This website builds its content with JavaScript, so some items may exist in a browser that are not in the page. Those are marked “Improve”, not “Leak”.');

  const head = reportHead({
    kind: 'Website check',
    title: hostOf(r.url),
    meta: longDate(r.scannedAt),
    actions: [
      h('button', { class: 'btn primary', type: 'button', text: 'Compare with competitors',
        onclick: () => document.dispatchEvent(new CustomEvent('leadleak:home', { detail: { compare: r.inputUrl || hostOf(r.url) } })) }),
      h('button', { class: 'btn', type: 'button', text: 'Copy fix list', onclick: () => copy(fixListText(r), 'Fix list copied') }),
      h('a', { class: 'btn', href: 'https://wa.me/?text=' + encodeURIComponent(whatsappText(r)), target: '_blank', rel: 'noopener', text: 'Send on WhatsApp' }),
      h('button', { class: 'btn', type: 'button', text: 'Print', onclick: () => window.print() }),
    ],
    figures: [
      { label: 'Score', value: String(r.score), unit: '/ 100', tone: tone(r.score) },
      { label: 'Grade', value: r.grade },
      { label: 'Leaks', value: String(r.counts.fail), tone: r.counts.fail ? 'bad' : 'good' },
      { label: 'To improve', value: String(r.counts.warn), tone: r.counts.warn ? 'warn' : 'good' },
    ],
    verdict: verdict(r),
    notes,
  });

  const byArea = table('ranking', 'Score by area',
    [h('th', { scope: 'col', text: 'Area' }), h('th', { scope: 'col', class: 'meter-cell', 'aria-label': 'Bar' }), h('th', { scope: 'col', class: 'num', text: 'Score' })],
    areas.map((c) => h('tr', {}, h('th', { scope: 'row' }, c.title, h('small', { text: c.blurb })), h('td', { class: 'meter-cell' }, meter(c.score)), h('td', { class: `num ${tone(c.score)}`, text: String(c.score) }))));

  const findings = areas.flatMap((area) => [
    h('h4', { class: 'sub', text: area.title }),
    h('div', { class: 'checks' }, sortChecks(r.checks.filter((c) => c.category === area.id)).map(checkRow)),
  ]);

  const groups = [
    { id: 'results', title: 'Your results', items: [['fix', 'Fix these first'], ['areas', 'Score by area']] },
    { id: 'details', title: 'Details', items: [['findings', 'All findings'], ['value', 'What it could be worth']] },
  ];
  $('#report').replaceChildren(...layout(head, groups, [
    section('fix', 'Fix these first', 'The three that matter most.',
      top.length ? fixList(top.map((c) => ({ title: c.title, text: c.fix || c.why, note: c.effort ? `about ${c.effort}` : '' }))) : h('p', { class: 'empty', text: 'Every check passed.' })),
    section('areas', 'Score by area', 'Out of 100 in each area.', byArea),
    section('findings', 'All findings', 'Open a row to see what we found.', findings),
    section('value', 'What it could be worth', 'Your numbers, your estimate. The starting values are placeholders, not measurements.', calculator()),
  ]));
}
