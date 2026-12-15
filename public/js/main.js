// Form flows: single check, comparison, and keyword search followed by comparison.
import { $, h, tone, hostOf } from './dom.js';
import { MAX_COMP, competitorValues, updateButton, addCompetitor, openCompetitors, showError } from './form.js';
import { renderScanReport } from './scan-report.js';
import { renderComparison } from './compare-report.js';
import { snapKey, snapshot, loadSnapshot, saveSnapshot } from './since.js';

let stepTimer = null;
let lastRun = null;
function showLoading(what, comparing = false) {
  $('#loadingHost').textContent = what;
  $('#loading').hidden = false;
  $('#report').hidden = true;
  document.querySelectorAll('#steps .cmp-only').forEach((li) => { li.hidden = !comparing; });
  const steps = [...document.querySelectorAll('#steps li')].filter((li) => !li.hidden);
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

function showReport() {
  const el = $('#report');
  el.hidden = false;
  el.focus({ preventScroll: true });
  el.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

/** Common request flow: loading state, fetch, error display. Returns the data or null. */
async function request(path, loading, comparing) {
  $('#formError').hidden = true;
  const btn = $('#scanBtn');
  btn.disabled = true;
  btn.textContent = comparing ? 'Comparing…' : 'Checking…';
  showLoading(loading, comparing);
  try {
    const res = await fetch(path, { headers: { Accept: 'application/json' } });
    const data = await res.json().catch(() => ({ error: 'The server returned an unexpected answer.' }));
    if (res.ok) return data;
    showError(data.error || 'The check failed.');
  } catch {
    showError('Could not reach the server. Check your connection and try again.');
  } finally {
    hideLoading();
    btn.disabled = false;
    updateButton();
  }
  $('#scan').scrollIntoView({ behavior: 'smooth' });
  return null;
}

function needUrl(value) {
  if (value) return false;
  showError('Enter your website address first, for example yourbusiness.com.');
  $('#url').focus();
  return true;
}

async function runScan(raw) {
  const value = String(raw || '').trim();
  if (needUrl(value)) return;
  const data = await request('/api/scan?url=' + encodeURIComponent(value), value.replace(/^https?:\/\//i, '').replace(/\/$/, ''), false);
  if (!data) return;
  renderScanReport(data);
  showReport();
  saveRecent(data);
  history.replaceState(null, '', '?' + new URLSearchParams({ url: value }));
}

/** typed: competitors the user entered. discovered: from search; the server swaps out unreadable ones. */
async function runCompare(raw, typed, search = null, searchProblem = '', discovered = []) {
  const value = String(raw || '').trim();
  if (needUrl(value)) return;
  const shared = new URLSearchParams({ url: value });
  typed.forEach((c) => shared.append('c', c));
  const query = new URLSearchParams(shared);
  discovered.forEach((d) => query.append('d', d));
  const data = await request('/api/compare?' + query, `${Math.min(MAX_COMP, typed.length + discovered.length) + 1} websites`, true);
  if (!data) return;
  data.search = search;
  data.searchProblem = searchProblem;
  data.input = { keyword: $('#keyword').value.trim(), city: $('#city').value.trim() };
  lastRun = { value, typed: data.comparison.sites.slice(1).map((x) => x.host) };
  if (search) {
    shared.set('q', $('#keyword').value.trim());
    if ($('#city').value.trim()) shared.set('city', $('#city').value.trim());
  }
  history.replaceState(null, '', '?' + shared);
  // The previous result for the same website and words is what "Since your last check" compares with.
  const key = snapKey(data);
  data.previous = loadSnapshot(key);
  renderComparison(data);
  saveSnapshot(key, snapshot(data));
  showReport();
}

// "Check again" after the agent published: the same website against the same competitors.
document.addEventListener('leadleak:rerun', () => { if (lastRun) runCompare(lastRun.value, lastRun.typed); });

const hostKey = (s) => String(s).trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').split('/')[0];

/** Keyword flow: ask Google who ranks, add them to the competitors the user typed, then compare. */
async function runKeyword(raw, typed) {
  const value = String(raw || '').trim();
  $('#formError').hidden = true;
  if (needUrl(value)) return;
  const btn = $('#scanBtn');
  btn.disabled = true;
  btn.textContent = 'Searching Google…';
  let found = null;
  let problem = '';
  try {
    const res = await fetch('/api/discover?' + new URLSearchParams({ url: value, q: $('#keyword').value.trim(), city: $('#city').value.trim() }));
    const data = await res.json();
    if (res.ok) found = data; else problem = data.error;
  } catch {
    problem = 'Could not reach the search. Check your connection and try again.';
  }
  btn.disabled = false;
  updateButton();
  const have = new Set([hostKey(value), ...typed.map(hostKey)]);
  const discovered = (found ? found.candidates : []).filter((c) => !have.has(c.host)).map((c) => c.url);
  if (!typed.length && !discovered.length) {
    openCompetitors(true);
    showError(problem || 'No competitor websites were found for those words. Try different words, or add competitors yourself.');
    return;
  }
  await runCompare(value, typed, found, problem, discovered);
}

function submit() {
  const typed = competitorValues();
  if ($('#keyword').value.trim()) return runKeyword($('#url').value, typed);
  return typed.length ? runCompare($('#url').value, typed) : runScan($('#url').value);
}

function renderRecent() {
  const list = JSON.parse(localStorage.getItem('ll_recent') || '[]');
  $('#recentWrap').hidden = !list.length;
  $('#recent').replaceChildren(...list.map((x) => h('li', {},
    h('button', { type: 'button', class: 'recent-row', onclick: () => { $('#url').value = x.input; runScan(x.input); } },
      h('span', { text: x.host }), h('b', { class: tone(x.score), text: `${x.score} / 100` })))));
}
function saveRecent(r) {
  const list = JSON.parse(localStorage.getItem('ll_recent') || '[]').filter((x) => x.host !== hostOf(r.url));
  list.unshift({ host: hostOf(r.url), input: r.inputUrl || r.url, score: r.score });
  localStorage.setItem('ll_recent', JSON.stringify(list.slice(0, 5)));
  renderRecent();
}

$('#scanForm').addEventListener('submit', (e) => { e.preventDefault(); submit(); });
$('#compToggle').addEventListener('click', () => { openCompetitors(true); $('#compList input').focus(); });
$('#addComp').addEventListener('click', () => addCompetitor('', true));
$('#keyword').addEventListener('input', updateButton);
document.querySelectorAll('[data-compare]').forEach((b) => b.addEventListener('click', () => {
  const [me, rest] = b.dataset.compare.split('|');
  $('#url').value = me;
  $('#keyword').value = '';
  openCompetitors(true, rest.split(','));
  runCompare(me, rest.split(','));
}));
window.addEventListener('beforeprint', () => document.querySelectorAll('details.check').forEach((d) => { d.dataset.wasOpen = d.open; d.open = true; }));
window.addEventListener('afterprint', () => document.querySelectorAll('details.check').forEach((d) => { d.open = d.dataset.wasOpen === 'true'; }));
updateButton();
renderRecent();

// A shared link fills the form and runs the same check again.
const params = new URLSearchParams(location.search);
const preset = params.get('url');
const presetComps = params.getAll('c').filter(Boolean).slice(0, MAX_COMP);
$('#keyword').value = params.get('q') || '';
$('#city').value = params.get('city') || '';
updateButton();
if (preset) {
  $('#url').value = preset;
  if (presetComps.length) openCompetitors(true, presetComps);
  if (params.get('q')) runKeyword(preset, presetComps);
  else if (presetComps.length) runCompare(preset, presetComps);
  else runScan(preset);
}
