// Building blocks shared by both reports.
import { h } from './dom.js';

export const STATUS_LABEL = { fail: 'Leak', warn: 'Improve', pass: 'OK' };

const newCheck = () => document.dispatchEvent(new CustomEvent('leadleak:home'));

export function reportHead({ kind, title, meta, actions, figures, verdict, notes = [] }) {
  return h('div', { class: 'wrap report-head' },
    h('p', { class: 'crumbs' },
      h('button', { class: 'link back', type: 'button', text: '← New check', onclick: newCheck }),
      h('span', { 'aria-hidden': 'true', text: '/' }), h('span', { text: kind })),
    h('div', { class: 'report-title' },
      h('div', {}, h('h2', { text: title }), h('p', { class: 'meta', text: meta })),
      h('div', { class: 'actions' }, actions)),
    h('dl', { class: 'figures' }, figures.map((f) => h('div', {}, h('dt', { text: f.label }),
      h('dd', { class: f.tone }, f.value, f.unit ? h('small', { text: f.unit }) : null)))),
    h('p', { class: 'verdict', text: verdict }),
    notes.length ? h('ul', { class: 'notes' }, notes.map((n) => h('li', { text: n }))) : null);
}

let watcher = null;

/**
 * The report page: the summary on top, then a section menu beside the sections (a strip of links on
 * phones). groups: [{ title, items: [[id, label], …] }]; items whose section is missing are left out.
 */
export function layout(head, groups, sections) {
  const present = sections.filter(Boolean);
  const ids = new Set(present.map((s) => s.id));
  const links = new Map();
  const nav = h('nav', { class: 'report-nav', 'aria-label': 'Report sections' },
    groups.map((g) => {
      const items = g.items.filter(([id]) => ids.has(id));
      if (!items.length) return null;
      return h('div', { class: 'nav-group' }, h('p', { text: g.title }),
        h('ul', {}, items.map(([id, label]) => {
          const a = h('a', { href: `#${id}`, text: label, class: id === 'fixit' ? 'nav-fix' : '' });
          links.set(id, a);
          return h('li', {}, a);
        })));
    }));

  // Mark the section being read (the last one whose top has passed the line under the header), so
  // the reader always knows where they are. The first section is marked until then.
  if (watcher) removeEventListener('scroll', watcher);
  let queued = false;
  const mark = () => {
    queued = false;
    const line = 160;
    let current = present[0];
    for (const s of present) if (s.getBoundingClientRect().top <= line) current = s;
    if (innerHeight + scrollY >= document.documentElement.scrollHeight - 4) current = present[present.length - 1];
    links.forEach((a, id) => {
      if (id === current?.id) {
        if (!a.hasAttribute('aria-current')) {
          a.setAttribute('aria-current', 'true');
          // On phones the menu is a sideways strip: keep the marked link in view without moving the page.
          if (nav.scrollWidth > nav.clientWidth) nav.scrollTo({ left: Math.max(0, a.offsetLeft - 16) });
        }
      } else a.removeAttribute('aria-current');
    });
  };
  watcher = () => { if (!queued) { queued = true; requestAnimationFrame(mark); } };
  addEventListener('scroll', watcher, { passive: true });
  requestAnimationFrame(mark);
  return [head, h('div', { class: 'wrap report-body' }, nav, h('div', { class: 'report-main' }, present))];
}

export function section(id, title, note, ...body) {
  return h('section', { class: 'sec', id, 'aria-labelledby': `${id}-title` },
    h('header', {}, h('h3', { id: `${id}-title`, text: title }), note ? h('p', { text: note }) : null),
    h('div', { class: 'sec-body' }, body));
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
