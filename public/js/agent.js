// "Fix it for me". On WordPress: connect, prepare, preview, ask for changes in plain words, publish on
// approval, undo, run the check again, and count the leads. On other websites: preview on a copy of
// the page and take away code to paste.
import { h, toast, copy } from './dom.js';
import { section, table } from './parts.js';
import { authFetch } from './auth.js';

const EMPTY = { key: '', phase: 'connect', info: null, result: null, published: null, details: null, code: null, chat: [], gh: null, ghDone: null };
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
    h('button', { class: 'link', type: 'button', text: 'My website is not on WordPress (Shopify, Wix, GitHub…)', onclick: () => { S.site = site.input.value.trim() || S.site; S.phase = 'details'; again(); } })),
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
    S.chat = [introMessage(S.result, 'wp')];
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

/* ---- the chat with the agent ------------------------------------------------------------------- */

// Who made the model, from its id. The logos are files in /img/models/; replace a file to change a logo.
const MAKERS = [
  [/qwen/i, 'qwen', 'Qwen'], [/nvidia|nemotron/i, 'nvidia', 'NVIDIA'], [/llama|meta-/i, 'meta', 'Meta Llama'],
  [/gemma|gemini|google/i, 'google', 'Google'], [/deepseek/i, 'deepseek', 'DeepSeek'], [/mistral|mixtral/i, 'mistral', 'Mistral'],
  [/gpt|openai/i, 'openai', 'OpenAI'], [/claude|anthropic/i, 'anthropic', 'Anthropic'],
];
export function makerOf(model) {
  const m = MAKERS.find(([re]) => re.test(model || ''));
  return m ? { id: m[1], name: m[2] } : { id: 'leadleak', name: 'LeadLeak' };
}

/** The model behind a provider label the server reported, or the current pick when none. */
function modelInfo(label) {
  const c = (label && choices?.find((x) => x.label === label)) || (label ? null : chosen());
  const model = c?.model || '';
  return { label: c?.label || label || '', model, maker: makerOf(model), local: Boolean(c?.local) };
}

const logo = (info) => h('img', { class: 'chat-logo', src: `/img/models/${info.maker.id}.svg`, alt: '', width: '36', height: '36' });

function introMessage(r, kind) {
  const n = (r.rows || []).length;
  const changes = n === 1 ? '1 change' : `${n} changes`;
  const name = r.facts?.name || r.details?.name || 'your website';
  return {
    who: 'agent',
    model: r.modelUsed || '',
    text: kind === 'code'
      ? `I prepared ${changes} for ${name}, using only the details you gave me and what is on your page. Open the preview to see them, then copy the code into your website.`
      : `I prepared ${changes} for ${name}, using only details from your own website. Open the preview to see them. Nothing is live yet.`,
    note: r.ai === false ? r.aiNote : r.modelNote || '',
  };
}

function bubble(m) {
  if (m.who === 'me') return h('div', { class: 'chat-msg me' }, h('div', { class: 'chat-bubble', text: m.text }));
  const info = modelInfo(m.model);
  const who = m.model
    ? [h('b', { text: info.maker.name }), h('span', { text: info.model ? ` · ${info.model}${info.local ? ', on this computer' : ` via ${info.label}`}` : ` · ${info.label}` })]
    : [h('b', { text: 'LeadLeak' }), h('span', { text: ' · ready-made wording, no AI' })];
  return h('div', { class: 'chat-msg agent' }, logo(m.model ? info : { maker: makerOf('') }),
    h('div', { class: 'chat-bubble' },
      h('p', { class: 'chat-who' }, who),
      m.text ? h('p', { text: m.text }) : null,
      (m.done?.length || m.refused?.length) ? h('ul', { class: 'chat-list' },
        (m.done || []).map((t) => h('li', {}, h('b', { class: 'good', text: 'Done. ' }), t)),
        (m.refused || []).map((t) => h('li', {}, h('b', { class: 'bad', text: 'Not done. ' }), t))) : null,
      m.updated ? h('p', { class: 'chat-note', text: 'The preview is updated.' }) : null,
      m.note ? h('p', { class: 'chat-note', text: m.note }) : null,
      m.error ? h('p', { class: 'chat-note bad', text: m.error }) : null));
}

const typing = (info) => h('div', { class: 'chat-msg agent' }, logo(info),
  h('div', { class: 'chat-bubble chat-typing', 'aria-label': 'The agent is writing' }, h('i'), h('i'), h('i')));

function chatHead(again) {
  if (!choices) call('models').then((r) => { choices = r.models || []; if (!chosen() && choices.length) S.model = choices[0].id; again(); }).catch(() => { choices = []; });
  const info = modelInfo('');
  const pick = choices && choices.length > 1
    ? h('label', { class: 'chat-pick' }, h('span', { text: 'AI' }),
      h('select', { onchange: (e) => { S.model = e.target.value; remember(); again(); } },
        choices.map((c) => h('option', { value: c.id, selected: c.id === S.model, text: `${c.label} · ${makerOf(c.model).name}` }))))
    : null;
  return h('div', { class: 'chat-head' }, logo(info),
    h('div', { class: 'chat-head-text' },
      h('b', { text: 'LeadLeak agent' }),
      h('span', { text: info.model ? `Working with ${info.maker.name} · ${info.model}${info.local ? ', on this computer' : ''}` : noAi() ? 'No AI model is switched on here, so only ready-made wording is used' : 'Ready-made wording when no AI is available' })),
    pick);
}

// The server offers no model at all: typed requests cannot work, so the box says so instead of failing.
const noAi = () => Array.isArray(choices) && choices.length === 0;

const SUGGEST = ['Add a Pongal offer banner', 'Add a question about EMI', 'Make the WhatsApp message friendlier'];

/** The conversation: your requests, the agent's answers, and a box to type in. */
function chatPanel(send, again) {
  const log = h('div', { class: 'chat-log', role: 'log', 'aria-label': 'Conversation with the agent' }, S.chat.map(bubble));
  const off = noAi();
  const input = h('textarea', { id: 'agentAsk', rows: '1', maxlength: '300', disabled: off, 'aria-describedby': off ? 'agentNoAi' : null,
    placeholder: off ? 'Needs an AI model' : 'Ask for a change…', 'aria-label': 'Ask the agent for a change' });
  const btn = h('button', { class: 'chat-send', type: 'submit', 'aria-label': 'Send', text: '↑', disabled: off });
  const grow = () => {
    input.style.height = 'auto';
    input.style.height = `${Math.min(input.scrollHeight, 160)}px`;
    input.style.overflowY = input.scrollHeight > 160 ? 'auto' : 'hidden';
  };
  input.addEventListener('input', grow);
  const form = h('form', { class: off ? 'chat-compose is-off' : 'chat-compose', onsubmit: async (e) => {
    e.preventDefault();
    const text = input.value.trim();
    if (!text || btn.disabled) return;
    S.chat.push({ who: 'me', text });
    input.value = ''; grow();
    btn.disabled = true; input.disabled = true;
    log.append(bubble(S.chat.at(-1)), typing(modelInfo('')));
    log.scrollTop = log.scrollHeight;
    try {
      const r = await send(text);
      S.chat.push({ who: 'agent', model: r.modelUsed || '', done: r.done, refused: r.refused, updated: Boolean(r.preview || r.code), note: r.modelNote || '' });
    } catch (err) {
      S.chat.push({ who: 'agent', model: '', error: err.message });
    }
    S.focusChat = true;
    again();
  } }, input, btn);
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); form.requestSubmit(); } });
  const chips = !off && S.chat.length < 2 ? h('div', { class: 'chat-chips' },
    SUGGEST.map((t) => h('button', { type: 'button', class: 'chat-chip', text: t, onclick: () => { input.value = t; form.requestSubmit(); } }))) : null;
  requestAnimationFrame(() => {
    log.scrollTop = log.scrollHeight;
    if (S.focusChat) { S.focusChat = false; input.focus(); }
  });
  return h('section', { class: 'chat', 'aria-label': 'Chat with the agent' }, chatHead(again), log, chips, form,
    off ? h('p', { id: 'agentNoAi', class: 'chat-foot chat-off', text: 'No AI model is switched on for this website yet. The ready-made fixes still work: open the preview and publish them.' })
      : h('p', { class: 'chat-foot', text: 'The agent only uses facts from your website or from you. It will not invent offers, prices or promises.' }));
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

  if (!S.chat?.length) S.chat = [introMessage(r, 'wp')];
  return h('div', { class: 'agent-room' },
    chatPanel(async (instruction) => {
      const next = await call('revise', { analysis: S.analysis, changes: S.result.changes, instruction });
      S.result = { ...S.result, modelUsed: next.modelUsed, modelNote: next.modelNote };
      if (next.preview) { S.result = { ...S.result, ...next }; toast('Preview updated'); }
      return next;
    }, again),
    h('aside', { class: 'agent-side' },
      h('p', { class: 'agent-line' }, h('b', { text: 'Preview ready.' }), h('span', { text: ' Nothing is live yet.' })),
      h('p', { class: 'agent-actions' }, link(r.preview, 'Open the preview', 'btn primary'), ...(r.previewPages || []).map((p) => link(p.url, p.title))),
      h('details', { class: 'agent-changes' }, h('summary', { text: `What will change (${(r.rows || []).length})` }), changeTable(r.rows)),
      (r.notes || []).map((n) => h('p', { class: 'aside', text: n })),
      needsYou(r.plan),
      h('p', { class: 'agent-actions' }, approve,
        h('button', { class: 'link', type: 'button', text: 'Not now', onclick: () => { S.phase = 'ready'; again(); } }))));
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
        S.chat = [introMessage(S.code, 'code')];
        S.phase = 'code';
        again();
      }).catch(fail);
    } },
    site.el, Object.values(inputs).map((v) => v.el), modelPicker(), btn,
    h('button', { class: 'link', type: 'button', text: 'My website is on WordPress', onclick: () => { S.phase = 'connect'; again(); } })),
    h('div', { class: 'agent-steps' },
      h('h4', { class: 'sub', text: 'For Shopify, Odoo, Wix, GitHub and your own HTML' }),
      h('p', { class: 'aside', text: 'You get a preview on a copy of your page and a small block of code to paste into your website. Only what you type here is used for your phone and address.' }),
      h('p', { class: 'aside', text: 'Product prices cannot be added this way. One-click publishing works on WordPress, and on sites deployed from GitHub.' })));
}

/* ---- websites deployed from GitHub: commit the fixes to the default branch -------------------------- */

const short = (sha) => String(sha || '').slice(0, 7);

function githubBox(again, fail) {
  const gh = S.gh;
  if (S.ghDone) {
    const d = S.ghDone;
    return h('div', { class: 'agent-gh' },
      h('h4', { class: 'sub', text: 'GitHub' }),
      d.unchanged ? h('p', { text: 'Nothing new to push: the page already has these fixes.' })
        : h('p', {}, h('b', { class: 'good', text: 'Pushed to ' + d.branch + '. ' }), 'Your host redeploys the site if it deploys from GitHub. ',
          d.commitUrl ? h('a', { href: d.commitUrl, target: '_blank', rel: 'noopener', text: `Commit ${short(d.commit)}` }) : null),
      h('p', { class: 'agent-actions' },
        rerunButton(),
        d.commit ? h('button', { class: 'btn', type: 'button', text: 'Undo this push', onclick: (e) => busy(e.target, 'Undoing…', async () => {
          await call('gh_undo', { github: gh, commit: d.commit });
          S.ghDone = null;
          toast('Undone on GitHub. Your host will redeploy the old page.');
          again();
        }).catch(fail) }) : null));
  }
  if (gh?.branch) {
    const push = h('button', { class: 'btn primary large', type: 'button', text: `Approve and push to ${gh.branch}` });
    push.addEventListener('click', () => busy(push, 'Pushing to GitHub…', async () => {
      S.ghDone = await call('gh_publish', { github: gh, details: S.details, changes: S.code.changes });
      again();
    }).catch(fail));
    return h('div', { class: 'agent-gh' },
      h('h4', { class: 'sub', text: 'GitHub' }),
      h('p', { class: 'aside' }, 'Connected to ', h('b', { text: gh.repo }), ` · ${gh.path} · branch ${gh.branch}`),
      gh.canPush === false ? h('p', { class: 'aside bad', text: 'This token cannot push to the repository. Give it Contents: read and write.' }) : null,
      h('p', { class: 'aside', text: `Approving commits the fixes straight to ${gh.branch}. Your site changes when your host redeploys. You can undo it here.` }),
      push,
      h('button', { class: 'link', type: 'button', text: 'Use another repository', onclick: () => { S.gh = null; again(); } }));
  }
  const repo = field('ghRepo', 'Repository', gh?.repo, { placeholder: 'owner/website', spellcheck: 'false' });
  const path = field('ghPath', 'Page file', gh?.path || 'index.html', { spellcheck: 'false' });
  const token = field('ghToken', 'GitHub token', '', { type: 'password', spellcheck: 'false', placeholder: 'github_pat_…' });
  const btn = h('button', { class: 'btn', type: 'submit', text: 'Connect GitHub' });
  return h('form', { class: 'agent-gh', onsubmit: (e) => {
    e.preventDefault();
    const github = { repo: repo.input.value.trim(), path: path.input.value.trim(), token: token.input.value.trim() };
    busy(btn, 'Connecting…', async () => {
      const r = await call('gh_connect', { github });
      S.gh = { ...github, repo: r.repo, path: r.path, branch: r.branch, canPush: r.canPush };
      again();
    }).catch(fail);
  } },
  h('h4', { class: 'sub', text: 'Site deployed from GitHub?' }),
  h('p', { class: 'aside', text: 'Connect the repository and the agent pushes the fixes for you after you approve.' }),
  repo.el, path.el, token.el,
  h('p', { class: 'aside', text: 'Create a fine-grained token on GitHub with Contents: read and write for this one repository. It stays in this browser tab and LeadLeak does not store it.' }),
  btn);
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
  if (!S.chat?.length) S.chat = [introMessage(r, 'code')];
  return h('div', { class: 'agent-preview' },
    h('div', { class: 'agent-room' },
      chatPanel(async (instruction) => {
        const next = await call('code_revise', { details: S.details, analysis: S.analysis, changes: S.code.changes, instruction });
        S.code = { ...S.code, ...next };
        return next;
      }, again),
      h('aside', { class: 'agent-side' },
        h('p', { class: 'agent-line' }, h('b', { text: 'Ready.' }), h('span', { text: ' Look at the preview, then add the code to your website.' })),
        h('form', { class: 'agent-actions', method: 'post', action: '/api/preview', target: '_blank', rel: 'noopener' },
          hidden('site', S.site), hidden('payload', JSON.stringify({ changes: r.changes, details: r.details })),
          h('button', { class: 'btn primary', type: 'submit', text: 'Open the preview' })),
        h('details', { class: 'agent-changes' }, h('summary', { text: `What will change (${(r.rows || []).length})` }), changeTable(r.rows)),
        needsYou(r.plan),
        githubBox(again, fail))),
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
