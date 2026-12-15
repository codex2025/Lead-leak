// The optional competitor inputs and the label of the main button.
import { $, h } from './dom.js';

export const MAX_COMP = 5;
const rows = () => [...document.querySelectorAll('#compList input')];

export function competitorValues() {
  if ($('#compBox').hidden) return [];
  return rows().map((i) => i.value.trim()).filter(Boolean);
}

export function updateButton() {
  const n = competitorValues().length;
  $('#scanBtn').textContent = $('#keyword').value.trim() ? 'Find competitors and compare' : n ? `Compare ${n + 1} websites` : 'Check my website';
  $('#addComp').hidden = rows().length >= MAX_COMP;
}

export function addCompetitor(value = '', focus = false) {
  const list = $('#compList');
  const n = list.children.length;
  if (n >= MAX_COMP) return;
  const id = `comp${Date.now()}${n}`;
  const input = h('input', { id, type: 'text', inputmode: 'url', autocomplete: 'off', spellcheck: 'false', placeholder: `competitor${n + 1}.com`, oninput: updateButton });
  input.value = value;
  const row = h('div', { class: 'comp-row' },
    h('label', { for: id, class: 'sr-only', text: `Competitor ${n + 1} website` }), input,
    h('button', { type: 'button', class: 'comp-del', 'aria-label': `Remove competitor ${n + 1}`, text: '×', onclick: () => {
      row.remove();
      if (!list.children.length) addCompetitor();
      updateButton();
    } }));
  list.append(row);
  if (focus) input.focus();
  updateButton();
}

export function openCompetitors(open, values = []) {
  $('#compBox').hidden = !open;
  $('#compToggle').hidden = open;
  $('#compToggle').setAttribute('aria-expanded', String(open));
  if (open) {
    $('#compList').replaceChildren();
    (values.length ? values : ['']).slice(0, MAX_COMP).forEach((v) => addCompetitor(v));
  }
  updateButton();
}

export function showError(msg) {
  const e = $('#formError');
  e.textContent = msg;
  e.hidden = false;
}
