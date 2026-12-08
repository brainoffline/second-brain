// Task screens: Today, Tasks, their one-at-a-time question cards, the pick
// sheet, the task sheet and the contexts editor.
// Pure: state in, markup out. Events are wired in main.js through data-action.

import { esc, ICONS, mediaHtml, itemTitle, whenLabel, reminderPicker, ideaText, LOADING_NOTE } from '../views.js';
import { todayTasks, tasksByTimeframe, expiredTasks, openTasks, taskSourceIdea, TIMEFRAMES, TIMEFRAME_LABEL } from '../tasks.js';
import { followUpsDue, waitingLabel, isWaiting } from '../waiting.js';
import { letGoNudges, quadrantOf, gridItems, QUADRANTS } from '../grid.js';
import { contextById } from '../contexts.js';
import { ideaKindLabel } from '../ideas.js';
import { winsOn } from '../wins.js';
import { hasBank } from '../bank.js';
import { rereadLink } from './bank.js';
import { isSystem } from '../stop.js';
import { checkCard } from './stop.js';
import { hasBiggest } from '../menu.js';
import { promoteButton } from './menu.js';
import { dayKey, dayLabel } from '../checkin.js';
import { ideaMedia, contextChips, gridHtml, projectChips, waitChip, whenChips, urgencyChip, lowDayChip } from './task-fields.js';

const byTimeframeSetAt = (a, b) => (a.timeframeSetAt < b.timeframeSetAt ? -1 : a.timeframeSetAt > b.timeframeSetAt ? 1 : 0);

function choices(action, id, list) {
  return `<div class="actions">${list.map(([choice, label, cls = '']) =>
    `<button class="btn${cls}" data-action="${action}" data-choice="${choice}" data-id="${esc(id)}">${label}</button>`).join('')}</div>`;
}

export function stillWantCard(task, now, { hasBank = false, system = null } = {}) {
  if (task.checkSystemId && isSystem(system)) return checkCard(task, system, now);
  const missed = task.remindAt && new Date(task.remindAt) < now;
  const why = missed
    ? `The reminder was ${esc(whenLabel(task.remindAt, now))}.`
    : `${esc(TIMEFRAME_LABEL[task.timeframe])} has run out.`;
  return `
  <section class="card still-want" data-id="${esc(task.id)}">
    <div class="card-label">Still want this?</div>
    <div class="card-title">${itemTitle(task)}</div>
    <p class="card-sub">${why} When will you do it?</p>
    ${choices('still-want', task.id, [
      ...TIMEFRAMES.map((tf) => [tf, esc(TIMEFRAME_LABEL[tf])]),
      ['done', 'Done', ' btn-strong'],
    ])}
    ${rereadLink({ hasAny: hasBank })}
    ${task.checkSystemId ? '' : `<button type="button" class="link stop-from-task" data-action="stop-open" data-task="${esc(task.id)}">Feeling bad about this one? Stop the story →</button>`}
  </section>`;
}

export function followUpCard(item, items, now) {
  return `
  <section class="card follow-up" data-id="${esc(item.id)}">
    <div class="card-label">Still waiting on ${esc(item.waitingOn.what)}?</div>
    <div class="card-title">${itemTitle(item)}</div>
    <p class="card-sub">Waiting: ${esc(waitingLabel(item, items, now))}</p>
    ${choices('follow-up', item.id, [['chase', 'Chase', ' btn-strong'], ['keep', 'Keep waiting'], ['arrived', 'It arrived']])}
  </section>`;
}

export function letGoCard(item) {
  return `
  <section class="card let-go" data-id="${esc(item.id)}">
    <div class="card-label">Let this go?</div>
    <div class="card-title">${itemTitle(item)}</div>
    <p class="card-sub">It has sat in 🍂 Let it go for two weeks.</p>
    ${choices('let-go', item.id, [['drop', 'Let it go', ' btn-strong'], ['keep', 'Keep it']])}
  </section>`;
}

// One card at a time: still-want (oldest first), then follow-up, then let-go
// (letGo: false on Tasks — that nudge belongs to Today and the Grid).
function nextCard(items, now, { letGo = true } = {}) {
  const stale = [...expiredTasks(items, now)].sort(byTimeframeSetAt)[0];
  if (stale) return stillWantCard(stale, now, { hasBank: hasBank(items) || hasBiggest(items), system: items.find((i) => i.id === stale.checkSystemId) });
  const waiting = followUpsDue(items, now)[0];
  if (waiting) return followUpCard(waiting, items, now);
  const nudge = letGo && letGoNudges(items, now)[0];
  return nudge ? letGoCard(nudge) : '';
}

function contextEmojis(task, contexts) {
  const found = (task.contexts ?? []).map((id) => contextById(contexts, id)).filter(Boolean);
  if (!found.length) return '';
  return `<span class="row-ctx" title="${esc(found.map((c) => c.name).join(', '))}">${found.map((c) => esc(c.emoji)).join('')}<span class="sr-only">${esc(found.map((c) => c.name).join(', '))}</span></span>`;
}

// Tapping the row opens the task sheet; the circle completes it.
// A task can carry its own photo, voice note or drawing (moved over from the old tasks).
const MEDIA_MARK = { photo: ['photo', 'a photo'], audio: ['audio', 'a voice note'], drawing: ['draw', 'a drawing'] };
function mediaMark(task) {
  const mark = MEDIA_MARK[task.media?.type];
  return mark ? `<span class="when" role="img" aria-label="Has ${mark[1]}">${ICONS[mark[0]]}</span>` : '';
}

export function taskRow(task, items, now, contexts) {
  const meta = [
    contextEmojis(task, contexts),
    mediaMark(task),
    task.remindAt ? `<span class="when">${ICONS.bell}${esc(whenLabel(task.remindAt, now))}</span>` : '',
    task.waitingOn ? `<span class="when">${esc(waitingLabel(task, items, now))}</span>` : '',
    task.lowDay ? '<span class="when" role="img" aria-label="Good on a low day">🌱</span>' : '',
  ].join('');
  return `
  <li class="row task" data-id="${esc(task.id)}">
    <button class="circle" data-action="task-done" data-id="${esc(task.id)}" aria-label="Mark done"></button>
    <button class="row-main" data-action="task-open" data-id="${esc(task.id)}">
      <span class="row-title">${itemTitle(task)}</span>
      ${task.firstStep ? `<span class="row-sub">First: ${esc(task.firstStep)}</span>` : ''}
      <span class="row-meta">${meta}</span>
    </button>
  </li>`;
}

export const TODAY_SHOWN = 3;

// Today: the question card (if any), then today's tasks, three at a time unless
// showAll. `strip` (the "Me today" strip) goes between the two.
// opts: { context, contexts, loading, showAll, strip }.
export function today(items, now, { context = null, contexts = [], loading = false, showAll = false, strip = '' } = {}) {
  const list = todayTasks(items, now, { context });
  const shown = showAll ? list : list.slice(0, TODAY_SHOWN);
  const hidden = list.length - shown.length;
  const more = hidden > 0
    ? `<button type="button" class="link today-more" data-action="today-more">${hidden} more for today</button>`
    : showAll && list.length > TODAY_SHOWN ? '<button type="button" class="link today-more" data-action="today-more">Show fewer</button>' : '';
  const empty = loading ? LOADING_NOTE
    : `<div class="empty today-empty"><b>Nothing planned for today.</b> That’s allowed.
        <button type="button" class="link" data-action="nav" data-view="tasks">Look at your tasks</button></div>`;
  return `
  ${nextCard(items, now)}
  ${strip}
  <section><h2>Today</h2>${list.length ? `<ul class="list">${shown.map((t) => taskRow(t, items, now, contexts)).join('')}</ul>${more}` : empty}</section>`;
}

// ---------- wins ----------

const timeOf = (iso) => new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

// Done tasks and done ideas for `day`, newest first; ‹ › step days, › stops at today.
// extracted: Map id -> extracted record, for ideas with no words of their own.
export function winsSection(items, day, todayKey, extracted = null, { hasBank = false } = {}) {
  const wins = winsOn(items, day);
  const isToday = day === todayKey;
  const heading = isToday ? `🏆 Wins today${wins.length ? ` · ${wins.length}` : ''}` : `🏆 Wins · ${dayLabel(day)}`;
  const title = (w) => (w.kind === 'idea' ? esc(ideaText(w.item, extracted?.get(w.item.id))) || itemTitle(w.item) : itemTitle(w.item));
  const rows = wins.map((w) => `
    <li class="row win" data-id="${esc(w.item.id)}">
      <span class="win-mark" aria-hidden="true">✓</span>
      <button class="row-main" data-action="win-open" data-id="${esc(w.item.id)}">
        <span class="row-title">${title(w)}</span>
        <span class="row-meta"><time class="when" datetime="${esc(w.at)}">${esc(timeOf(w.at))}</time>${w.kind === 'idea' ? '<span class="when">Idea</span>' : ''}</span>
      </button>
    </li>`).join('');
  return `
  <section class="wins" aria-label="Wins">
    <div class="wins-head">
      <button class="wins-step" data-action="wins-day" data-step="-1" aria-label="Earlier day">‹</button>
      <h2>${heading}</h2>
      <button class="wins-step" data-action="wins-day" data-step="1" aria-label="Later day"${isToday ? ' disabled' : ''}>›</button>
    </div>
    <div class="wins-bank">
      <button type="button" class="link" data-action="bank-open" data-day="${esc(day)}">+ Bank</button>
      <button type="button" class="link" data-action="menu-open">Menu</button>
      ${hasBank ? '<button type="button" class="link" data-action="bank-reread">🏦 Bank</button>' : ''}
    </div>
    ${wins.length
      ? `<ul class="list">${rows}</ul>`
      : `<p class="empty">${isToday ? 'Your first win is waiting' : 'No wins that day'}</p>`}
  </section>`;
}

// A done task, opened from Wins: what it was, when, and the way back.
// opts.existing: the win already made from this task, if any.
export function doneTaskSheet(task, { existing } = {}) {
  return `
  <div class="sheet-body done-sheet" data-id="${esc(task.id)}">
    <div class="card-label">Done${task.doneAt ? ` · ${esc(dayLabel(dayKey(new Date(task.doneAt))))} ${esc(timeOf(task.doneAt))}` : ''}</div>
    <div class="pick-title">${itemTitle(task)}</div>
    ${task.firstStep ? `<div class="pick-step">First: ${esc(task.firstStep)}</div>` : ''}
    ${mediaHtml(task)}
    <div class="actions">${promoteButton(existing, { kind: 'task', id: task.id })}</div>
    <div class="actions">
      <button type="button" class="btn" data-action="task-reopen" data-id="${esc(task.id)}">Not done after all</button>
      <button type="button" class="btn btn-quiet" data-action="close">Close</button>
    </div>
  </div>`;
}

// lowDay: today's "Low day?" answer; the chip flips it and picks again.
export function pickSheet(task, { hasBank = false, lowDay = false } = {}) {
  return `
  <div class="sheet-body pick-body">
    <div class="card-label">Only this one</div>
    <div class="pick-title">${itemTitle(task)}</div>
    ${task.firstStep ? `<div class="pick-step">Start with: ${esc(task.firstStep)}</div>` : ''}
    ${mediaHtml(task)}
    ${rereadLink({ hasAny: hasBank })}
    <div class="chips"><button type="button" class="chip${lowDay ? ' on' : ''}" data-action="pick-lowday" data-id="${esc(task.id)}" aria-pressed="${lowDay}">🌱 Low day</button></div>
    <div class="actions">
      <button class="btn btn-strong" data-action="task-done" data-id="${esc(task.id)}" data-close>Done</button>
      <button class="btn" data-action="pick" data-not="${esc(task.id)}">Another one</button>
      <button class="btn btn-quiet" data-action="close">Not now</button>
    </div>
  </div>`;
}

// Asked on the first "Pick one for me" of the day.
export const lowDayAsk = () => `
  <div class="sheet-body lowday-ask">
    <h2 class="ck-title">Low day?</h2>
    <div class="actions">
      <button type="button" class="btn btn-strong" data-action="lowday-answer" data-low="yes">Yes, go easy</button>
      <button type="button" class="btn" data-action="lowday-answer" data-low="no">No</button>
    </div>
  </div>`;

// ---------- Tasks tab ----------

// action: the data-action of each chip ('tasks-context' or 'ideas-context').
export function contextFilter(context, contexts, action = 'tasks-context') {
  const chip = (id, label, inner) => {
    const on = (context ?? '') === id;
    return `<button type="button" class="chip ctx-only${on ? ' on' : ''}" data-action="${action}" data-context="${esc(id)}" aria-pressed="${on}" aria-label="${esc(label)}">${inner}</button>`;
  };
  return `
  <div class="tasks-filter">
    <div class="chips ctx-filter" role="group" aria-label="Context">
      ${chip('', 'All', 'All')}${contexts.map((c) => chip(c.id, c.name, esc(c.emoji))).join('')}
    </div>
    <button type="button" class="link" data-action="contexts-edit">Edit contexts</button>
  </div>`;
}

function modeSwitch(mode) {
  const seg = (id, label) => `<button type="button" class="seg-btn${mode === id ? ' on' : ''}" data-action="tasks-mode" data-mode="${id}" aria-pressed="${mode === id}">${label}</button>`;
  return `<div class="seg" role="group" aria-label="Show as">${seg('list', 'List')}${seg('grid', 'Grid')}</div>`;
}

function group(label, list, items, now, contexts) {
  if (!list.length) return '';
  return `
  <section class="tf-group">
    <h2>${esc(label)} <span class="count">${list.length}</span></h2>
    <ul class="list">${list.map((t) => taskRow(t, items, now, contexts)).join('')}</ul>
  </section>`;
}

// ---------- grid ----------

const truncate = (text, n = 60) => (text.length > n ? `${text.slice(0, n - 1)}…` : text);

// A chip is a task or an idea (with a 💡 marker); tapping opens its sheet.
// The ⋯ button is the keyboard and no-drag way to move it.
function gridChip(item, extracted) {
  const id = esc(item.id);
  const isTask = item.kind === 'task';
  const label = isTask ? item.text : ideaText(item, extracted?.get(item.id)) || 'Untitled idea';
  return `
  <div class="gchip${isTask ? '' : ' idea'}" data-id="${id}">
    <button type="button" class="gchip-main" data-action="${isTask ? 'task-open' : 'idea-open'}" data-id="${id}" data-chip="${id}">${isTask ? '' : '<span class="gkind" aria-label="Idea">💡</span> '}${esc(truncate(label))}</button>
    <button type="button" class="gchip-move" data-action="grid-move" data-id="${id}" aria-label="Move ${esc(truncate(label, 30))}">⋯</button>
  </div>`;
}

// The four squares in a 2x2 (urgent column left), then the tray for unplaced items.
// opts: { context, extracted }
export function gridScreen(items, now, { context = null, extracted = null } = {}) {
  const placed = gridItems(items, { context });
  const nudge = letGoNudges(items, now)[0];
  const chips = (list) => list.map((i) => gridChip(i, extracted)).join('');
  return `
  ${nudge ? letGoCard(nudge) : ''}
  <div class="grid2">
    ${QUADRANTS.map((q) => `
    <section class="gsquare" data-quadrant="${q.id}" aria-label="${esc(q.label)}">
      <h2 class="gsquare-title"><span aria-hidden="true">${q.emoji}</span> ${esc(q.label)}</h2>
      <div class="gchips">${chips(placed[q.id])}</div>
    </section>`).join('')}
  </div>
  <section class="gtray" data-quadrant="tray" aria-label="Not placed yet">
    <h2 class="gsquare-title">Not placed yet</h2>
    <div class="gchips">${chips(placed.tray) || '<span class="muted">Nothing waiting to be placed</span>'}</div>
  </section>
  <p class="grid-hint muted">Drag a chip to a square, or tap ⋯ to move it.</p>`;
}

// The ⋯ picker: the four squares, plus taking the item off the grid.
export function gridPicker(item) {
  const here = item.important == null ? null : quadrantOf(item);
  return `
  <div class="sheet-body grid-picker">
    <div class="card-label">Move to</div>
    <div class="mini-grid" role="group" aria-label="Important and urgent">${QUADRANTS.map((q) =>
      `<button type="button" class="sq${here === q.id ? ' on' : ''}" data-action="grid-pick" data-quadrant="${q.id}" aria-pressed="${here === q.id}"><span aria-hidden="true">${q.emoji}</span> ${esc(q.label)}</button>`).join('')}</div>
    <div class="actions">
      <button type="button" class="btn" data-action="grid-pick" data-quadrant="">Not placed</button>
      <button type="button" class="btn btn-quiet" data-action="close">Cancel</button>
    </div>
  </div>`;
}

// opts: { context, contexts, mode: 'list' | 'grid', extracted, projectsHtml } — projectsHtml is the strip from views/projects.js.
export function tasksScreen(items, now, { context = null, contexts = [], mode = 'list', extracted = null, projectsHtml = '', loading = false } = {}) {
  const top = `
  <div class="projects-strip" data-slot="projects">${projectsHtml}</div>
  ${contextFilter(context, contexts)}
  ${modeSwitch(mode)}`;
  if (mode === 'grid') return `${top}${gridScreen(items, now, { context, extracted })}`;
  const waiting = openTasks(items).filter((t) => isWaiting(t, items) && (!context || (t.contexts ?? []).includes(context)));
  const groups = tasksByTimeframe(items, now, { context });
  const body = [
    group('Waiting', waiting, items, now, contexts),
    ...TIMEFRAMES.map((tf) => group(TIMEFRAME_LABEL[tf], groups[tf], items, now, contexts)),
  ].join('');
  return `${top}${nextCard(items, now, { letGo: false })}${body || (loading ? LOADING_NOTE : `<p class="empty">No open tasks${context ? ' here' : ''}.</p>`)}`;
}

// ---------- task sheet ----------

function sourceHtml(task, items, extracted) {
  const source = taskSourceIdea(task, items);
  if (!source) return '';
  if (source.removed) return '<div class="task-from muted-from">Original idea removed</div>';
  const { idea } = source;
  return `
    <div class="task-from"><span class="card-label">${esc(ideaKindLabel(idea))}</span> ${esc(ideaText(idea, extracted))}
      ${ideaMedia(idea)}</div>`;
}

function waitingHtml(task, items, now, waitPick) {
  if (task.waitingOn) {
    const label = waitingLabel(task, items, now);
    return `<button type="button" class="chip on" data-action="sheet-wait" aria-label="Waiting on ${esc(label)}. Tap to stop waiting">⏳ ${esc(label)} <span aria-hidden="true">✕</span></button>`;
  }
  const others = waitPick ? openTasks(items).filter((t) => t.id !== task.id) : [];
  return `${waitChip('', 'sheet')}<button type="button" class="chip" data-action="sheet-wait-pick" aria-expanded="${waitPick}">🔗 Waiting on a task…</button>
    ${waitPick ? `<div class="chips project-list">${others.length
      ? others.map((t) => `<button type="button" class="chip" data-action="sheet-wait-task" data-id="${esc(t.id)}">${itemTitle(t)}</button>`).join('')
      : '<span class="muted">No other open tasks</span>'}</div>` : ''}`;
}

// ctx: { items, contexts, projects, now, showProjects, waitPick, extracted }
export function taskSheet(task, ctx) {
  const { items, contexts, projects = [], now, showProjects = false, waitPick = false, extracted = null } = ctx;
  const chosen = task.important == null ? null : quadrantOf(task);
  return `
  <form class="sheet-body task-sheet" data-form="task-sheet" data-id="${esc(task.id)}" novalidate>
    ${sourceHtml(task, items, extracted)}
    ${ideaMedia(task)}
    <label class="field"><span class="field-label">Task</span>
      <input name="text" value="${esc(task.text)}" autocomplete="off" placeholder="What will you do?"></label>
    <label class="field"><span class="field-label">Smallest first step (optional)</span>
      <input name="firstStep" value="${esc(task.firstStep ?? '')}" autocomplete="off" placeholder="Just the first bit"></label>
    ${rereadLink({ hasAny: hasBank(items ?? []) || hasBiggest(items ?? []) })}
    ${whenChips(task.timeframe, 'sheet')}
    <div class="process-extras">
      <div class="chips">${contextChips(task.contexts ?? [], [], contexts, 'sheet')}</div>
      ${gridHtml(chosen, task.urgentIsGuess ? task.urgent : null, 'sheet')}
      <div class="chips">${urgencyChip(task.urgent, task.urgentIsGuess, 'sheet')}${projectChips(task.projectId, projects, showProjects, 'sheet')}</div>
      <div class="chips">${waitingHtml(task, items, now, waitPick)}</div>
      <div class="chips">${lowDayChip(Boolean(task.lowDay), 'sheet')}</div>
    </div>
    ${reminderPicker(now, task.remindAt)}
    <div class="actions">
      <button type="button" class="btn btn-strong" data-action="sheet-done">Done</button>
      <button type="button" class="btn" data-action="sheet-drop">Drop</button>
      <button type="button" class="btn btn-quiet" data-action="sheet-close">Close</button>
    </div>
  </form>`;
}

// ---------- contexts editor ----------

// rows: [{ id|null, emoji, name }] — a new row has no id until it is saved.
export function contextsSheet(rows) {
  return `
  <form class="sheet-body contexts-sheet" data-form="contexts" novalidate>
    <h2>Contexts</h2>
    <ul class="ctx-rows">${rows.map((c, i) => `
      <li class="ctx-row">
        <input name="emoji" class="ctx-emoji" value="${esc(c.emoji)}" autocomplete="off" aria-label="Emoji" maxlength="16">
        <input name="name" value="${esc(c.name)}" autocomplete="off" aria-label="Name" placeholder="Name">
        <button type="button" class="ctx-remove" data-action="ctx-remove" data-index="${i}" aria-label="Remove ${esc(c.name || 'this context')}">✕</button>
      </li>`).join('')}
    </ul>
    <button type="button" class="btn" data-action="ctx-add">+ Add a context</button>
    <div class="actions">
      <button type="submit" class="btn btn-strong">Save</button>
      <button type="button" class="btn btn-quiet" data-action="close">Cancel</button>
    </div>
  </form>`;
}
