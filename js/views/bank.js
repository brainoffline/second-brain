// Confidence Bank: the evening card, the bank sheet, a day's entries and the
// reread sheet. Pure: state in, markup out. Events are wired in main.js
// through data-action. No counts anywhere: evidence, not a score.

import { esc, photoField } from '../views.js';
import { dayLabel } from '../checkin.js';
import { biggestBlock } from './menu.js';
import { strengthChips } from './strengths.js';

export function bankCard({ banked = false } = {}) {
  return banked
    ? `
  <section class="card bank-card banked">
    <div class="actions">
      <button type="button" class="btn bank-banked" data-action="bank-day">🏦 Banked today ✓</button>
      <button type="button" class="link" data-action="bank-open">add more</button>
    </div>
  </section>`
    : `
  <section class="card bank-card">
    <div class="card-label">🏦 Confidence Bank</div>
    <p class="card-sub">What went right today, even a little?</p>
    <div class="actions">
      <button type="button" class="btn btn-strong" data-action="bank-open">Add to the bank</button>
    </div>
  </section>`;
}

// `today` is the current bank day (bankDay(now)), so after midnight "Tonight" is still last night.
const dayTitle = (day, today) => (day === today ? 'Tonight' : esc(dayLabel(day)));

const lines = (s) => String(s ?? '').split('\n').map((l) => l.trim()).filter(Boolean);

// ticked: saved wins always; offered wins only on a new entry, so an edit never adds what was unticked.
function winBox(w, ticked) {
  return `
        <label class="bank-win"><input type="checkbox" name="win"${ticked ? ' checked' : ''} data-text="${esc(w.text)}"${w.fromId ? ` data-from-id="${esc(w.fromId)}"` : ''}>
          <span>${esc(w.text)}</span></label>`;
}

// opts: { wins — [{ text, fromId }] still to offer, today — the current bankDay(now), saved — already in the store }.
export function bankSheet(entry, { wins = [], today, saved = false, strengths = null, unticked = [] }) {
  const kept = (entry.success ?? []).filter((s) => s.fromId);
  const own = (entry.success ?? []).filter((s) => !s.fromId).map((s) => s.text).join('\n');
  const offered = wins.filter((w) => !kept.some((k) => k.fromId === w.fromId));
  const boxes = [...kept.map((w) => winBox(w, true)), ...offered.map((w) => winBox(w, !saved && !unticked.includes(w.fromId)))].join('');
  return `
  <form class="sheet-body bank-sheet" data-form="bank" data-id="${esc(entry.id)}" data-day="${esc(entry.day)}" novalidate>
    <h2 class="ck-title">🏦 ${dayTitle(entry.day, today)}</h2>
    <p class="muted ck-hint">Lean to the good. A line or two is plenty; any box can stay empty.</p>
    <label class="field"><span class="field-label">Effort</span>
      <textarea name="effort" rows="2" data-grow placeholder="What did you try or push through?">${esc(entry.effort ?? '')}</textarea></label>
    <fieldset class="field bank-success"><legend class="field-label">Success</legend>
      ${boxes ? `<div class="bank-wins">${boxes}</div>` : ''}
      <textarea name="successOwn" rows="2" data-grow aria-label="Your own successes, one per line" placeholder="Anything else that went right?">${esc(own)}</textarea>
    </fieldset>
    <label class="field"><span class="field-label">Progress</span>
      <textarea name="progress" rows="2" data-grow placeholder="What's a bit further along than yesterday?">${esc(entry.progress ?? '')}</textarea></label>
    ${photoField(entry, { saved })}
    ${strengths ? strengthChips(strengths, entry.strengths ?? [], { label: 'What strength did today take?' }) : ''}
    <div class="actions">
      <button type="button" class="btn btn-strong" data-action="bank-save">Save</button>
      <button type="button" class="btn btn-quiet" data-action="close">Close</button>
      ${saved ? '<button type="button" class="btn btn-quiet bank-bin" data-action="bank-bin">Delete</button>' : ''}
    </div>
  </form>`;
}

function parts(e) {
  const out = [];
  if (String(e.effort ?? '').trim()) out.push(['Effort', `<p>${esc(e.effort)}</p>`]);
  if ((e.success ?? []).length) out.push(['Success', `<ul>${e.success.map((s) => `<li>${esc(s.text)}</li>`).join('')}</ul>`]);
  if (String(e.progress ?? '').trim()) out.push(['Progress', `<p>${esc(e.progress)}</p>`]);
  return out;
}

const partsHtml = (e) => parts(e).map(([label, body]) => `<div class="bank-part"><span class="field-label">${label}</span>${body}</div>`).join('');

// A day's entries (from bankFor): each opens to edit; "+ Add more" starts a new one.
export function bankDaySheet(day, entries, { today }) {
  const rows = entries.map((e) => {
    const first = lines(e.effort)[0] ?? e.success?.[0]?.text ?? lines(e.progress)[0] ?? '';
    return `
      <li><button type="button" class="row bank-entry" data-action="bank-edit" data-id="${esc(e.id)}" aria-label="Edit this entry">
        <span class="row-main"><span class="row-title">${esc(first)}</span></span>
      </button></li>`;
  }).join('');
  return `
  <div class="sheet-body bank-day">
    <h2 class="ck-title">🏦 ${dayTitle(day, today)}</h2>
    ${entries.length ? `<ul class="list">${rows}</ul>` : ''}
    <div class="actions">
      <button type="button" class="btn" data-action="bank-open" data-day="${esc(day)}">+ Add more</button>
      <button type="button" class="btn btn-quiet" data-action="close">Close</button>
    </div>
  </div>`;
}

// Read-only: entries to reread before something hard. opts.more: offer another three.
// opts.biggest: Biggest wins to show first (first page only).
export function rereadSheet(entries, { more = false, biggest = [] } = {}) {
  return `
  <div class="sheet-body bank-reread">
    <h2 class="ck-title">🏦 You've done hard things</h2>
    ${biggestBlock(biggest)}
    ${entries.map((e) => `
    <article class="card bank-read">
      <div class="card-label">${esc(dayLabel(e.day))}</div>
      ${partsHtml(e)}
    </article>`).join('')}
    <div class="actions">
      ${more ? '<button type="button" class="btn" data-action="bank-more">More</button>' : ''}
      <button type="button" class="btn btn-strong" data-action="close">Back to it</button>
    </div>
  </div>`;
}

export function rereadLink({ hasAny = false } = {}) {
  return hasAny ? '<button type="button" class="link bank-reread-link" data-action="bank-reread">🏦 Before you choose: you\'ve done hard things →</button>' : '';
}
