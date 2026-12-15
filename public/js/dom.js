// Small DOM and formatting helpers. Everything that comes from a scanned website is inserted as
// text, never as HTML, so a hostile page title cannot inject script.

export const $ = (sel) => document.querySelector(sel);

export function h(tag, props, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k === 'style') el.style.cssText = v; // CSSOM is allowed under a strict CSP; style attributes are not
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat(Infinity)) {
    if (c === undefined || c === null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

export const tone = (score) => (score >= 75 ? 'good' : score >= 50 ? 'warn' : 'bad');
export const hostOf = (u) => { try { return new URL(u).host; } catch { return u; } };
export const ordinal = (n) => { const s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); };
export const points = (x) => (x >= 9.95 ? Math.round(x) : Math.round(x * 10) / 10);
export const minutes = (m) => (m < 60 ? `${m} min` : `${Math.round((m / 60) * 10) / 10} hr`);
export const rankLabel = (s) => `${s.tie ? '=' : ''}${ordinal(s.rank)}`;
export const longDate = (iso) => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'long', year: 'numeric', hour: 'numeric', minute: '2-digit' });

export function toast(msg) {
  let t = $('.toast');
  if (!t) { t = h('div', { class: 'toast', role: 'status' }); document.body.append(t); }
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(t.timer);
  t.timer = setTimeout(() => t.classList.remove('show'), 2200);
}

export async function copy(text, okMsg) {
  try { await navigator.clipboard.writeText(text); toast(okMsg); }
  catch {
    const ta = h('textarea', { 'aria-hidden': 'true' }); ta.value = text;
    document.body.append(ta); ta.select(); document.execCommand('copy'); ta.remove(); toast(okMsg);
  }
}

export const loadScript = (src) => new Promise((resolve, reject) => document.head.append(h('script', { src, onload: resolve, onerror: reject })));
