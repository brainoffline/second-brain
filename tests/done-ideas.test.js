process.env.TZ = 'Europe/London';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newIdea, keepIdea, markIdeaDone, markIdeaNotDone, isDoneIdea, ideaReadyToBeDone, keptIdeas, inboxIdeas } from '../js/ideas.js';
import { gridItems, letGoNudges, placeOnGrid } from '../js/grid.js';
import { newTask, completeTask, dropTask } from '../js/tasks.js';
import { ideasScreen, ideaSheet } from '../js/views/ideas.js';
import { DEFAULT_CONTEXTS } from '../js/contexts.js';

const t0 = new Date('2026-12-01T10:00:00Z');
const t1 = new Date('2026-12-06T10:00:00Z');
const kept = (id, at = t0) => keepIdea(newIdea({ text: id }, at, id), at);
const taskFrom = (idea, id) => newTask({ text: id, timeframe: 'week', sourceIdeaId: idea.id }, t0, id);
const ids = (html) => [...html.matchAll(/data-action="idea-open" data-id="([^"]+)"/g)].map((m) => m[1]);
const sheetCtx = (items) => ({ items, contexts: DEFAULT_CONTEXTS, projects: [], now: t1, extracted: null });

test('markIdeaDone sets done, doneAt and updatedAt, and keeps the idea kept', () => {
  const idea = kept('a');
  const done = markIdeaDone(idea, t1);
  assert.deepEqual(done, { ...idea, done: true, doneAt: t1.toISOString(), updatedAt: t1.toISOString() });
  assert.equal(done.status, 'kept');
  assert.equal(idea.done, undefined, 'input untouched');
  assert.equal(isDoneIdea(done), true);
  assert.equal(isDoneIdea(idea), false);
});

test('markIdeaNotDone undoes it', () => {
  const back = markIdeaNotDone(markIdeaDone(kept('a'), t0), t1);
  assert.equal(back.done, false);
  assert.equal(back.doneAt, null);
  assert.equal(back.updatedAt, t1.toISOString());
  assert.equal(isDoneIdea(back), false);
});

test('done ideas leave the grid tray and let-go nudges', () => {
  const idea = kept('a');
  assert.deepEqual(gridItems([idea]).tray.map((i) => i.id), ['a']);
  assert.deepEqual(gridItems([markIdeaDone(idea, t1)]).tray, []);
  const placed = placeOnGrid({ ...idea, urgent: false }, 'drop', t0);
  const later = new Date(t0.getTime() + 30 * 86400000);
  assert.equal(letGoNudges([placed], later).length, 1);
  assert.equal(letGoNudges([markIdeaDone(placed, t0)], later).length, 0);
  assert.deepEqual(gridItems([markIdeaDone(placed, t0)]).drop, [], 'off the grid altogether');
});

test('undo restores tray', () => {
  const back = markIdeaNotDone(markIdeaDone(kept('a'), t0), t1);
  assert.deepEqual(gridItems([back]).tray.map((i) => i.id), ['a']);
});

test('done ideas never show in the Inbox', () => {
  const odd = { ...newIdea({ text: 'x' }, t0, 'x'), done: true };
  assert.deepEqual(inboxIdeas([odd]), []);
});

test('keptIdeas: "done" shows only done ones, "all" still includes them', () => {
  const items = [kept('a'), markIdeaDone(kept('b'), t1)];
  assert.deepEqual(keptIdeas(items, { show: 'done' }).map((i) => i.id), ['b']);
  assert.deepEqual(keptIdeas(items, { show: 'all' }).map((i) => i.id).sort(), ['a', 'b']);
});

test('ideaReadyToBeDone needs at least one task from it, all done or dropped', () => {
  const idea = kept('a');
  const t1a = taskFrom(idea, 't1');
  const t2a = taskFrom(idea, 't2');
  assert.equal(ideaReadyToBeDone(idea, [idea]), false, 'no tasks');
  assert.equal(ideaReadyToBeDone(idea, [idea, completeTask(t1a, t1), t2a]), false, 'one still open');
  assert.equal(ideaReadyToBeDone(idea, [idea, completeTask(t1a, t1), dropTask(t2a, t1)]), true);
  assert.equal(ideaReadyToBeDone(idea, [idea, completeTask(taskFrom(kept('other'), 'x'), t1)]), false, 'another idea\'s task');
  assert.equal(ideaReadyToBeDone(markIdeaDone(idea, t1), [completeTask(t1a, t1)]), false, 'already done');
});

test('the Ideas tab has a Done filter and marks done ideas with ✓', () => {
  const items = [kept('a'), markIdeaDone(kept('b'), t1)];
  const all = ideasScreen(items, { contexts: DEFAULT_CONTEXTS });
  assert.match(all, /data-show="done"[^>]*>Done</);
  assert.deepEqual(ids(all).sort(), ['a', 'b']);
  assert.match(all, /idea-row done[\s\S]*✓/);
  assert.deepEqual(ids(ideasScreen(items, { show: 'done', contexts: DEFAULT_CONTEXTS })), ['b']);
});

test('the idea sheet toggles Done', () => {
  const idea = kept('a');
  assert.match(ideaSheet(idea, sheetCtx([idea])), /data-action="idea-done" aria-pressed="false">✓ Done</);
  const done = markIdeaDone(idea, t1);
  assert.match(ideaSheet(done, sheetCtx([done])), /data-action="idea-done" aria-pressed="true">✓ Done</);
});

test('the idea sheet suggests Done (dashed, on tap) when its tasks are all finished', () => {
  const idea = kept('a');
  const task = taskFrom(idea, 't1');
  assert.doesNotMatch(ideaSheet(idea, sheetCtx([idea, task])), /Mark this idea done\?/);
  const html = ideaSheet(idea, sheetCtx([idea, completeTask(task, t1)]));
  assert.match(html, /class="suggest-done" data-action="idea-done">Mark this idea done\?/);
  const done = markIdeaDone(idea, t1);
  assert.doesNotMatch(ideaSheet(done, sheetCtx([done, completeTask(task, t1)])), /Mark this idea done\?/);
});

test("a done idea's sheet has no grid placement (it cannot be on the grid)", () => {
  const idea = kept('a');
  assert.match(ideaSheet(idea, sheetCtx([idea])), /data-action="idea-grid"/);
  const done = markIdeaDone(idea, t1);
  assert.doesNotMatch(ideaSheet(done, sheetCtx([done])), /data-action="idea-grid"/);
});
