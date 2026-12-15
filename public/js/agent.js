// "Fix it for me": connect the owner's WordPress site, let the agent prepare the fixes, show a
// preview, take change requests in plain words, publish on approval, undo, and run the check again.
import { h, toast } from './dom.js';
import { section, table } from './parts.js';

// Kept in memory only, so the connection key is gone when the tab closes.
const S = { site: '', key: '', phase: 'connect', info: null, result: null, published: null, analysis: null };

async function call(action, extra = {}) {
  const res = await fetch('/api/agent', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ action, site: S.site, key: S.key, ...extra }),
  });
  const data = await res.json().catch(() => ({ error: 'The server returned an unexpected answer.' }));
  if (!res.ok) throw new Error(data.error || 'Something went wrong.');
  return data;
}

/** Only links that point at the connected site are shown as links. */
function safeHref(url) {
  try { const u = new URL(url); return u.protocol === 'https:' && u.origin === new URL(S.site).origin ? u.href : null; } catch { return null; }
}

export function analysisFrom(data) {
  const checks = {};
  data.reports[0].checks.forEach((c) => { if (!c.unknown) checks[c.id] = c.status; });
  return { checks, missing: data.comparison.theyHave.map((x) => x.id), keyword: data.input?.keyword || '', city: data.input?.city || '' };
}

export function agentSection(data) {
  const host = data.comparison.sites[0].host;
  if (!S.site || new URL(S.site).hostname.replace(/^www\./, '') !== host.replace(/^www\./, '')) Object.assign(S, { site: `https://${host}`, key: '', phase: 'connect', info: null, result: null, published: null });
  S.analysis = analysisFrom(data);
  const box = h('div', { class: 'agent' });
  draw(box);
  return section('fixit', 'Fix it for me', 'An assistant makes the fixes on your WordPress site. Nothing goes live until you approve a preview.', box);
}

function busy(btn, text, work) {
  const label = btn.textContent;
  btn.disabled = true;
  btn.textContent = text;
  return work().finally(() => { btn.disabled = false; btn.textContent = label; });
}

function draw(box) {
  const err = h('p', { class: 'error', role: 'alert', hidden: true });
  const fail = (e) => { err.textContent = e.message; err.hidden = false; };
  const again = () => draw(box);
  const body = { connect: connectView, ready: readyView, preview: previewView, live: liveView }[S.phase](again, fail);
  box.replaceChildren(body, err);
}

/* ---- 1. connect ---------------------------------------------------------------------------- */

function connectView(again, fail) {
  const site = h('input', { id: 'agentSite', type: 'text', inputmode: 'url', autocomplete: 'off', spellcheck: 'false', value: S.site });
  const key = h('input', { id: 'agentKey', type: 'password', autocomplete: 'off', spellcheck: 'false', placeholder: 'llk_…', value: S.key });
  const btn = h('button', { class: 'btn primary', type: 'submit', text: 'Connect' });
  return h('div', { class: 'agent-grid' },
    h('form', { class: 'agent-form', onsubmit: (e) => {
      e.preventDefault();
      S.site = site.value.trim(); S.key = key.value.trim();
      busy(btn, 'Connecting…', async () => { S.info = await call('connect'); S.phase = 'ready'; again(); }).catch(fail);
    } },
    h('div', { class: 'field' }, h('label', { for: 'agentSite', text: 'Your WordPress website' }), site),
    h('div', { class: 'field' }, h('label', { for: 'agentKey', text: 'Connection key' }), key),
    btn,
    h('p', { class: 'aside', text: 'The key is used for this visit only. LeadLeak does not store it, and it can only prepare, publish and undo the changes listed here.' })),
    h('div', { class: 'agent-steps' },
      h('h4', { class: 'sub', text: 'Set up once, in 2 minutes' }),
      h('ol', {},
        h('li', {}, h('a', { href: '/leadleak-connector.zip', download: '', text: 'Download the free connector' }), ' (a WordPress plugin).'),
        h('li', { text: 'In WordPress: Plugins → Add New → Upload Plugin → Activate.' }),
        h('li', { text: 'Open Settings → LeadLeak. Copy the connection key and fill in your phone, address and email.' }),
        h('li', { text: 'Paste the key here and press Connect.' })),
      h('p', { class: 'aside', text: 'Works with WordPress sites you host yourself, on Hostinger, GoDaddy and similar. Shopify, Wix and Odoo are next.' })));
}

/* ---- 2. connected, ready to prepare ----------------------------------------------------------- */

function readyView(again, fail) {
  const i = S.info;
  const btn = h('button', { class: 'btn primary large', type: 'button', text: 'Prepare the fixes' });
  btn.addEventListener('click', () => busy(btn, 'Preparing, about 20 seconds…', async () => {
    S.result = await call('prepare', { analysis: S.analysis });
    S.phase = 'preview';
    again();
  }).catch(fail));
  return h('div', {},
    h('p', { class: 'agent-line' }, h('b', { text: `Connected to ${i.name}` }), h('span', { text: ` · WordPress ${i.wordpress} · ${i.products} products with prices found` })),
    i.seoPlugin ? h('p', { class: 'aside', text: `${i.seoPlugin} is installed, so titles and descriptions are left to it.` }) : null,
    i.indexable === false ? h('p', { class: 'aside bad', text: 'WordPress is set to discourage search engines. Turn that off in Settings → Reading, or Google will not list this site.' }) : null,
    h('p', { text: 'The assistant will read what your competitors have that you don’t, write the missing pieces from facts on your own site, and show you a preview. Your live site does not change yet.' }),
    btn,
    i.hasLive ? h('button', { class: 'link', type: 'button', text: 'Undo the last published changes', onclick: () => undo(again, fail) }) : null);
}

/* ---- 3. preview, change requests, approval ------------------------------------------------------- */

function previewView(again, fail) {
  const r = S.result;
  const manual = r.plan.filter((p) => !p.auto);
  const link = (url, text, cls = 'btn small') => { const href = safeHref(url); return href ? h('a', { class: cls, href, target: '_blank', rel: 'noopener', text }) : null; };

  const request = h('input', { id: 'agentAsk', type: 'text', maxlength: '300', autocomplete: 'off', placeholder: 'For example: make the title shorter, or mention free delivery' });
  const ask = h('button', { class: 'btn small', type: 'submit', text: 'Update preview' });
  const approve = h('button', { class: 'btn primary large', type: 'button', text: 'Approve and publish' });
  approve.addEventListener('click', () => busy(approve, 'Publishing…', async () => {
    S.published = await call('publish');
    S.phase = 'live';
    again();
  }).catch(fail));

  return h('div', { class: 'agent-preview' },
    h('p', { class: 'agent-line' }, h('b', { text: 'Preview ready.' }), h('span', { text: ' Nothing is live yet. Look at your site with the changes, then approve.' })),
    h('p', { class: 'agent-actions' }, link(r.preview, 'Open the preview', 'btn primary'), ...(r.previewPages || []).map((p) => link(p.url, p.title))),
    table('data agent-table', 'What will change', [h('th', { scope: 'col', text: 'What' }), h('th', { scope: 'col', text: 'Change' })],
      r.rows.map(([what, change]) => h('tr', {}, h('th', { scope: 'row', text: what }), h('td', { text: change })))),
    r.ai ? null : h('p', { class: 'aside', text: r.aiNote }),
    (r.notes || []).map((n) => h('p', { class: 'aside', text: n })),
    manual.length ? h('div', {}, h('h4', { class: 'sub', text: 'Needs you' }),
      h('ul', { class: 'agent-needs' }, manual.map((m) => h('li', {}, h('b', { text: m.label }), h('span', { text: ` ${m.why}` }))))) : null,
    h('form', { class: 'agent-ask', onsubmit: (e) => {
      e.preventDefault();
      if (!request.value.trim()) return;
      busy(ask, 'Updating…', async () => {
        const next = await call('revise', { analysis: S.analysis, changes: S.result.changes, instruction: request.value.trim() });
        S.result = { ...S.result, ...next };
        request.value = '';
        again();
        toast('Preview updated');
      }).catch(fail);
    } },
    h('label', { for: 'agentAsk', text: 'Want something different? Say it in your own words.' }),
    h('div', { class: 'agent-ask-row' }, request, ask)),
    h('p', { class: 'agent-actions' }, approve,
      h('button', { class: 'link', type: 'button', text: 'Not now', onclick: () => { S.phase = 'ready'; again(); } })));
}

/* ---- 4. published ------------------------------------------------------------------------------------- */

async function undo(again, fail) {
  try {
    await call('undo');
    S.phase = 'ready';
    S.published = null;
    toast('Undone. Your site is back as it was.');
    again();
  } catch (e) { fail(e); }
}

function liveView(again, fail) {
  const rerun = h('button', { class: 'btn primary large', type: 'button', text: 'Check again', onclick: () => document.dispatchEvent(new CustomEvent('leadleak:rerun')) });
  const pages = (S.published?.pages || []).map((u) => safeHref(u)).filter(Boolean);
  return h('div', {},
    h('p', { class: 'agent-line' }, h('b', { class: 'good', text: 'Published.' }), h('span', { text: ' The changes are live on your site.' })),
    pages.length ? h('p', { class: 'aside' }, 'New pages: ', pages.map((u, i) => [i ? ', ' : '', h('a', { href: u, target: '_blank', rel: 'noopener', text: new URL(u).pathname })])) : null,
    h('p', { text: 'Run the same check again to see what was fixed and how your score moved.' }),
    h('p', { class: 'agent-actions' }, rerun,
      h('button', { class: 'btn', type: 'button', text: 'Undo these changes', onclick: () => undo(again, fail) })));
}
