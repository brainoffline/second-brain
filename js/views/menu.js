// Winning Menu: the Inspire card, the menu screen, the add/edit sheet, the
// "start with three" sheet, reading wins before something hard, and the
// promote button. Pure: state in, markup out; events are wired in main.js
// through data-action. No counts anywhere: only dates appear as numbers.

import { esc, photoField } from '../views.js';
import { MONTHS } from '../checkin.js';
import { menuSections } from '../menu.js';
import { strengthChips } from './strengths.js';

export function whenLabel(when) {
  if (!when) return '';
  const [y, m, d] = when.split('-');
  if (d) return `${Number(d)} ${MONTHS[Number(m) - 1]} ${y}`;
  if (m) return `${MONTHS[Number(m) - 1]} ${y}`;
  return y;
}

export const menuCard = () => `
  <button type="button" class="card menu-card" data-action="menu-open">
    <span class="row-title">🏆 Winning Menu</span>
    <span class="row-sub">The wins you're proud of, for when it feels hard.</span>
  </button>`;

function winRow(w) {
  return `
      <li><button type="button" class="row win-row" data-action="menu-win-open" data-id="${esc(w.id)}">
        <span class="row-main"><span class="row-title">${esc(w.text)}</span></span>
        ${w.when ? `<span class="when">${esc(whenLabel(w.when))}</span>` : ''}
      </button></li>`;
}

const list = (wins) => `<ul class="list">${wins.map(winRow).join('')}</ul>`;

export function menuScreen(items, now) {
  const s = menuSections(items, now);
  const any = s.biggest.length || s.thisYear.length || s.earlier.length;
  const body = any
    ? `
    ${s.biggest.length ? `<section><h3>⭐ Biggest</h3>${list(s.biggest)}</section>` : ''}
    ${s.thisYear.length ? `<section><h3>This year</h3>${list(s.thisYear)}</section>` : ''}
    ${s.goals.length ? `<section><h3>For a goal</h3>${s.goals.map((g) => `
      <h4>${esc(g.project.emoji || '📁')} ${esc(g.project.name)}</h4>${list(g.wins)}`).join('')}</section>` : ''}
    ${s.earlier.length ? `<details class="menu-earlier"><summary>Earlier</summary>${list(s.earlier)}</details>` : ''}`
    : `
    <div class="card menu-start">
      <p>Start with three: what are you proud of?</p>
      <div class="actions"><button type="button" class="btn btn-strong" data-action="win-start">Write them down</button></div>
    </div>`;
  return `
  <section class="menu-screen">
    <div class="menu-head">
      <button type="button" class="search-back" data-action="menu-close" aria-label="Back">←</button>
      <h2>🏆 Winning Menu</h2>
      <button type="button" class="btn" data-action="win-add">+ Add a win</button>
    </div>
    ${body}
  </section>`;
}

// opts: { projects — active projects for the goal picker, linked — the win's own project even if
// finished (so saving never drops the link), saved — already in the store, strengths — the strength list for the chips }.
export function winSheet(w, { projects = [], linked = null, saved = false, strengths = null } = {}) {
  const choices = linked && !projects.some((p) => p.id === linked.id) ? [...projects, linked] : projects;
  const options = [`<option value=""${w.projectId ? '' : ' selected'}>None</option>`,
    ...choices.map((p) => `<option value="${esc(p.id)}"${p.id === w.projectId ? ' selected' : ''}>${esc(p.name)}</option>`)].join('');
  return `
  <form class="sheet-body win-sheet" data-form="win" data-id="${esc(w.id)}" novalidate>
    <h2 class="ck-title">🏆 ${saved ? 'Your win' : 'Add a win'}</h2>
    <label class="field"><span class="field-label">What did you do?</span>
      <textarea name="text" rows="2">${esc(w.text)}</textarea></label>
    <label class="field"><span class="field-label">Roughly when (a year is enough)</span>
      <input name="when" value="${esc(w.when ?? '')}" placeholder="2026" inputmode="numeric" autocomplete="off"></label>
    ${photoField(w, { saved })}
    <label class="bank-win"><input type="checkbox" name="biggest"${w.biggest ? ' checked' : ''}> <span>⭐ Biggest</span></label>
    ${strengths ? strengthChips(strengths, w.strengths ?? [], { label: 'Which strength?' }) : ''}
    <label class="field"><span class="field-label">For a goal (optional)</span>
      <select name="projectId">${options}</select></label>
    <label class="field"><span class="field-label">Note (optional)</span>
      <textarea name="note" rows="2">${esc(w.note ?? '')}</textarea></label>
    <div class="actions">
      <button type="button" class="btn btn-strong" data-action="win-save">Save</button>
      <button type="button" class="btn btn-quiet" data-action="close">Close</button>
      ${saved ? '<button type="button" class="btn btn-quiet" data-action="win-bin">Delete</button>' : ''}
    </div>
  </form>`;
}

export function startSheet() {
  return `
  <form class="sheet-body win-start" data-form="win-start" novalidate>
    <h2 class="ck-title">🏆 Start with three</h2>
    <p class="muted ck-hint">What are you proud of? Big or small, any time in your life.</p>
    ${[1, 2, 3].map(() => '<input class="field" name="start" autocomplete="off">').join('')}
    <div class="actions">
      <button type="button" class="btn btn-strong" data-action="win-start-save">Save</button>
      <button type="button" class="btn btn-quiet" data-action="close">Close</button>
    </div>
  </form>`;
}

const readList = (wins) => `<ul class="win-read">${wins.map((w) => `<li>${esc(w.text)}${w.when ? ` <span class="muted">${esc(whenLabel(w.when))}</span>` : ''}</li>`).join('')}</ul>`;

// Read-only, before something hard: this project's wins, then the biggest.
export function readWinsSheet({ project, wins = [], biggest = [] }) {
  return `
  <div class="sheet-body win-read-sheet">
    <h2 class="ck-title">🏆 Your wins${project ? ` for ${esc(project.name)}` : ''}</h2>
    ${wins.length ? readList(wins) : ''}
    ${biggest.length ? `<h3>⭐ Biggest</h3>${readList(biggest)}` : ''}
    <div class="actions"><button type="button" class="btn btn-strong" data-action="close">Back to it</button></div>
  </div>`;
}

export function promoteButton(existing, { kind, id }) {
  return existing
    ? `<button type="button" class="btn win-promote" data-action="menu-win-open" data-id="${esc(existing.id)}">⭐ On your Winning Menu</button>`
    : `<button type="button" class="btn win-promote" data-action="win-promote" data-kind="${esc(kind)}" data-id="${esc(id)}">⭐ Add to Winning Menu</button>`;
}

export function biggestBlock(wins) {
  if (!wins.length) return '';
  return `
    <section class="card bank-read biggest-block">
      <div class="card-label">⭐ Your biggest wins</div>
      ${readList(wins)}
    </section>`;
}
