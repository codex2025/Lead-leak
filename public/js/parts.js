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
let router = null;

/**
 * The report: the summary on top, then one page per group of functions, chosen with tabs under the
 * summary. The address keeps the place (#p-agent for a page, #ranking for a section), so back,
 * reload and shared links open the same page. A menu beside the page lists its sections (a strip of
 * links on phones). groups: [{ id, title, items: [[id, label], …] }]; missing sections are left out.
 */
export function layout(head, groups, sections) {
  const present = sections.filter(Boolean);
  const byId = new Map(present.map((s) => [s.id, s]));
  const pages = groups.map((g) => ({ ...g, items: g.items.filter(([id]) => byId.has(id)) })).filter((g) => g.items.length);
  const pageOf = new Map();
  pages.forEach((p, i) => p.items.forEach(([id]) => pageOf.set(id, i)));

  const tabs = h('nav', { class: 'report-tabs', 'aria-label': 'Report pages' },
    h('div', { class: 'wrap' }, pages.map((p) => h('a', { href: `#p-${p.id}`, class: p.id === 'agent' ? 'tab-fix' : '', text: p.title }))));
  const tabLinks = [...tabs.querySelectorAll('a')];
  // The score summary belongs to the first page; the title, buttons and tabs stay on every page.
  const summary = h('div', { class: 'wrap report-summary' }, [...head.querySelectorAll(':scope > .figures, :scope > .verdict, :scope > .notes')]);
  const nav = h('nav', { class: 'report-nav', 'aria-label': 'On this page' });
  const next = h('div', { class: 'page-next' });
  const main = h('div', { class: 'report-main' }, present, next);
  const body = h('div', { class: 'wrap report-body' }, nav, main);
  const links = new Map();
  let current = -1;

  // Mark the section being read on the current page (the last one whose top has passed the line
  // under the header), so the reader always knows where they are.
  let queued = false;
  const mark = () => {
    queued = false;
    const shown = present.filter((s) => !s.hidden);
    let at = shown[0];
    for (const s of shown) if (s.getBoundingClientRect().top <= 240) at = s;
    if (innerHeight + scrollY >= document.documentElement.scrollHeight - 4) at = shown[shown.length - 1];
    links.forEach((a, id) => {
      if (id === at?.id) {
        if (!a.hasAttribute('aria-current')) {
          a.setAttribute('aria-current', 'true');
          if (nav.scrollWidth > nav.clientWidth) nav.scrollTo({ left: Math.max(0, a.offsetLeft - 16) });
        }
      } else a.removeAttribute('aria-current');
    });
  };

  function show(i) {
    if (i === current) return;
    current = i;
    const page = pages[i];
    const on = new Set(page.items.map(([id]) => id));
    present.forEach((s) => { s.hidden = !on.has(s.id); });
    tabLinks.forEach((a, j) => { if (j === i) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    tabLinks[i].scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    links.clear();
    nav.replaceChildren(h('p', { text: page.title }), h('ul', {}, page.items.map(([id, label]) => {
      const a = h('a', { href: `#${id}`, text: label, class: id === 'fixit' ? 'nav-fix' : '' });
      links.set(id, a);
      return h('li', {}, a);
    })));
    nav.hidden = page.items.length < 2;
    body.classList.toggle('single', page.items.length < 2);
    summary.hidden = i !== 0;
    const after = pages[i + 1];
    next.replaceChildren(after ? h('a', { class: 'btn', href: `#p-${after.id}`, text: `Next: ${after.title} →` }) : null);
    requestAnimationFrame(mark);
  }

  /** Opens the page the address points at; scrolls to the section, or to the top for a page. */
  function route(scroll) {
    const id = decodeURIComponent(location.hash.slice(1));
    const byPage = pages.findIndex((p) => `p-${p.id}` === id);
    show(byPage >= 0 ? byPage : pageOf.has(id) ? pageOf.get(id) : Math.max(0, current));
    if (!scroll) return;
    if (pageOf.has(id) && pages[current].items.length > 1) byId.get(id).scrollIntoView();
    else if (byPage >= 0 || pageOf.has(id)) window.scrollTo({ top: 0 });
  }

  if (watcher) removeEventListener('scroll', watcher);
  if (router) removeEventListener('hashchange', router);
  watcher = () => { if (!queued) { queued = true; requestAnimationFrame(mark); } };
  router = () => route(true);
  addEventListener('scroll', watcher, { passive: true });
  addEventListener('hashchange', router);
  current = -1;
  route(false);
  if (pageOf.has(location.hash.slice(1)) && pages[current].items.length > 1) {
    requestAnimationFrame(() => byId.get(location.hash.slice(1))?.scrollIntoView());
  }
  return [head, tabs, summary, body];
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
