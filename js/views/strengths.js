// Strength Atlas: the strength chips on the win and bank sheets, the Inspire
// card, the Atlas screen, the evidence sheet and the strengths editor. Pure:
// state in, markup out; events are wired in main.js through data-action.
// No counts anywhere: order and size carry the pattern, only dates are numbers.

import { esc } from '../views.js';
import { dayLabel } from '../checkin.js';
import { whenLabel } from './menu.js';
import { strengthRanks, topTwo } from '../strengths.js';

// Visible strengths, plus any selected hidden one so it can still be unticked.
export function strengthChips(list, selected = [], { label }) {
  const on = new Set(selected);
  const shown = list.filter((s) => !s.hidden || on.has(s.id));
  return `
    <fieldset class="field strength-chips"><legend class="field-label">${esc(label)}</legend>
      <div class="chips">${shown.map((s) => `
        <label class="chip-radio"><input type="checkbox" name="strength" value="${esc(s.id)}"${on.has(s.id) ? ' checked' : ''}><span class="tag">${esc(s.name)}</span></label>`).join('')}
      </div>
      <button type="button" class="link" data-action="strengths-edit">Edit strengths</button>
    </fieldset>`;
}

export const atlasCard = () => `
  <button type="button" class="card menu-card atlas-card" data-action="atlas-open">
    <span class="row-title">🧭 Strength Atlas</span>
    <span class="row-sub">What you're good at, from the evidence.</span>
  </button>`;

const toggle = (window) => `
    <div class="chips atlas-toggle" role="group" aria-label="When">
      ${[['lately', 'Lately'], ['all', 'All along']].map(([w, label]) => `<button type="button" class="chip${w === window ? ' on' : ''}" data-action="atlas-window" data-window="${w}" aria-pressed="${w === window}">${label}</button>`).join('')}
    </div>`;

export function atlasScreen(items, list, now, window) {
  const any = strengthRanks(items, list, now, 'all').length;
  const ranks = strengthRanks(items, list, now, window);
  let body;
  if (!any) body = '<p class="empty">Tag a win or tonight\'s bank entry with a strength, and your Atlas will grow here.</p>';
  else if (!ranks.length) body = `${toggle(window)}<p class="empty">Your recent wins haven't been tagged yet. All along shows everything.</p>`;
  else {
    body = `${toggle(window)}
    <p class="atlas-top">Shows up most: ${esc(topTwo(ranks).join(', '))}</p>
    <ul class="atlas">${ranks.map((r) => `
      <li><button type="button" class="atlas-strength tier-${r.tier}" data-action="atlas-strength" data-id="${esc(r.strength.id)}">${esc(r.strength.name)}</button></li>`).join('')}
    </ul>`;
  }
  return `
  <section class="atlas-screen">
    <div class="menu-head">
      <button type="button" class="search-back" data-action="atlas-close" aria-label="Back">←</button>
      <h2>🧭 Strength Atlas</h2>
    </div>
    ${body}
  </section>`;
}

const firstLine = (e) => [e.effort, ...(e.success ?? []).map((s) => s.text), e.progress]
  .map((t) => String(t ?? '').trim()).find(Boolean) ?? '';

function evidenceRow(i) {
  if (i.kind === 'bank') {
    return `
      <li><button type="button" class="row win-row" data-action="atlas-bank" data-id="${esc(i.id)}">
        <span class="row-main"><span class="row-title">🏦 ${esc(firstLine(i))}</span></span>
        <span class="when">${esc(dayLabel(i.day))}</span>
      </button></li>`;
  }
  return `
      <li><button type="button" class="row win-row" data-action="atlas-win" data-id="${esc(i.id)}">
        <span class="row-main"><span class="row-title">🏆 ${esc(i.text)}</span></span>
        ${i.when ? `<span class="when">${esc(whenLabel(i.when))}</span>` : ''}
      </button></li>`;
}

// Read-only: the wins and bank entries that used this strength (from evidence()).
export function evidenceSheet(strength, entries) {
  return `
  <div class="sheet-body atlas-evidence" data-strength="${esc(strength.id)}">
    <h2 class="ck-title">🧭 ${esc(strength.name)}</h2>
    <ul class="list">${entries.map(evidenceRow).join('')}</ul>
    <div class="actions"><button type="button" class="btn btn-strong" data-action="close">Close</button></div>
  </div>`;
}

// rows: [{ id|null, name, hidden? }] — a new row has no id until it is saved.
export function strengthsSheet(rows) {
  return `
  <form class="sheet-body contexts-sheet strengths-sheet" data-form="strengths" novalidate>
    <h2>Strengths</h2>
    <p class="muted ck-hint">Hidden ones stay on your old wins.</p>
    <ul class="ctx-rows">${rows.map((s, i) => `
      <li class="ctx-row${s.hidden ? ' is-hidden' : ''}">
        <input name="name" value="${esc(s.name)}" autocomplete="off" aria-label="Name" placeholder="Name">
        <button type="button" class="btn btn-quiet strength-hide" data-action="strength-hide" data-index="${i}" aria-pressed="${Boolean(s.hidden)}">${s.hidden ? 'Show' : 'Hide'}</button>
      </li>`).join('')}
    </ul>
    <button type="button" class="btn" data-action="strength-add">+ Add one</button>
    <div class="actions">
      <button type="submit" class="btn btn-strong">Save</button>
      <button type="button" class="btn btn-quiet" data-action="close">Cancel</button>
    </div>
  </form>`;
}
