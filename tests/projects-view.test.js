process.env.TZ = 'Europe/London';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { projectStrip, projectPage, projectSheet, projectTaskSheet } from '../js/views/projects.js';
import { newProject, editProject } from '../js/projects.js';
import { newTask, completeTask } from '../js/tasks.js';
import { newIdea, keepIdea } from '../js/ideas.js';
import { waitOnExternal } from '../js/waiting.js';
import { DEFAULT_CONTEXTS } from '../js/contexts.js';

const now = new Date(2026, 11, 5, 10);
const proj = (id, extra = {}) => ({ ...newProject({ name: id, emoji: '🌱' }, now, id), ...extra });
const task = (id, timeframe, extra = {}) => newTask({ text: id, timeframe, projectId: 'p', ...extra }, now, id);
const opts = { contexts: DEFAULT_CONTEXTS };
const headings = (html) => [...html.matchAll(/<h2>([^<]+)<span class="count">(\d+)<\/span><\/h2>/g)].map((m) => `${m[1].trim()} ${m[2]}`);

test('strip shows active projects only, with progress text, then New project', () => {
  const items = [
    proj('p'), task('a', 'today'), completeTask(task('b', 'today'), now),
    proj('q', { status: 'someday' }), proj('r', { status: 'done' }),
  ];
  const html = projectStrip(items);
  assert.match(html, /data-action="project-open" data-id="p"/);
  assert.doesNotMatch(html, /data-id="q"|data-id="r"/);
  assert.match(html, /1 of 2 tasks/);
  assert.match(html, /width:50%/);
  assert.ok(html.indexOf('data-id="p"') < html.indexOf('data-action="project-new"'));
  assert.match(html, /\+ New project/);
});

test('strip with no projects still offers New project; a project with no tasks says so', () => {
  assert.match(projectStrip([]), /data-action="project-new"/);
  assert.match(projectStrip([proj('p')]), /No tasks yet/);
});

test('page shows emoji, name, status, goal and progress', () => {
  const p = proj('p', { goal: 'Beds dug' });
  const html = projectPage(p, [p, task('a', 'today'), completeTask(task('b', 'week'), now), task('c', 'week')], now, opts);
  assert.match(html, /🌱/);
  assert.match(html, /Active/);
  assert.match(html, /Beds dug/);
  assert.match(html, /1 of 3 tasks/);
  assert.match(html, /aria-valuenow="33"/);
  assert.match(projectPage(editProject(p, { status: 'someday' }, now), [], now, opts), /Someday/);
  assert.match(projectPage(editProject(p, { status: 'done' }, now), [], now, opts), /status-done/);
});

test('page groups: only those present, in order, rows open the task sheet', () => {
  const p = proj('p');
  const items = [
    p, task('a', 'today'), task('b', 'week'), task('c', 'someday'), task('m', 'month'),
    waitOnExternal(task('w', 'today'), 'Sam', now),
  ];
  const html = projectPage(p, items, now, opts);
  assert.deepEqual(headings(html), ['Waiting 1', 'Today 1', 'This week 1', 'This month 1', 'Someday 1']);
  assert.match(html, /data-action="task-open" data-id="a"/);
  assert.deepEqual(headings(projectPage(p, [p, task('a', 'week')], now, opts)), ['This week 1']);
});

test('done tasks are folded under a toggle until opened', () => {
  const p = proj('p');
  const items = [p, task('a', 'today'), completeTask(task('d1', 'today'), now), completeTask(task('d2', 'today'), now)];
  const closed = projectPage(p, items, now, opts);
  assert.match(closed, /Done \(2\) ▸/);
  assert.match(closed, /data-action="project-done-toggle"[^>]*aria-expanded="false"/);
  assert.doesNotMatch(closed, /data-id="d1"/);
  const open = projectPage(p, items, now, { ...opts, doneOpen: true });
  assert.match(open, /Done \(2\) ▾/);
  assert.match(open, /data-id="d1"/);
  assert.match(open, /data-id="d2"/);
  assert.doesNotMatch(projectPage(p, [p, task('a', 'today')], now, opts), /Done \(/);
});

test('next-step card only when active with no open task; its button names the project', () => {
  const p = proj('p');
  const none = projectPage(p, [p], now, opts);
  assert.match(none, /What's the next step\?/);
  assert.match(none, /data-action="project-add-task" data-id="p"/);
  assert.match(projectPage(p, [p, completeTask(task('a', 'today'), now)], now, opts), /next step/);
  assert.doesNotMatch(projectPage(p, [p, task('a', 'today')], now, opts), /next step/);
  assert.doesNotMatch(projectPage(editProject(p, { status: 'someday' }, now), [p], now, opts), /next step/);
});

test('page lists linked ideas with a kind marker and an idea-open action', () => {
  const p = proj('p');
  const idea = { ...keepIdea(newIdea({ text: 'Try raised beds' }, now, 'i1'), now), projectId: 'p' };
  const html = projectPage(p, [p, idea], now, opts);
  assert.match(html, /Try raised beds/);
  assert.match(html, /data-action="idea-open" data-id="i1"/);
  assert.match(html, /Ideas <span class="count">1<\/span>/);
  assert.doesNotMatch(projectPage(p, [p], now, opts), /Ideas <span/);
});

test('name, goal and emoji are escaped on the page, the strip and the sheet', () => {
  const p = proj('p', { name: '<img src=x onerror=alert(1)>', goal: '"><script>x</script>', emoji: '<b>' });
  const all = [projectPage(p, [p], now, opts), projectStrip([p]), projectSheet(p), projectTaskSheet(p, { text: '', firstStep: '', timeframe: null })];
  for (const html of all) {
    assert.doesNotMatch(html, /<img|<script|<b>/);
    assert.match(html, /&lt;/);
  }
});

test('project sheet: create has defaults, edit prefills, emoji capped at 16, status radios', () => {
  const fresh = projectSheet(null);
  assert.match(fresh, /New project/);
  assert.match(fresh, /name="emoji"[^>]*maxlength="16"/);
  assert.match(fresh, /value="active" checked/);
  const p = proj('p', { goal: 'Beds dug', status: 'done' });
  const edit = projectSheet(p);
  assert.match(edit, /Edit project/);
  assert.match(edit, /value="p"/);
  assert.match(edit, /Beds dug/);
  assert.match(edit, /value="done" checked/);
  assert.equal((edit.match(/type="radio"/g) ?? []).length, 3);
});

test('new project task sheet requires a timeframe', () => {
  const p = proj('p');
  const blank = projectTaskSheet(p, { text: '', firstStep: '', timeframe: null });
  assert.match(blank, /type="submit"[^>]*disabled/);
  assert.match(blank, /data-action="ptask-when" data-timeframe="today"/);
  const ready = projectTaskSheet(p, { text: 'Buy seeds', firstStep: '', timeframe: 'week' });
  assert.doesNotMatch(ready, /type="submit"[^>]*disabled/);
  assert.match(ready, /value="Buy seeds"/);
  assert.match(ready, /data-timeframe="week"[^>]*aria-pressed="true"/);
});
