// Brain check-in: the Today card, the check-in sheet, the diet editor and the
// Patterns page. Pure: state in, markup out. Events are wired in main.js
// through data-action. Colour is never the only signal: every value is also
// given as text (aria-label / title, or the digit itself).

import { esc } from '../views.js';
import { FEELINGS, LEVELS, patternGrid, dayLabel, weekdayOf, MONTHS, levelOf } from '../checkin.js';

export { dayLabel };

const levelText = (v) => (v == null ? 'not answered' : `${LEVELS[v]} (${v})`);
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
  return `
    <div class="ck-summary">${top}${more}${comedown}${dietHtml}</div>
    ${note ? `<p class="card-sub ck-note">📝 ${esc(clip(note))}</p>` : ''}
    ${dietNote ? `<p class="card-sub ck-note">🍽️ ${esc(clip(dietNote))}</p>` : ''}`;
}

// state: 'todo' | 'skipped' | 'done' (cardState). opts: { checkin, dietOptions, hasAny } — hasAny: any check-in exists.
export function checkinCard(state, { checkin = null, dietOptions = [], hasAny = false } = {}) {
  if (state === 'skipped') {
    return `<p class="ck-skipped muted">Skipped today · <button type="button" class="link" data-action="checkin-unskip">Check in anyway</button></p>`;
  }
  const patterns = '<button type="button" class="btn" data-action="checkin-patterns">See patterns</button>';
  if (state === 'done') {
    return `
  <section class="card checkin-card done">
    <div class="card-label">Brain check-in</div>
    ${summary(checkin, dietOptions)}
    <div class="actions">
      ${patterns}
      <button type="button" class="btn btn-quiet" data-action="checkin-open">Edit</button>
    </div>
  </section>`;
  }
  return `
  <section class="card checkin-card">
    <div class="card-title">How’s your brain today?</div>
    <div class="actions">
      <button type="button" class="btn btn-strong" data-action="checkin-open">Check in</button>
      <button type="button" class="btn btn-quiet" data-action="checkin-skip">Skip</button>
      ${hasAny ? '<button type="button" class="link" data-action="checkin-patterns">Patterns</button>' : ''}
    </div>
  </section>`;
}

// ---------- check-in sheet ----------

function dots(action, attrs, label, value, t) {
  return [0, 1, 2, 3, 4].map((v) => {
    const on = value === v;
    return `<button type="button" class="ck-dot ${t} l${v}${on ? ' on' : ''}${value != null && v <= value ? ' fill' : ''}" data-action="${action}" ${attrs} data-value="${v}" aria-pressed="${on}" aria-label="${esc(`${label}: ${LEVELS[v]} (${v})`)}">${v}</button>`;
  }).join('');
}

function moodRow(f, value) {
  return `
    <div class="ck-row" role="group" aria-label="${esc(f.label)}">
      <span class="ck-name">${esc(f.label)}</span>
      <span class="ck-dots">${dots('ck-mood', `data-feeling="${f.id}"`, f.label, value, tone(f.tone))}</span>
      <span class="ck-val">${value == null ? '–' : esc(LEVELS[value])}</span>
    </div>`;
}

// opts: { today, dietOptions } — today is 'YYYY-MM-DD'.
export function checkinSheet(c, { today, dietOptions = [] }) {
  const title = c.day === today ? 'How’s your brain today?' : `How was your brain on ${esc(dayLabel(c.day))}?`;
  const group = (t, label) => `
    <fieldset class="ck-group"><legend>${label}</legend>
      ${FEELINGS.filter((f) => f.tone === t).map((f) => moodRow(f, levelOf(c.moods?.[f.id]))).join('')}
    </fieldset>`;
  const chosen = new Set(c.diet ?? []);
  const extra = [...chosen].filter((id) => !dietOptions.some((o) => o.id === id)).map((id) => optionFor(dietOptions, id));
  const chips = [...dietOptions, ...extra].map((o) => {
    const on = chosen.has(o.id);
    return `<button type="button" class="chip${on ? ' on' : ''}" data-action="ck-diet" data-id="${esc(o.id)}" aria-pressed="${on}">${esc(o.emoji)} ${esc(o.name)}</button>`;
  }).join('');
  return `
  <form class="sheet-body checkin-sheet" data-form="checkin" data-day="${esc(c.day)}" novalidate>
    <h2 class="ck-title">${title}</h2>
    <p class="muted ck-hint">Tap how strong each one is (0 none – 4 very). Tap again to leave it blank.</p>
    ${group('positive', 'Good feelings')}
    ${group('hard', 'Hard feelings')}
    <fieldset class="ck-group"><legend>Comedown</legend>
      <div class="ck-row" role="group" aria-label="Comedown">
        <span class="ck-name">Comedown</span>
        <span class="ck-dots">${dots('ck-comedown', '', 'Comedown', levelOf(c.comedown), 'cd')}</span>
        <span class="ck-val">${levelOf(c.comedown) === null ? '–' : esc(LEVELS[c.comedown])}</span>
      </div>
      <label class="field ck-time"><span class="field-label">Started at (optional)</span>
        <input type="time" name="comedownAt" value="${timeOf(c.comedownAt) ?? ''}"></label>
    </fieldset>
    <label class="field"><span class="field-label">Notes</span>
      <textarea name="notes" rows="3" placeholder="Anything worth remembering: side-effects, what happened…">${esc(c.notes ?? '')}</textarea></label>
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
  const points = values.map((v, i) => (v == null ? '' : `<circle cx="${x(i)}" cy="${y(v).toFixed(1)}" r="3.5"><title>${esc(`Comedown, ${dayLabel(days[i])}: ${levelText(v)}`)}</title></circle>`)).join('');
  const w = values.length * CELL - 2;
  return `<svg class="pat-line" width="${w}" height="${LINE_H}" viewBox="0 0 ${w} ${LINE_H}" role="img" aria-label="Comedown over these weeks">${lines}${points}</svg>`;
}

function dayHead(day, i) {
  const [, m, d] = day.split('-').map(Number);
  const month = i === 0 || d === 1 ? `<span class="pat-month">${MONTHS[m - 1]}</span>` : '';
  const wd = weekdayOf(day);
  return `<th scope="col" class="pat-day${wd === 1 ? ' wk' : ''}"><button type="button" data-action="checkin-day" data-day="${day}" aria-label="${esc(`Open the check-in for ${dayLabel(day)}`)}">${month}<span class="pat-wd" aria-hidden="true">${'SMTWTFS'[wd]}</span><span class="pat-dn" aria-hidden="true">${d}</span></button></th>`;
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
    return `<section class="patterns">${top}<p class="empty">No check-ins in the last ${weeks} weeks yet. Check in from Today and they’ll show up here, a column a day.</p></section>`;
  }
  const n = g.days.length;
  const gap = `<tr class="pat-gap" aria-hidden="true"><td colspan="${n + 1}"></td></tr>`;
  const feelingRow = (row, i) => {
    const t = tone(row.feeling.tone);
    const first = i === 0 || FEELINGS[i - 1].tone !== row.feeling.tone;
    return `${first ? gap : ''}<tr class="pat-${t}"><th scope="row">${esc(row.feeling.label)}</th>${row.cells.map((v, k) => cell(
      g.days[k], `${row.feeling.label}, ${dayLabel(g.days[k])}: ${g.checked[k] ? levelText(v) : 'no check-in'}`,
      v == null ? '' : `<span>${v}</span>`, `${v == null ? 'blank' : `lv ${t} l${v}`}`,
    )).join('')}</tr>`;
  };
  const used = new Set(g.diet.flat());
  const options = [...dietOptions, ...[...used].filter((id) => !dietOptions.some((o) => o.id === id)).map((id) => optionFor(dietOptions, id))];
  const dietRows = options.map((o, i) => `${i === 0 ? gap : ''}<tr class="pat-diet"><th scope="row"><span aria-hidden="true">${esc(o.emoji)}</span> ${esc(o.name)}</th>${g.diet.map((list, k) => {
    const had = list.includes(o.id);
    const note = had && g.dietNote[k] ? ` (${g.dietNote[k]})` : '';
    return cell(g.days[k], `${o.name}, ${dayLabel(g.days[k])}: ${had ? 'yes' : g.checked[k] ? 'no' : 'no check-in'}${note}`, had ? esc(o.emoji) : '', `dt${had ? ' on' : ''}`);
  }).join('')}</tr>`).join('');
  // 📝 for notes, 🍽️ for a day with only a diet note.
  const notesRow = `<tr class="pat-notes"><th scope="row">Notes</th>${g.notes.map((has, k) => {
    const dn = g.dietNote[k];
    const said = [has && 'Has notes', dn && `Has a diet note: ${dn}`].filter(Boolean).join('; ');
    const label = said || (g.checked[k] ? 'no notes' : 'no check-in');
    const mark = has ? '📝' : dn ? '🍽️' : '';
    return cell(g.days[k], `${dayLabel(g.days[k])}: ${label}`, mark ? `<span aria-hidden="true">${mark}</span>` : '', 'nt');
  }).join('')}</tr>`;
  // The line's values as digits (⏱ for a start time with no level), each with its text.
  const comedownRow = `<tr class="pat-cdv"><th scope="row"><span class="sr-only">Comedown by day</span></th>${g.comedown.map((v, k) => {
    const at = g.comedownAt[k];
    const label = g.checked[k] ? `${levelText(v)}${at ? `, from ${at}` : ''}` : 'no check-in';
    const inner = v !== null ? `<span>${v}</span>` : at ? '<span aria-hidden="true">⏱</span>' : '';
    return cell(g.days[k], `Comedown, ${dayLabel(g.days[k])}: ${label}`, inner, 'cdv');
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
    <p class="muted pat-hint">${g.count} check-in${g.count === 1 ? '' : 's'} · tap a day to open it${g.count < 7 ? ' · patterns show up after a few weeks' : ''}</p>
    <div class="pat-scroll" tabindex="0" role="region" aria-label="Check-ins, newest on the right">
      <table class="pat" style="--pat-days:${n}">
        <thead><tr><th scope="col" class="pat-corner"><span class="sr-only">Day</span></th>${g.days.map(dayHead).join('')}</tr></thead>
        <tbody>
          <tr class="pat-cd"><th scope="row">Comedown</th><td colspan="${n}" class="pat-line-cell">${comedownLine(g.comedown, g.days)}</td></tr>
          ${comedownRow}
          ${notesRow}
          ${g.rows.map(feelingRow).join('')}
          ${dietRows}
        </tbody>
      </table>
    </div>
  </section>`;
}
