process.env.TZ = 'Europe/London';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tasksScreen, taskSheet, contextsSheet, today } from '../js/views/tasks.js';
import { newTask, setUrgent, completeTask } from '../js/tasks.js';
import { newIdea, keepIdea, binIdea } from '../js/ideas.js';
import { waitOnExternal, waitOnItem } from '../js/waiting.js';
import { placeOnGrid } from '../js/grid.js';
import { newProject } from '../js/projects.js';
import { DEFAULT_CONTEXTS } from '../js/contexts.js';

const now = new Date(2026, 11, 5, 10);
const mk = (id, timeframe, extra = {}) => newTask({ text: id, timeframe, ...extra }, now, id);
const headings = (html) => [...html.matchAll(/<h2>([^<]+)<span class="count">(\d+)<\/span><\/h2>/g)].map((m) => `${m[1].trim()} ${m[2]}`);
const ctx = { contexts: DEFAULT_CONTEXTS };

test('Tasks groups open tasks: Waiting, Today, This week, This month, Someday, with counts, empty groups hidden', () => {
  const items = [
    mk('a', 'today'), mk('b', 'week'), mk('c', 'week'), mk('d', 'someday'),
    waitOnExternal(mk('w', 'today'), "Sam's reply", now),
    completeTask(mk('done', 'today'), now),
  ];
  const html = tasksScreen(items, now, ctx);
  assert.deepEqual(headings(html), ['Waiting 1', 'Today 1', 'This week 2', 'Someday 1']);
  assert.match(html, /Sam&#39;s reply · today|Sam's reply · today/);
  assert.doesNotMatch(html, /data-id="done"/);
});

test('Tasks rows open the task sheet and have a done circle', () => {
  const html = tasksScreen([mk('a', 'today', { contexts: ['phone'] })], now, ctx);
  assert.match(html, /data-action="task-done" data-id="a"/);
  assert.match(html, /data-action="task-open" data-id="a"/);
  assert.match(html, /📞/);
});

test('Today rows open the task sheet too', () => {
  assert.match(today([mk('a', 'today')], now, ctx), /data-action="task-open" data-id="a"/);
});

test('Tasks has a projects slot, context filter (All first, emoji only), Edit contexts and a List | Grid switch', () => {
  const html = tasksScreen([mk('a', 'today', { contexts: ['phone'] }), mk('b', 'today')], now, { ...ctx, context: 'phone' });
  assert.match(html, /data-slot="projects"/);
  const filters = [...html.matchAll(/data-action="tasks-context" data-context="(\w*)"/g)].map((m) => m[1]);
  assert.deepEqual(filters, ['', ...DEFAULT_CONTEXTS.map((c) => c.id)]);
  assert.match(html, /class="chip ctx-only on"[^>]*data-context="phone"|data-context="phone"[^>]*aria-pressed="true"/);
  assert.match(html, /aria-label="Phone"/);
  assert.doesNotMatch(html, />📞 Phone</);
  assert.match(html, /data-action="contexts-edit"/);
  assert.match(html, /data-action="tasks-mode" data-mode="list"[^>]*aria-pressed="true"/);
  assert.match(html, /data-id="a"/);
  assert.doesNotMatch(html, /data-id="b"/);
});

test('the context filter applies to the Waiting group too', () => {
  const w = waitOnExternal(mk('w', 'week'), 'parts', now);
  assert.doesNotMatch(tasksScreen([w], now, { ...ctx, context: 'phone' }), /data-id="w"/);
});

test('Grid mode shows four labelled squares with chips and a tray, not the groups', () => {
  const placed = placeOnGrid(mk('p', 'today'), 'do', now);
  const idea = placeOnGrid(keepIdea(newIdea({ text: 'an idea' }, now, 'i1'), now), 'plan', now);
  const html = tasksScreen([placed, mk('loose', 'week'), idea], now, { ...ctx, mode: 'grid' });
  assert.doesNotMatch(html, /Coming soon/);
  assert.match(html, /data-mode="grid"[^>]*aria-pressed="true"/);
  for (const q of ['do', 'plan', 'quick', 'drop']) assert.match(html, new RegExp(`data-quadrant="${q}"`));
  assert.match(html, /🔥<\/span> Do now/);
  assert.match(html, /🍂<\/span> Let it go/);
  const square = (id) => html.match(new RegExp(`<section class="gsquare"[^>]*data-quadrant="${id}"[\\s\\S]*?</section>`))[0];
  assert.match(square('do'), /data-id="p"/);
  assert.match(square('plan'), /data-id="i1"/);
  assert.match(square('plan'), /💡/);
  const tray = html.match(/<section class="gtray"[\s\S]*?<\/section>/)[0];
  assert.match(tray, /data-id="loose"/);
  assert.match(html, /data-action="task-open" data-id="p"/);
  assert.match(html, /data-action="grid-move" data-id="p"/);
});

test('Grid applies the context filter and shows a let-go card for an old 🍂 item', () => {
  const a = placeOnGrid(mk('a', 'today', { contexts: ['phone'] }), 'do', now);
  const b = placeOnGrid(mk('b', 'today', { contexts: ['home'] }), 'do', now);
  const html = tasksScreen([a, b], now, { ...ctx, mode: 'grid', context: 'phone' });
  assert.match(html, /data-id="a"/);
  assert.doesNotMatch(html, /data-id="b"/);
  const old = { ...placeOnGrid(mk('old', 'today'), 'drop', now), letGoSince: new Date(2026, 10, 1).toISOString() };
  const withCard = tasksScreen([old], now, { ...ctx, mode: 'grid' });
  assert.match(withCard, /class="card let-go"/);
  assert.match(withCard, /data-action="let-go" data-choice="drop"/);
});

test('Tasks shows one still-want card at the top and says so when there are no tasks', () => {
  const stale = newTask({ text: 'old', timeframe: 'today' }, new Date(2026, 11, 1), 'old');
  const html = tasksScreen([stale, mk('a', 'week')], now, ctx);
  assert.equal((html.match(/class="card /g) ?? []).length, 1);
  assert.match(html, /data-action="still-want"/);
  assert.match(tasksScreen([], now, ctx), /No open tasks/);
});

const sheetCtx = (items, extra = {}) => ({ items, contexts: DEFAULT_CONTEXTS, projects: [], now, ...extra });

test('task sheet shows the source idea, or says it was removed', () => {
  const idea = keepIdea(newIdea({ text: 'garden idea' }, now, 'i1'), now);
  const task = mk('t', 'week', { sourceIdeaId: 'i1' });
  assert.match(taskSheet(task, sheetCtx([idea, task])), /garden idea/);
  assert.match(taskSheet(task, sheetCtx([binIdea(idea, now), task])), /Original idea removed/);
  assert.match(taskSheet(task, sheetCtx([task])), /Original idea removed/);
  assert.doesNotMatch(taskSheet(mk('x', 'week'), sheetCtx([])), /Original idea/);
});

test('task sheet edits every field', () => {
  const p = newProject({ name: 'Garden', emoji: '🌻' }, now, 'p1');
  const task = mk('t', 'week', { firstStep: 'find gloves', contexts: ['home'], projectId: 'p1', remindAt: new Date(2026, 11, 6, 9).toISOString() });
  const html = taskSheet(task, sheetCtx([task], { projects: [p] }));
  assert.match(html, /name="text" value="t"/);
  assert.match(html, /name="firstStep" value="find gloves"/);
  assert.match(html, /data-action="sheet-when" data-timeframe="week" aria-pressed="true"/);
  assert.match(html, /data-action="sheet-ctx" data-id="home" aria-pressed="true"/);
  assert.match(html, /data-action="sheet-grid"/);
  assert.match(html, /data-action="sheet-projects"[^>]*>🌻 Garden/);
  assert.match(html, /data-action="sheet-wait"/);
  assert.match(html, /data-action="sheet-wait-pick"/);
  assert.match(html, /name="remindAt" value="2026-12-06T09:00"/);
  assert.match(html, /data-action="sheet-done"/);
  assert.match(html, /data-action="sheet-drop"/);
});

test('task sheet marks guessed urgency until set by hand', () => {
  const task = mk('t', 'week');
  assert.match(taskSheet(task, sheetCtx([task])), /data-action="sheet-urgent"[^>]*>⏱ Urgent <i>guess<\/i>/);
  const set = setUrgent(task, false, now);
  const html = taskSheet(set, sheetCtx([set]));
  assert.match(html, /⏱ Not urgent</);
  assert.doesNotMatch(html, /<i>guess<\/i>/);
  const placed = placeOnGrid(task, 'plan', now);
  assert.match(taskSheet(placed, sheetCtx([placed])), /class="sq on"[^>]*data-quadrant="plan"/);
});

test('task sheet waiting: shows the wait, and offers other open tasks to wait on', () => {
  const other = mk('other', 'today');
  const done = completeTask(mk('finished', 'today'), now);
  const task = mk('t', 'week');
  const picking = taskSheet(task, sheetCtx([task, other, done], { waitPick: true }));
  assert.match(picking, /data-action="sheet-wait-task" data-id="other"/);
  assert.doesNotMatch(picking, /data-action="sheet-wait-task" data-id="(t|finished)"/);
  const waiting = waitOnItem(task, 'other', [task, other], now);
  const html = taskSheet(waiting, sheetCtx([waiting, other]));
  assert.match(html, /data-action="sheet-wait"[^>]*>⏳ other/);
  assert.doesNotMatch(html, /data-action="sheet-wait-pick"/);
});

test('contexts sheet lists emoji and name inputs with remove, plus add', () => {
  const html = contextsSheet(DEFAULT_CONTEXTS.slice(0, 2));
  assert.equal((html.match(/name="emoji"/g) ?? []).length, 2);
  assert.match(html, /name="name" value="Phone"/);
  assert.match(html, /data-action="ctx-remove" data-index="1"/);
  assert.match(html, /data-action="ctx-add"/);
});

test('Tasks never shows the let-go card (Today and the Grid do)', () => {
  const meh = placeOnGrid(newTask({ text: 'meh', timeframe: 'someday' }, new Date(2026, 10, 1), 'meh'), 'drop', new Date(2026, 10, 1));
  assert.doesNotMatch(tasksScreen([meh], now, ctx), /data-action="let-go"/);
  assert.match(today([meh], now, ctx), /data-action="let-go"/);
});

test('contexts sheet emoji input allows 16 characters', () => {
  assert.match(contextsSheet(DEFAULT_CONTEXTS.slice(0, 1)), /name="emoji"[^>]*maxlength="16"/);
});

test('a migrated task keeps showing its own photo, voice note or drawing', () => {
  const photo = { ...mk('p', 'week'), media: { type: 'photo', file: 'p.jpg' } };
  const voice = { ...mk('v', 'week'), text: '', media: { type: 'audio', file: 'v.webm' } };
  const drawing = { ...mk('d', 'week'), media: { type: 'drawing', file: 'd.png' } };
  assert.match(taskSheet(photo, sheetCtx([photo])), /<img class="media" alt="Photo" data-media="p.jpg">/);
  assert.match(taskSheet(voice, sheetCtx([voice])), /<audio class="media"[^>]*data-media="v.webm"/);
  const drawn = taskSheet(drawing, sheetCtx([drawing]));
  assert.match(drawn, /<img class="media" alt="Drawing" data-media="d.png">/);
  assert.doesNotMatch(drawn, /drawing-edit/, 'not editable from the task sheet');
  assert.doesNotMatch(taskSheet(photo, sheetCtx([photo])), /Original idea/);
  // The row says there is something attached.
  const rows = tasksScreen([photo, voice, drawing], now, ctx);
  assert.match(rows, /aria-label="Has a photo"/);
  assert.match(rows, /aria-label="Has a voice note"/);
  assert.match(rows, /aria-label="Has a drawing"/);
  assert.doesNotMatch(tasksScreen([mk('plain', 'week')], now, ctx), /aria-label="Has a/);
});

import { newBank, editBank, binBank } from '../js/bank.js';
import { pickSheet } from '../js/views/tasks.js';
const banked = editBank(newBank(now, { rand: () => 0 }), { effort: 'kept going' }, now);
const REREAD = /data-action="bank-reread"/;

test('stillWantCard, pickSheet and taskSheet show the reread line only with a bank entry', () => {
  const stale = { ...newTask({ text: 'ring the dentist', timeframe: 'today' }, new Date(2026, 10, 1, 10), 'st') };
  assert.match(today([stale, banked], now, ctx), /Still want this\?[\s\S]*bank-reread/);
  assert.doesNotMatch(today([stale], now, ctx), REREAD);
  assert.doesNotMatch(today([stale, binBank(banked, now)], now, ctx), REREAD);
  assert.match(pickSheet(stale, { hasBank: true }), REREAD);
  assert.doesNotMatch(pickSheet(stale, { hasBank: false }), REREAD);
  assert.doesNotMatch(pickSheet(stale), REREAD);
  assert.match(taskSheet(stale, sheetCtx([stale, banked])), REREAD);
  assert.doesNotMatch(taskSheet(stale, sheetCtx([stale])), REREAD);
});

import { taskRow, lowDayAsk } from '../js/views/tasks.js';

test('task sheet has the 🌱 toggle, pressed when marked', () => {
  const t = mk('a', 'today');
  assert.match(taskSheet(t, sheetCtx([t])), /class="chip lowday-chip" data-action="sheet-lowday" aria-pressed="false">🌱 Good on a low day</);
  const g = mk('g', 'today', { lowDay: true });
  assert.match(taskSheet(g, sheetCtx([g])), /class="chip lowday-chip on" data-action="sheet-lowday" aria-pressed="true">/);
});

test('task row shows 🌱 only when marked', () => {
  const t = mk('a', 'today');
  const g = mk('g', 'today', { lowDay: true });
  assert.doesNotMatch(taskRow(t, [t], now, DEFAULT_CONTEXTS), /🌱/);
  assert.match(taskRow(g, [g], now, DEFAULT_CONTEXTS), /aria-label="Good on a low day">🌱</);
});

test('pick sheet carries the Low day chip', () => {
  const t = mk('a', 'today');
  assert.match(pickSheet(t, { lowDay: true }), /class="chip on" data-action="pick-lowday" data-id="a" aria-pressed="true">🌱 Low day</);
  assert.match(pickSheet(t), /data-action="pick-lowday" data-id="a" aria-pressed="false"/);
});

test('Low day? sheet: title and two answers, no numbers', () => {
  const html = lowDayAsk();
  assert.match(html, /<h2 class="ck-title">Low day\?<\/h2>/);
  assert.match(html, /data-action="lowday-answer" data-low="yes"[^>]*>Yes, go easy</);
  assert.match(html, /data-action="lowday-answer" data-low="no"[^>]*>No</);
  assert.ok(!/\d/.test(html.replace(/<[^>]*>/g, ' ')));
});
