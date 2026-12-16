// "Fix it for me". On WordPress: connect, prepare, preview, ask for changes in plain words, publish on
// approval, undo, run the check again, and count the leads. On other websites: preview on a copy of
// the page and take away code to paste.
import { h, toast, copy } from './dom.js';
import { section, table } from './parts.js';
import { authFetch } from './auth.js';

const EMPTY = { key: '', phase: 'connect', info: null, result: null, published: null, details: null, code: null, reply: null };
// Kept for this browser tab only, so going back or reloading does not lose your place, and the
// connection key is forgotten when the tab is closed.
const SAVED = 'll_agent';
const S = { site: '', analysis: null, model: '', ...EMPTY, ...restored() };

function restored() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(SAVED));
    return saved && typeof saved.site === 'string' ? saved : {};
  } catch { return {}; }
}

function remember() {
  try {
    const { analysis, ...rest } = S;
    sessionStorage.setItem(SAVED, JSON.stringify(rest));
  } catch { /* storage blocked: the place is kept until the page is left */ }
}

async function call(action, extra = {}) {
  const res = await authFetch('/api/agent', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ action, site: S.site, key: S.key, model: S.model, ...extra }),
  });
  const data = await res.json().catch(() => ({ error: 'The server returned an unexpected answer.' }));
  if (!res.ok) throw new Error(data.error || 'Something went wrong.');
  return data;
}

/* ---- one-click connect: WordPress asks the owner, then hands the key to connected.html ---------- */

let waiting = null; // { state, host, again, fail }
const channel = 'BroadcastChannel' in window ? new BroadcastChannel('leadleak-connect') : null;
const bare = (host) => host.replace(/^www\./, '');

if (channel) channel.onmessage = async ({ data }) => {
  // Only the request this tab started is accepted: same secret word, same website.
  if (!waiting || !data || data.state !== waiting.state || !/^llk_[A-Za-z0-9]{16,64}$/.test(data.llk || '')) return;
  let site;
  try { site = new URL(data.site); } catch { return; }
  if (bare(site.hostname) !== waiting.host) return;
  const { again, fail } = waiting;
  waiting = null;
  channel.postMessage({ ok: true, state: data.state });
  S.site = site.origin;
  S.key = data.llk;
  try { S.info = await call('connect'); S.phase = 'ready'; again(); } catch (e) { fail(e); }
};

function connectThroughWordPress(typed, again, fail) {
  let url;
  try { url = new URL(/^https?:\/\//i.test(typed) ? typed : `https://${typed}`); } catch { return fail(new Error('Enter your website address first.')); }
  if (url.protocol !== 'https:' || !url.hostname.includes('.')) return fail(new Error('Enter the address of your website, starting with https://.'));
  const state = Array.from(crypto.getRandomValues(new Uint8Array(24)), (b) => b.toString(16).padStart(2, '0')).join('');
  S.site = url.origin;
  waiting = { state, host: bare(url.hostname), again, fail };
  const back = encodeURIComponent(`${location.origin}/connected.html`);
  window.open(`${url.origin}/wp-admin/admin.php?page=leadleak-connect&return=${back}&state=${state}`, '_blank', 'noopener');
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
  let same = false;
  try { same = Boolean(S.site) && new URL(S.site).hostname.replace(/^www\./, '') === host.replace(/^www\./, ''); } catch { same = false; }
  if (!same) Object.assign(S, { site: `https://${host}`, ...EMPTY });
  S.analysis = analysisFrom(data);
  const box = h('div', { class: 'agent' });
  draw(box);
  return section('fixit', 'Fix it for me', 'An assistant makes the fixes on your website. Nothing goes live until you have seen a preview and approved it.', box);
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
  const views = { connect: connectView, ready: readyView, preview: previewView, live: liveView, details: detailsView, code: codeView };
  remember();
  box.replaceChildren(views[S.phase](again, fail), err);
}

const field = (id, label, value, attrs = {}) => {
  const input = h('input', { id, type: 'text', autocomplete: 'off', value: value || '', ...attrs });
  return { input, el: h('div', { class: 'field' }, h('label', { for: id, text: label }), input) };
};

/* ---- 1. connect ---------------------------------------------------------------------------- */

function connectView(again, fail) {
  const site = field('agentSite', 'Your WordPress website', S.site, { inputmode: 'url', spellcheck: 'false' });
  const key = field('agentKey', 'Connection key', S.key, { type: 'password', spellcheck: 'false', placeholder: 'llk_…' });
  const btn = h('button', { class: 'btn small', type: 'submit', text: 'Connect with the key' });
  const one = h('button', { class: 'btn primary large', type: 'button', text: 'Connect through WordPress' });
  const hint = h('p', { class: 'aside', role: 'status', hidden: true, text: 'WordPress opened in a new tab. Sign in if asked, press Allow, then come back here.' });
  one.addEventListener('click', () => {
    hint.hidden = false;
    connectThroughWordPress(site.input.value.trim(), again, fail);
  });
  return h('div', { class: 'agent-grid' },
    h('form', { class: 'agent-form', onsubmit: (e) => {
      e.preventDefault();
      S.site = site.input.value.trim(); S.key = key.input.value.trim();
      busy(btn, 'Connecting…', async () => { S.info = await call('connect'); S.phase = 'ready'; again(); }).catch(fail);
    } },
    site.el, channel ? [one, hint] : null,
    h('p', { class: 'agent-or', text: 'Or paste the connection key from Settings → LeadLeak.' }),
    key.el, btn,
    h('p', { class: 'aside', text: 'The key stays in this browser tab and is forgotten when you close it. LeadLeak does not store it, and it can only prepare, publish and undo the changes listed here.' }),
    h('button', { class: 'link', type: 'button', text: 'My website is not on WordPress', onclick: () => { S.site = site.input.value.trim() || S.site; S.phase = 'details'; again(); } })),
    h('div', { class: 'agent-steps' },
      h('h4', { class: 'sub', text: 'Set up once, in 2 minutes' }),
      h('ol', {},
        h('li', {}, h('a', { href: '/leadleak-connector.zip', download: '', text: 'Download the free connector' }), ' (a WordPress plugin).'),
        h('li', { text: 'In WordPress: Plugins → Add New → Upload Plugin → Activate.' }),
        h('li', { text: 'Open Settings → LeadLeak and fill in your phone, address and email.' }),
        h('li', { text: 'Press Connect through WordPress, then Allow.' })),
      h('p', { class: 'aside', text: 'For WordPress on Hostinger, GoDaddy or any other host. For other website builders, use the link under the form.' })));
}

/* ---- which AI does the work ---------------------------------------------------------------- */

let choices = null; // asked once per page load; the server decides what is offered
const chosen = () => choices?.find((m) => m.id === S.model);

function modelPicker() {
  const box = h('div', { class: 'agent-models', hidden: true });
  const paint = () => {
    if (!choices?.length) return;
    if (!chosen()) S.model = choices[0].id;
    box.replaceChildren(h('fieldset', {},
      h('legend', { text: 'Which AI should do the work?' }),
      choices.map((m) => h('label', {},
        h('input', { type: 'radio', name: 'agentModel', value: m.id, checked: m.id === S.model, onchange: () => { S.model = m.id; remember(); } }),
        h('span', {}, h('b', { text: m.label }), h('small', { text: m.local ? `${m.model}, on this computer` : m.model }))))),
    choices.some((m) => !m.local) ? h('p', { class: 'aside', text: 'An outside AI receives your business details and short extracts of your pages.' }) : null);
    box.hidden = false;
  };
  if (choices) paint();
  else call('models').then((r) => { choices = r.models || []; paint(); }).catch(() => {});
  return box;
}

const writtenBy = (r) => [
  r.modelNote ? h('p', { class: 'aside bad', text: r.modelNote }) : null,
  r.modelUsed ? h('p', { class: 'aside', text: `Written by ${r.modelUsed}.` }) : null,
];

/* ---- leads ----------------------------------------------------------------------------------- */

const LEADS = [['call', 'Call taps'], ['whatsapp', 'WhatsApp taps'], ['directions', 'Direction clicks'], ['enquiry', 'Enquiries']];

function leadsView() {
  const box = h('div', { class: 'agent-leads', hidden: true });
  const load = () => call('stats').then((s) => {
    box.replaceChildren(
      h('h4', { class: 'sub', text: 'Leads in the last 7 days' }),
      h('dl', {}, LEADS.map(([id, label]) => h('div', {}, h('dt', { text: label }), h('dd', { text: String(s.week?.[id] ?? 0) })))),
      h('p', { class: 'aside' }, `Counted on your site since ${s.since}. `, h('button', { class: 'link', type: 'button', text: 'Refresh', onclick: load })));
    box.hidden = false;
  }).catch(() => { box.hidden = true; }); // An older connector has no counter.
  load();
  return box;
}

/* ---- 2. connected, ready to prepare ----------------------------------------------------------- */

function readyView(again, fail) {
  const i = S.info;
  const btn = h('button', { class: 'btn primary large', type: 'button', text: 'Prepare the fixes' });
  btn.addEventListener('click', () => busy(btn, chosen()?.local ? 'Preparing. The model on this computer can take a minute…' : 'Preparing, this can take up to a minute…', async () => {
    S.result = await call('prepare', { analysis: S.analysis });
    S.reply = null;
    S.phase = 'preview';
    again();
  }).catch(fail));
  return h('div', {},
    h('p', { class: 'agent-line' }, h('b', { text: `Connected to ${i.name}` }), h('span', { text: ` · WordPress ${i.wordpress} · ${i.products} products with prices found` })),
    i.plugin && i.plugin < '0.2.0' ? h('p', { class: 'aside bad', text: 'Your connector is an older version. Upload the new one to add banners, sections and the lead counter.' }) : null,
    i.seoPlugin ? h('p', { class: 'aside', text: `${i.seoPlugin} is installed, so titles and descriptions are left to it.` }) : null,
    i.indexable === false ? h('p', { class: 'aside bad', text: 'WordPress is set to discourage search engines. Turn that off in Settings → Reading, or Google will not list this site.' }) : null,
    h('p', { text: 'The assistant reads your pages and what your competitors have that you don’t, writes the missing pieces and shows you a preview. Your live site does not change yet.' }),
    modelPicker(),
    btn,
    i.hasLive ? h('button', { class: 'link', type: 'button', text: 'Undo the last published changes', onclick: () => undo(again, fail) }) : null,
    leadsView());
}

/* ---- shared: what will change, what needs the owner, the request box ---------------------------- */

const changeTable = (rows) => table('data agent-table', 'What will change', [h('th', { scope: 'col', text: 'What' }), h('th', { scope: 'col', text: 'Change' })],
  rows.map(([what, change]) => h('tr', {}, h('th', { scope: 'row', text: what }), h('td', { text: change }))));

function needsYou(plan) {
  const manual = (plan || []).filter((p) => !p.auto);
  if (!manual.length) return null;
  return h('div', {}, h('h4', { class: 'sub', text: 'Needs you' }),
    h('ul', { class: 'agent-needs' }, manual.map((m) => h('li', {}, h('b', { text: m.label }), h('span', { text: ` ${m.why}` })))));
}

function askForm(onAsk, fail) {
  const request = h('input', { id: 'agentAsk', type: 'text', maxlength: '300', autocomplete: 'off', placeholder: 'For example: add a Pongal offer banner, or add a question about EMI' });
  const send = h('button', { class: 'btn small', type: 'submit', text: 'Ask the assistant' });
  const reply = S.reply && h('ul', { class: 'agent-reply', role: 'status' },
    (S.reply.done || []).map((t) => h('li', {}, h('b', { class: 'good', text: 'Done. ' }), t)),
    (S.reply.refused || []).map((t) => h('li', {}, h('b', { class: 'bad', text: 'Not done. ' }), t)));
  return h('form', { class: 'agent-ask', onsubmit: (e) => {
    e.preventDefault();
    if (!request.value.trim()) return;
    busy(send, 'Working on it…', () => onAsk(request.value.trim())).catch(fail);
  } },
  h('label', { for: 'agentAsk', text: 'Want something else? Say it in your own words.' }),
  h('div', { class: 'agent-ask-row' }, request, send),
  reply);
}

/* ---- 3. preview, change requests, approval ------------------------------------------------------- */

function previewView(again, fail) {
  const r = S.result;
  const link = (url, text, cls = 'btn small') => { const href = safeHref(url); return href ? h('a', { class: cls, href, target: '_blank', rel: 'noopener', text }) : null; };
  const approve = h('button', { class: 'btn primary large', type: 'button', text: 'Approve and publish' });
  approve.addEventListener('click', () => busy(approve, 'Publishing, then checking your site…', async () => {
    S.published = await call('publish');
    S.phase = 'live';
    again();
  }).catch(fail));

  return h('div', { class: 'agent-preview' },
    h('p', { class: 'agent-line' }, h('b', { text: 'Preview ready.' }), h('span', { text: ' Nothing is live yet. Look at your site with the changes, then approve.' })),
    h('p', { class: 'agent-actions' }, link(r.preview, 'Open the preview', 'btn primary'), ...(r.previewPages || []).map((p) => link(p.url, p.title))),
    changeTable(r.rows),
    r.ai ? null : h('p', { class: 'aside', text: r.aiNote }),
    writtenBy(r),
    (r.notes || []).map((n) => h('p', { class: 'aside', text: n })),
    needsYou(r.plan),
    modelPicker(),
    askForm(async (instruction) => {
      const next = await call('revise', { analysis: S.analysis, changes: S.result.changes, instruction });
      S.reply = { done: next.done, refused: next.refused };
      S.result = { ...S.result, modelUsed: next.modelUsed, modelNote: next.modelNote };
      if (next.preview) { S.result = { ...S.result, ...next }; toast('Preview updated'); }
      again();
    }, fail),
    h('p', { class: 'agent-actions' }, approve,
      h('button', { class: 'link', type: 'button', text: 'Not now', onclick: () => { S.phase = 'ready'; again(); } })));
}

/* ---- 4. published ------------------------------------------------------------------------------------- */

async function undo(again, fail) {
  try {
    await call('undo');
    S.phase = 'ready';
    S.published = null;
    if (S.info) S.info.hasLive = false;
    toast('Undone. Your site is back as it was.');
    again();
  } catch (e) { fail(e); }
}

const rerunButton = () => h('button', { class: 'btn primary large', type: 'button', text: 'Check again', onclick: () => document.dispatchEvent(new CustomEvent('leadleak:rerun')) });

function liveView(again, fail) {
  const p = S.published || {};
  const check = p.check || {};
  if (p.rolledBack) {
    return h('div', {},
      h('p', { class: 'agent-line' }, h('b', { class: 'bad', text: 'Undone automatically.' }), h('span', { text: ' The check after publishing found a problem, so your site was put back as it was.' })),
      h('ul', { class: 'agent-needs' }, (check.problems || []).map((t) => h('li', { text: t }))),
      h('p', { class: 'agent-actions' }, h('button', { class: 'btn', type: 'button', text: 'Back', onclick: () => { S.phase = 'ready'; again(); } })));
  }
  if (S.info) S.info.hasLive = true;
  const pages = (p.pages || []).map((u) => safeHref(u)).filter(Boolean);
  return h('div', {},
    h('p', { class: 'agent-line' }, h('b', { class: 'good', text: 'Published.' }), h('span', { text: ' The changes are live on your site.' })),
    h('p', { class: 'aside', text: check.checked
      ? `Checked after publishing: the pages load${check.before != null && check.after != null ? ` and the score went from ${check.before} to ${check.after}` : ''}.`
      : 'The automatic check could not run. Open your site and have a look.' }),
    pages.length ? h('p', { class: 'aside' }, 'New pages: ', pages.map((u, i) => [i ? ', ' : '', h('a', { href: u, target: '_blank', rel: 'noopener', text: new URL(u).pathname })])) : null,
    h('p', { text: 'Run the same check again to see what was fixed and how your score moved.' }),
    h('p', { class: 'agent-actions' }, rerunButton(),
      h('button', { class: 'btn', type: 'button', text: 'Ask for more changes', onclick: () => { S.phase = 'ready'; again(); } }),
      h('button', { class: 'btn', type: 'button', text: 'Undo these changes', onclick: () => undo(again, fail) })),
    leadsView());
}

/* ---- websites without the connector ------------------------------------------------------------------ */

function detailsView(again, fail) {
  const d = S.details || { city: S.analysis.city };
  const site = field('pasteSite', 'Your website', S.site, { inputmode: 'url', spellcheck: 'false' });
  const inputs = {
    name: field('pasteName', 'Business name', d.name, { placeholder: 'Left empty, we read it from your page' }),
    phone: field('pastePhone', 'Phone number', d.phone, { inputmode: 'tel' }),
    whatsapp: field('pasteWa', 'WhatsApp number (if different)', d.whatsapp, { inputmode: 'tel' }),
    address: field('pasteAddress', 'Street address', d.address),
    city: field('pasteCity', 'City', d.city),
  };
  const btn = h('button', { class: 'btn primary', type: 'submit', text: 'Prepare the fixes' });
  return h('div', { class: 'agent-grid' },
    h('form', { class: 'agent-form', onsubmit: (e) => {
      e.preventDefault();
      S.site = site.input.value.trim();
      S.details = Object.fromEntries(Object.entries(inputs).map(([k, v]) => [k, v.input.value.trim()]));
      busy(btn, 'Reading your page and writing…', async () => {
        S.code = await call('code', { details: S.details, analysis: S.analysis });
        S.reply = null;
        S.phase = 'code';
        again();
      }).catch(fail);
    } },
    site.el, Object.values(inputs).map((v) => v.el), modelPicker(), btn,
    h('button', { class: 'link', type: 'button', text: 'My website is on WordPress', onclick: () => { S.phase = 'connect'; again(); } })),
    h('div', { class: 'agent-steps' },
      h('h4', { class: 'sub', text: 'For Shopify, Odoo, Wix and your own HTML' }),
      h('p', { class: 'aside', text: 'You get a preview on a copy of your page and a small block of code to paste into your website. Only what you type here is used for your phone and address.' }),
      h('p', { class: 'aside', text: 'Product prices cannot be added this way, and publishing is by hand. One-click publishing works on WordPress.' })));
}

function codeBlock(label, hint, value) {
  if (!value) return null;
  const area = h('textarea', { rows: value.length > 200 ? '6' : '2', readonly: true, spellcheck: 'false', 'aria-label': label });
  area.value = value;
  return h('div', { class: 'agent-code' },
    h('div', { class: 'agent-code-head' }, h('b', { text: label }), h('button', { class: 'btn small', type: 'button', text: 'Copy', onclick: () => copy(value, `${label} copied`) })),
    h('p', { class: 'aside', text: hint }),
    area);
}

function codeView(again, fail) {
  const r = S.code;
  const hidden = (name, value) => h('input', { type: 'hidden', name, value });
  return h('div', { class: 'agent-preview' },
    h('p', { class: 'agent-line' }, h('b', { text: 'Ready.' }), h('span', { text: ' Look at the preview, ask for changes, then add the code to your website.' })),
    h('form', { class: 'agent-actions', method: 'post', action: '/api/preview', target: '_blank', rel: 'noopener' },
      hidden('site', S.site), hidden('payload', JSON.stringify({ changes: r.changes, details: r.details })),
      h('button', { class: 'btn primary', type: 'submit', text: 'Open the preview' })),
    changeTable(r.rows),
    r.ai === false ? h('p', { class: 'aside', text: r.aiNote }) : null,
    writtenBy(r),
    needsYou(r.plan),
    modelPicker(),
    askForm(async (instruction) => {
      const next = await call('code_revise', { details: S.details, analysis: S.analysis, changes: S.code.changes, instruction });
      S.reply = { done: next.done, refused: next.refused };
      S.code = { ...S.code, ...next };
      again();
    }, fail),
    h('h4', { class: 'sub', text: 'Add it to your website' }),
    codeBlock('Search title', 'Paste into the home page’s search title in your website builder.', r.code.title),
    codeBlock('Search description', 'Paste into the home page’s search description.', r.code.description),
    codeBlock('Code for the head', 'Goes just before </head>.', r.code.head),
    codeBlock('Code for the page', 'Goes just before </body>.', r.code.body),
    h('ul', { class: 'agent-needs' }, [
      ['Shopify', 'Online Store → Themes → Edit code → theme.liquid.'],
      ['Odoo', 'Website → Configuration → Settings → custom code for head and end of body.'],
      ['Wix', 'Settings → Custom code (needs a paid Wix plan).'],
      ['Your own HTML', 'Edit index.html in your hosting file manager.'],
    ].map(([what, where]) => h('li', {}, h('b', { text: what }), h('span', { text: ` ${where}` })))),
    h('p', { class: 'agent-actions' }, rerunButton(),
      h('button', { class: 'link', type: 'button', text: 'Change my details', onclick: () => { S.phase = 'details'; again(); } })));
}
