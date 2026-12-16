// Landing page: product preview tabs, the sign-in window and the website box that opens the checker.
import { authReady, currentUser, onUserChange, signInWithGoogle, signOutUser, safeNext } from './auth.js';

const $ = (s) => document.querySelector(s);
const params = new URLSearchParams(location.search);

// Old share links were /?url=…; the checker now lives at /app.
if (params.get('url')) location.replace('/app' + location.search);

// Sizes in the example dashboards come from data attributes (inline styles are blocked by our policy).
document.querySelectorAll('[data-w]').forEach((el) => el.style.setProperty('--w', `${el.dataset.w}%`));
document.querySelectorAll('[data-h]').forEach((el) => el.style.setProperty('--h', `${el.dataset.h}%`));
document.querySelectorAll('[data-v]').forEach((el) => {
  const fg = el.querySelector('.ring-fg');
  requestAnimationFrame(() => setTimeout(() => fg.style.setProperty('--v', el.dataset.v), 200));
});

/* ---- tabs (keyboard: arrow keys, Home, End) --------------------------------------------------- */
const tabs = [...document.querySelectorAll('[role="tab"]')];
function select(tab, focus = false) {
  tabs.forEach((t) => {
    const on = t === tab;
    t.setAttribute('aria-selected', String(on));
    t.tabIndex = on ? 0 : -1;
    document.getElementById(t.getAttribute('aria-controls')).hidden = !on;
  });
  if (focus) tab.focus();
}
tabs.forEach((t, i) => {
  t.addEventListener('click', () => select(t));
  t.addEventListener('keydown', (e) => {
    const go = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key];
    if (go === undefined) return;
    e.preventDefault();
    select(tabs[(go + tabs.length) % tabs.length], true);
  });
});

/* ---- sections fade in as they scroll into view ------------------------------------------------ */
if ('IntersectionObserver' in window && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
  const io = new IntersectionObserver((entries) => entries.forEach((e) => {
    if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
  }), { rootMargin: '0px 0px -10% 0px' });
  document.querySelectorAll('.band h2, .card, .row, .flow li, .faq details, .facts-row div, .cta-inner').forEach((el) => {
    el.classList.add('reveal');
    io.observe(el);
  });
}

/* ---- sign-in ----------------------------------------------------------------------------------- */
const dialog = $('#signinDialog');
let afterSignIn = '/app';

function showSignIn(next) {
  afterSignIn = safeNext(next);
  $('#signinError').hidden = true;
  if (!dialog.open) dialog.showModal();
}

$('#googleBtn').addEventListener('click', async () => {
  const btn = $('#googleBtn');
  btn.disabled = true;
  try {
    const user = await signInWithGoogle();
    if (user === undefined || user) location.assign(afterSignIn); // undefined: sign-in is switched off
  } catch (e) {
    $('#signinError').textContent = e.message;
    $('#signinError').hidden = false;
  } finally {
    btn.disabled = false;
  }
});

function renderAccount(user) {
  const box = $('#account');
  if (!user) {
    box.innerHTML = '';
    const signIn = Object.assign(document.createElement('button'), { className: 'btn ghost', type: 'button', textContent: 'Sign in' });
    signIn.addEventListener('click', () => showSignIn('/app'));
    const go = Object.assign(document.createElement('a'), { className: 'btn primary', href: '#start', textContent: 'Check free' });
    box.append(...(user === undefined ? [go] : [signIn, go]));
    return;
  }
  const name = user.displayName || user.email || 'Signed in';
  const who = Object.assign(document.createElement('span'), { className: 'user' });
  if (user.photoURL) who.append(Object.assign(document.createElement('img'), { src: user.photoURL, alt: '', referrerPolicy: 'no-referrer' }));
  else who.append(Object.assign(document.createElement('span'), { className: 'avatar', textContent: name[0].toUpperCase() }));
  who.append(Object.assign(document.createElement('span'), { textContent: name.split(' ')[0] }));
  const out = Object.assign(document.createElement('button'), { className: 'linkish', type: 'button', textContent: 'Sign out' });
  out.addEventListener('click', () => signOutUser());
  const open = Object.assign(document.createElement('a'), { className: 'btn primary', href: '/app', textContent: 'Open LeadLeak' });
  box.replaceChildren(who, out, open);
}
onUserChange(renderAccount);

/* ---- the website box: sign in if needed, then open the checker -------------------------------- */
$('#heroForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const url = $('#heroUrl').value.trim();
  const q = $('#heroQuery').value.trim();
  if (!url) {
    $('#heroError').textContent = 'Enter your website address first, for example yourbusiness.com.';
    $('#heroError').hidden = false;
    $('#heroUrl').focus();
    return;
  }
  $('#heroError').hidden = true;
  const next = '/app?' + new URLSearchParams(q ? { url, q } : { url });
  const user = await currentUser();
  if (user === null) showSignIn(next); else location.assign(next);
});

// Sent here to sign in (from the checker, or an old link): open the window straight away.
if (params.get('signin')) {
  authReady().then(async (a) => {
    if (!a) return location.replace(safeNext(params.get('next'))); // sign-in switched off
    if (await currentUser()) return location.replace(safeNext(params.get('next')));
    showSignIn(params.get('next'));
  });
}
