// Brain mood: the Today card, the mood sheet, a day's entries, the diet editor
// and the Patterns page. Pure: state in, markup out. Events are wired in main.js
// through data-action. Colour is never the only signal: every value is also
// given as text (aria-label / title, or the digit itself).

import { esc } from '../views.js';
import { FEELINGS, LEVELS, OVERALL, overallFace, hasVoice, patternGrid, dayLabel, weekdayOf, MONTHS, levelOf, isEmpty, entryTime } from '../checkin.js';

export { dayLabel };

const levelText = (v) => (v == null ? 'not answered' : `${LEVELS[v]} (${v})`);
// A comedown mean may be fractional (2.5): said as a number, not a word.
const cdText = (v) => (v == null || Number.isInteger(v) ? levelText(v) : `${v} on average`);
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const timeOf = (t) => (typeof t === 'string' && HHMM.test(t) ? t : null);
const tone = (t) => (t === 'positive' ? 'pos' : 'hard');
const optionFor = (options, id) => options.find((o) => o.id === id) ?? { id, emoji: '🍽️', name: id };

// ---------- Today card ----------

const clip = (text) => (text.length > 90 ? `${text.slice(0, 89)}…` : text);

function summary(c, dietOptions) {
  const mood = (f) => levelOf(c.moods?.[f.id]);
  const answered = FEELINGS.filter((f) => mood(f) !== null).sort((a, b) => mood(b) - mood(a));
  const top = answered.slice(0, 5).map((f) => {
    const v = mood(f);
    return `<span class="ck-pill ${tone(f.tone)} l${v}" title="${esc(`${f.label}: ${levelText(v)}`)}">${esc(f.label)} <b>${v}</b></span>`;
  }).join('');
  const more = answered.length > 5 ? `<span class="muted">+${answered.length - 5} more</span>` : '';
  const cd = levelOf(c.comedown);
  const at = timeOf(c.comedownAt);
  const comedown = cd !== null || at
    ? `<span class="ck-pill cd">Comedown ${cd !== null ? `<b>${cd}</b>` : ''}${at ? ` from ${at}` : ''}</span>` : '';
  const diet = (c.diet ?? []).map((id) => optionFor(dietOptions, id));
  const dietHtml = diet.length
    ? `<span class="ck-diet" title="${esc(diet.map((o) => o.name).join(', '))}">${diet.map((o) => esc(o.emoji)).join(' ')}<span class="sr-only">Diet: ${esc(diet.map((o) => o.name).join(', '))}</span></span>` : '';
  const note = String(c.notes ?? '').trim();
  const dietNote = String(c.dietNote ?? '').trim();
  const face = overallFace(c.overall);
  const faceHtml = (face ? `<span class="ck-pill ck-face" title="${esc(face.label)}">${face.face} ${esc(face.label)}</span>` : '')
    + (hasVoice(c) ? '<span class="ck-pill ck-voice" title="Has a voice note">🎙 Voice note</span>' : '');
  return `
    <div class="ck-summary">${faceHtml}${top}${more}${comedown}${dietHtml}</div>
    ${note ? `<p class="card-sub ck-note">📝 ${esc(clip(note))}</p>` : ''}
    ${dietNote ? `<p class="card-sub ck-note">🍽️ ${esc(clip(dietNote))}</p>` : ''}`;
}

// One button, any time. opts: { todayCount — answered entries today, hasAny — any entry at all }.
export function moodCard({ todayCount = 0, hasAny = false } = {}) {
  const label = todayCount ? `🧠 Mood? · ${todayCount} today` : '🧠 Mood?';
  return `
  <section class="card checkin-card mood-card">
    <div class="actions">
      <button type="button" class="btn btn-strong mood-btn" data-action="checkin-open" aria-label="${esc(`Log a mood${todayCount ? `, ${todayCount} logged today` : ''}`)}">${label}</button>
      ${todayCount ? '<button type="button" class="link mood-patterns" data-action="checkin-patterns">See patterns</button>'
    : hasAny ? '<button type="button" class="link mood-patterns" data-action="checkin-patterns">Patterns</button>' : ''}
    </div>
  </section>`;
}

// A day's entries, oldest first (from entriesFor): time and summary, each opens to edit.
// opts: { today, dietOptions }.
export function dayEntriesSheet(day, entries, { today, dietOptions = [] }) {
  const live = entries.filter((e) => !isEmpty(e));
  const rows = live.map((e) => {
    const t = entryTime(e);
    return `
      <li><button type="button" class="row mood-entry" data-action="mood-edit" data-id="${esc(e.id)}" aria-label="${esc(t ? `Edit the mood from ${t}` : e.timeless ? 'Edit the mood added later' : 'Edit the check-in for this day')}">
        <span class="mood-time">${t ? esc(t) : e.timeless ? 'Added later' : 'Day'}</span>
        <span class="row-main">${summary(e, dietOptions)}</span>
      </button></li>`;
  }).join('');
  return `
  <div class="sheet-body mood-day">
    <h2 class="ck-title">${day === today ? 'Today' : esc(dayLabel(day))}${day === today ? ` <span class="muted">${esc(dayLabel(day))}</span>` : ''}</h2>
    ${live.length ? `<ul class="list mood-entries">${rows}</ul>` : '<p class="empty">Nothing logged this day.</p>'}
    <div class="actions">
      ${day <= today ? `<button type="button" class="btn" data-action="mood-add-day" data-day="${esc(day)}">+ Add one</button>` : ''}
      <button type="button" class="btn btn-quiet" data-action="close">Close</button>
    </div>
  </div>`;
}

// ---------- mood sheet (also edits an old check-in) ----------

function dots(action, attrs, label, value, t) {
  return [0, 1, 2, 3, 4].map((v) => {
    const on = value === v;
    return `<button type="button" class="ck-dot ${t} l${v}${on ? ' on' : ''}${value != null && v <= value ? ' fill' : ''}" data-action="${action}" ${attrs} data-value="${v}" aria-pressed="${on}" aria-label="${esc(`${label}: ${LEVELS[v]} (${v})`)}">${v}</button>`;
  }).join('');
}

function moodRow(f, value) {
  return `
    <div class="ck-row" role="group" aria-label="${esc(f.label)}">
      <span class="ck-name">${esc(f.label)}${value == null ? '' : ` <span class="ck-val">${esc(LEVELS[value])}</span>`}</span>
      <span class="ck-dots">${dots('ck-mood', `data-feeling="${f.id}"`, f.label, value, tone(f.tone))}</span>
    </div>`;
}

// A mood's voice note with Remove, or a button to record one. transcript: what the
// Mac helper heard, once it has run (until then the note says it is waiting).
export function voiceField(c, { transcript = '' } = {}) {
  if (!hasVoice(c)) {
    return `<div class="field ck-voice-field"><button type="button" class="btn ck-voice-add" data-action="ck-voice"><span aria-hidden="true">🎙</span> Record a voice note</button></div>`;
  }
  return `<div class="field ck-voice-field"><span class="field-label">Voice note</span>
    <audio class="media" controls preload="none" data-media="${esc(c.media.file)}"></audio>
    ${String(transcript).trim()
    ? `<p class="ck-transcript">“${esc(String(transcript).trim())}”</p>`
    : '<p class="muted ck-transcript-wait">The words appear here once your Mac has transcribed it.</p>'}
    <button type="button" class="link ck-voice-remove" data-action="ck-voice-remove">Remove voice note</button></div>`;
}

// The five faces: one tap is a whole mood. Tapping the chosen face again clears it.
export function facesRow(value) {
  return `<div class="ck-faces" role="group" aria-label="Overall">${OVERALL.map((o) => {
    const on = value === o.value;
    return `<button type="button" class="ck-face-btn${on ? ' on' : ''}" data-action="ck-overall" data-value="${o.value}" aria-pressed="${on}" aria-label="${esc(o.label)}"><span aria-hidden="true">${o.face}</span><small>${esc(o.label)}</small></button>`;
  }).join('')}</div>`;
}

// The quick mood sheet: a face, the feelings logged most as one-tap chips, diet
// as icons and a note. The full 14-feeling sheet is one tap away.
// opts: { today, dietOptions, quick: feeling ids for the chips, isNew }.
export function quickMoodSheet(c, { today, dietOptions = [], quick = [], isNew = isEmpty(c), transcript = '' }) {
  const chips = quick.map((id) => FEELINGS.find((f) => f.id === id)).filter(Boolean).map((f) => {
    const v = levelOf(c.moods?.[f.id]);
    return `<button type="button" class="chip ck-quick ${tone(f.tone)}${v != null ? ' on' : ''}" data-action="ck-quick" data-feeling="${f.id}" aria-pressed="${v != null}" aria-label="${esc(`${f.label}: ${levelText(v)}`)}">${esc(f.label)}${v != null ? ` <b>${v}</b>` : ''}</button>`;
  }).join('');
  const others = FEELINGS.filter((f) => !quick.includes(f.id) && levelOf(c.moods?.[f.id]) !== null).length;
  const chosen = new Set(c.diet ?? []);
  const diet = dietOptions.map((o) => {
    const on = chosen.has(o.id);
    return `<button type="button" class="chip ck-diet-icon${on ? ' on' : ''}" data-action="ck-diet" data-id="${esc(o.id)}" aria-pressed="${on}" aria-label="${esc(o.name)}" title="${esc(o.name)}">${esc(o.emoji)}</button>`;
  }).join('');
  // Each tap saves at once, so a face alone is a whole entry; the banner says so.
  const face = overallFace(c.overall);
  const saved = face
    ? `<div class="ck-saved" role="status">✓ Saved · ${esc(face.face)} ${esc(face.label)}<button type="button" class="ck-undo" data-action="ck-overall" data-value="${c.overall}">Undo</button></div>` : '';
  const extras = quick.some((id) => levelOf(c.moods?.[id]) != null) || others > 0 || chosen.size > 0 || String(c.notes ?? '').trim() || hasVoice(c);
  return `
  <form class="sheet-body checkin-sheet quick-mood" data-form="checkin" data-id="${esc(c.id)}" data-day="${esc(c.day)}" novalidate>
    ${saved}
    <h2 class="ck-title">${isNew && c.day === today ? 'How are you?' : sheetTitle(c, today, isNew)}</h2>
    ${face ? '' : '<p class="muted ck-hint">One tap saves it.</p>'}
    ${facesRow(c.overall ?? null)}
    <details class="ck-more"${extras ? ' open' : ''}>
      <summary>Add more (optional) <span class="muted">feelings, diet, why, voice</span></summary>
      <div class="field"><span class="field-label">Anything stronger? <span class="muted">Tap again for stronger</span></span>
        <div class="chips">${chips}${others ? `<span class="muted ck-others">+${others} more set</span>` : ''}</div></div>
      ${dietOptions.length ? `<div class="field"><span class="field-label">Diet</span><div class="chips" role="group" aria-label="Diet">${diet}</div></div>` : ''}
      <label class="field"><span class="field-label">Why? (optional)</span>
        <input name="notes" value="${esc(c.notes ?? '')}" autocomplete="off" placeholder="What’s going on"></label>
      ${voiceField(c, { transcript })}
    </details>
    <div class="actions">
      <button type="button" class="btn btn-strong" data-action="checkin-done">Done</button>
      <button type="button" class="btn" data-action="checkin-full">All feelings ›</button>
    </div>
  </form>`;
}

function sheetTitle(c, today, isNew) {
  if (c.kind !== 'mood') return c.day === today ? 'How’s your brain today?' : `How was your brain on ${esc(dayLabel(c.day))}?`;
  if (isNew) return c.day === today ? 'How’s your brain right now?' : `How was your brain on ${esc(dayLabel(c.day))}?`;
  const t = entryTime(c);
  if (!t) return `Your brain on ${esc(dayLabel(c.day))}, added later`;
  return `Your brain at ${esc(t)}${c.day === today ? ' today' : `, ${esc(dayLabel(c.day))}`}`;
}

// opts: { today, dietOptions, isNew } — today is 'YYYY-MM-DD'; isNew (default: nothing
// answered yet) when the sheet was opened for a fresh entry.
// quick: the feelings logged most; they and any already set show, the rest fold away.
export function checkinSheet(c, { today, dietOptions = [], isNew = isEmpty(c), transcript = '', quick = null }) {
  const title = sheetTitle(c, today, isNew);
  const shownNow = (f) => !quick || quick.includes(f.id) || levelOf(c.moods?.[f.id]) != null;
  const group = (t, label, moreLabel) => {
    const all = FEELINGS.filter((f) => f.tone === t);
    const rest = all.filter((f) => !shownNow(f));
    return `
    <fieldset class="ck-group"><legend>${label}</legend>
      ${all.filter(shownNow).map((f) => moodRow(f, levelOf(c.moods?.[f.id]))).join('')}
      ${rest.length ? `<details class="ck-rest"><summary>${moreLabel} · ${rest.length}</summary>${rest.map((f) => moodRow(f, null)).join('')}</details>` : ''}
    </fieldset>`;
  };
  const chosen = new Set(c.diet ?? []);
  const extra = [...chosen].filter((id) => !dietOptions.some((o) => o.id === id)).map((id) => optionFor(dietOptions, id));
  const chips = [...dietOptions, ...extra].map((o) => {
    const on = chosen.has(o.id);
    return `<button type="button" class="chip${on ? ' on' : ''}" data-action="ck-diet" data-id="${esc(o.id)}" aria-pressed="${on}">${esc(o.emoji)} ${esc(o.name)}</button>`;
  }).join('');
  return `
  <form class="sheet-body checkin-sheet" data-form="checkin" data-id="${esc(c.id)}" data-day="${esc(c.day)}" novalidate>
    <h2 class="ck-title">${title}</h2>
    ${facesRow(c.overall ?? null)}
    <p class="muted ck-hint">Tap how strong each one is, 0 (none) to 4 (very). Tap the same number again to clear it.</p>
    ${group('positive', 'Good feelings', 'More good feelings')}
    ${group('hard', 'Hard feelings', 'More hard feelings')}
    <fieldset class="ck-group"><legend>Comedown</legend>
      <div class="ck-row" role="group" aria-label="Comedown">
        <span class="ck-name">Comedown${levelOf(c.comedown) === null ? '' : ` <span class="ck-val">${esc(LEVELS[c.comedown])}</span>`}</span>
        <span class="ck-dots">${dots('ck-comedown', '', 'Comedown', levelOf(c.comedown), 'cd')}</span>
      </div>
      <label class="field ck-time"><span class="field-label">Started at (optional)</span>
        <input type="time" name="comedownAt" value="${timeOf(c.comedownAt) ?? ''}"></label>
    </fieldset>
    <label class="field"><span class="field-label">Notes</span>
      <textarea name="notes" rows="3" placeholder="Anything worth remembering: side-effects, what happened…">${esc(c.notes ?? '')}</textarea></label>
    ${voiceField(c, { transcript })}
    <div class="field"><span class="field-label">Diet</span>
      <div class="chips" role="group" aria-label="Diet">${chips}</div>
      <button type="button" class="link ck-edit-diet" data-action="diet-edit">Edit diet</button>
    </div>
    <label class="field"><span class="field-label">Diet note (optional)</span>
      <input name="dietNote" value="${esc(c.dietNote ?? '')}" autocomplete="off" placeholder="e.g. skipped lunch"></label>
    <div class="actions">
      <button type="button" class="btn btn-strong" data-action="checkin-done">Done</button>
      <button type="button" class="btn" data-action="checkin-patterns">See patterns</button>
    </div>
  </form>`;
}

// ---------- diet editor (like the contexts editor) ----------

// rows: [{ id|null, emoji, name }] — a new row has no id until it is saved.
export function dietSheet(rows) {
  return `
  <form class="sheet-body contexts-sheet diet-sheet" data-form="diet" novalidate>
    <h2>Diet</h2>
    <ul class="ctx-rows">${rows.map((c, i) => `
      <li class="ctx-row">
        <input name="emoji" class="ctx-emoji" value="${esc(c.emoji)}" autocomplete="off" aria-label="Emoji" maxlength="16">
        <input name="name" value="${esc(c.name)}" autocomplete="off" aria-label="Name" placeholder="Name">
        <button type="button" class="ctx-remove" data-action="diet-remove" data-index="${i}" aria-label="Remove ${esc(c.name || 'this one')}">✕</button>
      </li>`).join('')}
    </ul>
    <button type="button" class="btn" data-action="diet-add">+ Add one</button>
    <div class="actions">
      <button type="submit" class="btn btn-strong">Save</button>
      <button type="button" class="btn btn-quiet" data-action="close">Cancel</button>
    </div>
  </form>`;
}

// ---------- Patterns page ----------

const CELL = 26; // px per day column; keep in step with --pat-cell in styles.css
const LINE_H = 40;

function comedownLine(values, days) {
  const y = (v) => LINE_H - 6 - (v / 4) * (LINE_H - 12);
  const x = (i) => i * CELL + (CELL - 2) / 2; // columns are 24px with 2px between
  const runs = [];
  let run = [];
  values.forEach((v, i) => {
    if (v == null) { if (run.length) runs.push(run); run = []; } else run.push([x(i), y(v)]);
  });
  if (run.length) runs.push(run);
  const lines = runs.filter((r) => r.length > 1)
    .map((r) => `<polyline points="${r.map(([a, b]) => `${a},${b.toFixed(1)}`).join(' ')}"/>`).join('');
  const points = values.map((v, i) => (v == null ? '' : `<circle cx="${x(i)}" cy="${y(v).toFixed(1)}" r="3.5"><title>${esc(`Comedown, ${dayLabel(days[i])}: ${cdText(v)}`)}</title></circle>`)).join('');
  const w = values.length * CELL - 2;
  return `<svg class="pat-line" width="${w}" height="${LINE_H}" viewBox="0 0 ${w} ${LINE_H}" role="img" aria-label="Comedown over these weeks">${lines}${points}</svg>`;
}

function dayHead(day, i, n) {
  const [, m, d] = day.split('-').map(Number);
  const month = i === 0 || d === 1 ? `<span class="pat-month">${MONTHS[m - 1]}</span>` : '';
  const wd = weekdayOf(day);
  const said = n ? `${n} ${n === 1 ? 'entry' : 'entries'}` : 'nothing logged';
  const badge = n > 1 ? `<span class="pat-count" aria-hidden="true">${n}</span>` : '';
  return `<th scope="col" class="pat-day${wd === 1 ? ' wk' : ''}"><button type="button" data-action="checkin-day" data-day="${day}" aria-label="${esc(`Open ${dayLabel(day)}: ${said}`)}">${month}<span class="pat-wd" aria-hidden="true">${'SMTWTFS'[wd]}</span><span class="pat-dn" aria-hidden="true">${d}</span>${badge}</button></th>`;
}

function cell(day, label, inner, cls) {
  return `<td class="${cls}" data-cell-day="${day}" title="${esc(label)}" aria-label="${esc(label)}">${inner}</td>`;
}

// opts: { weeks: 4 | 8 | 12, dietOptions }.
export function patternsScreen(items, today, { weeks = 8, dietOptions = [] } = {}) {
  const g = patternGrid(items, today, weeks);
  const seg = (n) => `<button type="button" class="seg-btn${weeks === n ? ' on' : ''}" data-action="patterns-weeks" data-weeks="${n}" aria-pressed="${weeks === n}">${n} weeks</button>`;
  const top = `
  <div class="pat-top">
    <button type="button" class="search-back" data-action="patterns-close" aria-label="Back to Today">←</button>
    <h1 class="pat-h1">Patterns</h1>
  </div>
  <div class="seg seg3" role="group" aria-label="Show">${seg(4)}${seg(8)}${seg(12)}</div>`;
  if (!g.count) {
    return `<section class="patterns">${top}<p class="empty">No moods in the last ${weeks} weeks yet. Log a mood from Me or the + button and they’ll show up here, a column a day.</p></section>`;
  }
  const n = g.days.length;
  const gap = `<tr class="pat-gap" aria-hidden="true"><td colspan="${n + 1}"></td></tr>`;
  const feelingRow = (row, i) => {
    const t = tone(row.feeling.tone);
    const first = i === 0 || FEELINGS[i - 1].tone !== row.feeling.tone;
    return `${first ? gap : ''}<tr class="pat-${t}"><th scope="row">${esc(row.feeling.label)}</th>${row.cells.map((v, k) => cell(
      g.days[k], `${row.feeling.label}, ${dayLabel(g.days[k])}: ${g.checked[k] ? levelText(v) : 'no mood logged'}${v != null && g.counts[k] > 1 ? `, the day’s average (${g.counts[k]} moods)` : ''}`,
      v == null ? '' : `<span>${v}</span>`, `${v == null ? 'blank' : `lv ${t} l${v}`}`,
    )).join('')}</tr>`;
  };
  const used = new Set(g.diet.flat());
  const options = [...dietOptions, ...[...used].filter((id) => !dietOptions.some((o) => o.id === id)).map((id) => optionFor(dietOptions, id))];
  const dietRows = options.map((o, i) => `${i === 0 ? gap : ''}<tr class="pat-diet"><th scope="row"><span aria-hidden="true">${esc(o.emoji)}</span> ${esc(o.name)}</th>${g.diet.map((list, k) => {
    const had = list.includes(o.id);
    const note = had && g.dietNote[k] ? ` (${g.dietNote[k]})` : '';
    return cell(g.days[k], `${o.name}, ${dayLabel(g.days[k])}: ${had ? 'yes' : g.checked[k] ? 'no' : 'no mood logged'}${note}`, had ? esc(o.emoji) : '', `dt${had ? ' on' : ''}`);
  }).join('')}</tr>`).join('');
  // 📝 for notes, 🍽️ for a day with only a diet note.
  const notesRow = `<tr class="pat-notes"><th scope="row">Notes</th>${g.notes.map((has, k) => {
    const dn = g.dietNote[k];
    const said = [has && 'Has notes', dn && `Has a diet note: ${dn}`].filter(Boolean).join('; ');
    const label = said || (g.checked[k] ? 'no notes' : 'no mood logged');
    const mark = has ? '📝' : dn ? '🍽️' : '';
    return cell(g.days[k], `${dayLabel(g.days[k])}: ${label}`, mark ? `<span aria-hidden="true">${mark}</span>` : '', 'nt');
  }).join('')}</tr>`;
  // The line's values as digits (⏱ for a start time with no level), each with its text.
  const comedownRow = `<tr class="pat-cdv"><th scope="row"><span class="sr-only">Comedown by day</span></th>${g.comedown.map((v, k) => {
    const at = g.comedownAt[k];
    const label = g.checked[k] ? `${cdText(v)}${at ? `, from ${at}` : ''}` : 'no mood logged';
    const inner = v !== null ? `<span>${v}</span>` : at ? '<span aria-hidden="true">⏱</span>' : '';
    return cell(g.days[k], `Comedown, ${dayLabel(g.days[k])}: ${label}`, inner, 'cdv');
  }).join('')}</tr>`;
  const overallRow = `<tr class="pat-overall"><th scope="row">Overall</th>${g.overall.map((v, k) => {
    const f = overallFace(v);
    return cell(g.days[k], `Overall, ${dayLabel(g.days[k])}: ${f ? f.label : g.checked[k] ? 'not given' : 'no mood logged'}`, f ? `<span aria-hidden="true">${f.face}</span>` : '', 'ov');
  }).join('')}</tr>`;
  const legend = `
  <div class="pat-legend" aria-hidden="true">
    <span class="lg"><i class="sw lv pos l1"></i><i class="sw lv pos l2"></i><i class="sw lv pos l3"></i><i class="sw lv pos l4"></i> Good</span>
    <span class="lg"><i class="sw lv hard l1"></i><i class="sw lv hard l2"></i><i class="sw lv hard l3"></i><i class="sw lv hard l4"></i> Hard</span>
    <span class="lg"><i class="sw lv pos l0"></i> 0 none</span>
    <span class="lg"><i class="sw blank"></i> blank: not answered</span>
  </div>`;
  return `
  <section class="patterns">
    ${top}
    ${legend}
    <p class="muted pat-hint">${g.entries} mood${g.entries === 1 ? '' : 's'} on ${g.count} day${g.count === 1 ? '' : 's'} · tap a day to see its entries${g.count < 7 ? ' · patterns show up after a few weeks' : ''}</p>
    <div class="pat-scroll" tabindex="0" role="region" aria-label="Check-ins, newest on the right">
      <table class="pat" style="--pat-days:${n}">
        <thead><tr><th scope="col" class="pat-corner"><span class="sr-only">Day</span></th>${g.days.map((d, i) => dayHead(d, i, g.counts[i])).join('')}</tr></thead>
        <tbody>
          <tr class="pat-cd"><th scope="row">Comedown</th><td colspan="${n}" class="pat-line-cell">${comedownLine(g.comedown, g.days)}</td></tr>
          ${overallRow}
          ${comedownRow}
          ${notesRow}
          ${g.rows.map(feelingRow).join('')}
          ${dietRows}
        </tbody>
      </table>
    </div>
  </section>`;
}
