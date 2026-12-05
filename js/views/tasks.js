// Task screens: Today, its one-at-a-time question cards, and the pick sheet.
// Pure: state in, markup out. Events are wired in main.js through data-action.

import { esc, ICONS, mediaHtml, itemTitle, whenLabel } from '../views.js';
import { todayTasks, expiredTasks, TIMEFRAMES, TIMEFRAME_LABEL } from '../tasks.js';
import { followUpsDue, waitingLabel } from '../waiting.js';
import { letGoNudges } from '../grid.js';
import { contextById } from '../contexts.js';

const byTimeframeSetAt = (a, b) => (a.timeframeSetAt < b.timeframeSetAt ? -1 : a.timeframeSetAt > b.timeframeSetAt ? 1 : 0);

function choices(action, id, list) {
  return `<div class="actions">${list.map(([choice, label, cls = '']) =>
    `<button class="btn${cls}" data-action="${action}" data-choice="${choice}" data-id="${esc(id)}">${label}</button>`).join('')}</div>`;
}

export function stillWantCard(task, now) {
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

// One card at a time: still-want (oldest first), then follow-up, then let-go.
function nextCard(items, now) {
  const stale = [...expiredTasks(items, now)].sort(byTimeframeSetAt)[0];
  if (stale) return stillWantCard(stale, now);
  const waiting = followUpsDue(items, now)[0];
  if (waiting) return followUpCard(waiting, items, now);
  const letGo = letGoNudges(items, now)[0];
  return letGo ? letGoCard(letGo) : '';
}

function contextEmojis(task, contexts) {
  const found = (task.contexts ?? []).map((id) => contextById(contexts, id)).filter(Boolean);
  if (!found.length) return '';
  return `<span class="row-ctx" title="${esc(found.map((c) => c.name).join(', '))}">${found.map((c) => esc(c.emoji)).join('')}<span class="sr-only">${esc(found.map((c) => c.name).join(', '))}</span></span>`;
}

function todayRow(task, items, now, contexts) {
  const meta = [
    contextEmojis(task, contexts),
    task.remindAt ? `<span class="when">${ICONS.bell}${esc(whenLabel(task.remindAt, now))}</span>` : '',
    task.waitingOn ? `<span class="when">${esc(waitingLabel(task, items, now))}</span>` : '',
  ].join('');
  return `
  <li class="row task" data-id="${esc(task.id)}">
    <button class="circle" data-action="task-done" data-id="${esc(task.id)}" aria-label="Mark done"></button>
    <div class="row-main static">
      <span class="row-title">${itemTitle(task)}</span>
      ${task.firstStep ? `<span class="row-sub">First: ${esc(task.firstStep)}</span>` : ''}
      <span class="row-meta">${meta}</span>
    </div>
  </li>`;
}

// opts: { context, extracted, contexts } — contexts is the settings list (contextList).
export function today(items, now, { context = null, contexts = [] } = {}) {
  const list = todayTasks(items, now, { context });
  return `
  ${nextCard(items, now)}
  <section>
    <h2>Today</h2>
    ${list.length
      ? `<ul class="list">${list.map((t) => todayRow(t, items, now, contexts)).join('')}</ul>`
      : '<p class="empty">Nothing for today. Capture something above.</p>'}
  </section>
  ${list.length ? `<button class="pick" data-action="pick">${ICONS.dice}<span>Pick one for me</span></button>` : ''}`;
}

export function pickSheet(task) {
  return `
  <div class="sheet-body pick-body">
    <div class="card-label">Only this one</div>
    <div class="pick-title">${itemTitle(task)}</div>
    ${task.firstStep ? `<div class="pick-step">Start with: ${esc(task.firstStep)}</div>` : ''}
    ${mediaHtml(task)}
    <div class="actions">
      <button class="btn btn-strong" data-action="task-done" data-id="${esc(task.id)}" data-close>Done</button>
      <button class="btn" data-action="pick" data-not="${esc(task.id)}">Another one</button>
      <button class="btn btn-quiet" data-action="close">Not now</button>
    </div>
  </div>`;
}
