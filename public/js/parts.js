// Building blocks shared by both reports.
import { h } from './dom.js';

export const STATUS_LABEL = { fail: 'Leak', warn: 'Improve', pass: 'OK' };

export function reportHead({ kind, title, meta, actions, figures, verdict, notes = [] }) {
  return h('div', { class: 'wrap report-head' },
    h('div', { class: 'report-title' },
      h('div', {}, h('p', { class: 'kind', text: kind }), h('h2', { text: title }), h('p', { class: 'meta', text: meta })),
      h('div', { class: 'actions' }, actions)),
    h('dl', { class: 'figures' }, figures.map((f) => h('div', {}, h('dt', { text: f.label }),
      h('dd', { class: f.tone }, f.value, f.unit ? h('small', { text: f.unit }) : null)))),
    h('p', { class: 'verdict', text: verdict }),
    notes.length ? h('ul', { class: 'notes' }, notes.map((n) => h('li', { text: n }))) : null);
}

export function contents(items) {
  return h('nav', { class: 'toc', 'aria-label': 'Report sections' },
    h('ul', { class: 'wrap' }, items.map(([id, label]) => h('li', {}, h('a', { href: `#${id}`, text: label })))));
}

export function section(id, title, note, ...body) {
  return h('section', { class: 'wrap sec', id },
    h('header', {}, h('h3', { text: title }), note ? h('p', { text: note }) : null),
    h('div', {}, body));
}

export const meter = (score) => h('span', { class: 'meter', 'aria-hidden': 'true' }, h('i', { style: `width:${Math.max(2, score)}%` }));

export function table(className, label, head, rows) {
  return h('div', { class: 'table-wrap', tabindex: '0', role: 'region', 'aria-label': label },
    h('table', { class: `data ${className}` }, h('thead', {}, h('tr', {}, head)), h('tbody', {}, rows)));
}

export function fixList(items) {
  return h('ol', { class: 'fixlist' }, items.map((f) => h('li', {},
    h('div', {}, h('b', { text: f.title }), h('p', { text: f.text })),
    h('div', { class: 'worth' }, f.value ? h('b', { text: f.value }) : null, f.note ? h('div', { text: f.note }) : null))));
}

export function checkRow(c) {
  const d = h('details', { class: 'check' },
    h('summary', {},
      h('span', { class: `status ${c.status}`, text: STATUS_LABEL[c.status] || c.status }),
      h('span', { class: 't', text: c.title }),
      h('span', { class: 'eff', text: c.effort && c.status !== 'pass' ? `about ${c.effort}` : '' })),
    h('div', { class: 'check-body' },
      h('p', { class: 'evidence', text: c.evidence }),
      h('p', {}, h('strong', { text: 'Why it matters: ' }), c.why),
      c.fix ? h('p', {}, h('strong', { text: 'Fix: ' }), c.fix) : null));
  return d;
}

/** Failures first, then warnings (heaviest first), then passes. */
export function sortChecks(checks) {
  const order = { fail: 0, warn: 1, pass: 2 };
  return [...checks].sort((a, b) => order[a.status] - order[b.status] || b.weight - a.weight);
}
