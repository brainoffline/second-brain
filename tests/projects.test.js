import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  newProject, editProject, projectTasks, projectProgress, projectGroups,
  linkedIdeas, needsNextStep, activeProjects, projectJustFinished,
} from '../js/projects.js';
import { newTask, completeTask, dropTask } from '../js/tasks.js';
import { waitOnExternal } from '../js/waiting.js';
import { newIdea, binIdea, editIdea } from '../js/ideas.js';

const now = new Date('2026-01-01T10:00:00Z');
const later = new Date('2026-01-02T10:00:00Z');
const proj = (extra = {}) => ({ ...newProject({ name: 'Garden' }, now, 'p1'), ...extra });
const task = (id, timeframe, extra = {}) => newTask({ text: id, timeframe, projectId: 'p1', ...extra }, now, id);

test('newProject defaults; editProject owns name, emoji, goal, status only', () => {
  const p = newProject({ name: 'Garden' }, now, 'p1');
  assert.equal(p.kind, 'project');
  assert.equal(p.status, 'active');
  assert.equal(p.emoji, '📁');
  assert.equal(p.goal, '');
  assert.equal(p.createdAt, now.toISOString());
  const e = editProject(p, { name: 'Yard', emoji: '🌱', goal: 'Tidy', status: 'someday', id: 'x', kind: 'task' }, later);
  assert.deepEqual([e.name, e.emoji, e.goal, e.status, e.id, e.kind], ['Yard', '🌱', 'Tidy', 'someday', 'p1', 'project']);
  assert.equal(e.updatedAt, later.toISOString());
  assert.equal(p.name, 'Garden');
});

test('progress is done of total, dropped ignored, other projects ignored', () => {
  const items = [
    completeTask(task('a', 'today'), now), completeTask(task('b', 'week'), now), completeTask(task('c', 'week'), now),
    task('d', 'month'), task('e', 'someday'), dropTask(task('f', 'today'), now),
    { ...task('g', 'today'), projectId: 'other' },
  ];
  const p = projectProgress(proj(), items);
  assert.deepEqual(p, { done: 3, total: 5, ratio: 0.6 });
  assert.equal(projectTasks(proj(), items).length, 6);
  assert.deepEqual(projectProgress(proj(), []), { done: 0, total: 0, ratio: 0 });
});

test('groups by waiting and timeframe; done separate; dropped nowhere', () => {
  const items = [
    task('t', 'today'), task('w', 'week'), task('m', 'month'), task('s', 'someday'),
    waitOnExternal(task('x', 'today'), 'Sam', now),
    completeTask(task('d', 'today'), now), dropTask(task('r', 'today'), now),
  ];
  const g = projectGroups(proj(), items, now);
  const ids = (k) => g[k].map((t) => t.id);
  assert.deepEqual(ids('today'), ['t']);
  assert.deepEqual(ids('week'), ['w']);
  assert.deepEqual(ids('month'), ['m']);
  assert.deepEqual(ids('someday'), ['s']);
  assert.deepEqual(ids('waiting'), ['x']);
  assert.deepEqual(ids('done'), ['d']);
});

test('linked ideas: projectId union task source ideas, no duplicates, no discarded', () => {
  const i1 = editIdea(newIdea({ text: 'i1' }, now, 'i1'), { projectId: 'p1' }, now);
  const i2 = newIdea({ text: 'i2' }, now, 'i2');
  const i3 = binIdea(editIdea(newIdea({ text: 'i3' }, now, 'i3'), { projectId: 'p1' }, now), now);
  const i4 = binIdea(newIdea({ text: 'i4' }, now, 'i4'), now);
  const i5 = newIdea({ text: 'i5' }, now, 'i5');
  const items = [i1, i2, i3, i4, i5,
    task('a', 'today', { sourceIdeaId: 'i1' }), task('b', 'today', { sourceIdeaId: 'i2' }),
    task('c', 'today', { sourceIdeaId: 'i4' }), task('d', 'today', { sourceIdeaId: 'gone' })];
  assert.deepEqual(linkedIdeas(proj(), items).map((i) => i.id).sort(), ['i1', 'i2']);
});

test('needs next step: active with no open task; waiting counts as open', () => {
  assert.equal(needsNextStep(proj(), []), true);
  assert.equal(needsNextStep(proj(), [completeTask(task('a', 'today'), now), dropTask(task('b', 'today'), now)]), true);
  assert.equal(needsNextStep(proj(), [task('a', 'today')]), false);
  assert.equal(needsNextStep(proj(), [waitOnExternal(task('a', 'today'), 'Sam', now)]), false);
  assert.equal(needsNextStep(proj({ status: 'someday' }), []), false);
  assert.equal(needsNextStep(proj({ status: 'done' }), []), false);
});

test('activeProjects: active only, sorted by name', () => {
  const items = [
    proj({ id: 'b', name: 'Zed' }), proj({ id: 'a', name: 'alpha' }), proj({ id: 'c', name: 'Mid', status: 'someday' }),
    proj({ id: 'd', name: 'Beta' }), proj({ id: 'e', name: 'Old', status: 'done' }), task('t', 'today'),
  ];
  assert.deepEqual(activeProjects(items).map((p) => p.id), ['a', 'd', 'b']);
});

test('projectJustFinished only on transition to done', () => {
  const p = proj();
  assert.equal(projectJustFinished(p, { ...p, status: 'done' }), true);
  assert.equal(projectJustFinished({ ...p, status: 'done' }, { ...p, status: 'done' }), false);
  assert.equal(projectJustFinished(p, { ...p, status: 'someday' }), false);
  assert.equal(projectJustFinished({ ...p, status: 'done' }, p), false);
});

test('activeProjects sorts a project with no name without throwing', () => {
  const items = [proj({ id: 'b', name: 'Zed' }), { ...proj({ id: 'n' }), name: undefined }, proj({ id: 'a', name: 'alpha' })];
  assert.deepEqual(activeProjects(items).map((p) => p.id), ['n', 'a', 'b']);
});
