process.env.TZ = 'Europe/London';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newWin, editWin } from '../js/menu.js';
import { newProject } from '../js/projects.js';
import {
  whenLabel, menuCard, menuScreen, winSheet, startSheet, readWinsSheet, promoteButton, biggestBlock,
} from '../js/views/menu.js';

const now = new Date(2026, 11, 7, 10);
let n = 0;
const win = (fields) => ({ ...newWin(fields, now, { rand: () => 0.5 }), id: `w${n++}` });
const strip = (html) => html.replace(/<[^>]*>/g, ' ');

test('whenLabel shapes', () => {
  assert.equal(whenLabel('2026'), '2026');
  assert.equal(whenLabel('2026-12'), 'Dec 2026');
  assert.equal(whenLabel('2026-12-07'), '7 Dec 2026');
  assert.equal(whenLabel(null), '');
});

test('menuCard opens the menu', () => {
  assert.match(menuCard(), /data-action="menu-open"[^>]*>[\s\S]*🏆 Winning Menu/);
});

test('menuScreen orders sections and folds Earlier', () => {
  const p = newProject({ name: 'House move', emoji: '🏠' }, now, 'p1');
  const items = [p, win({ text: 'Got the job', when: '2019', biggest: true }), win({ text: 'Movers booked', when: '2026-12', projectId: 'p1' }), win({ text: 'Passed the exam', when: '2020' })];
  const html = menuScreen(items, now);
  const order = ['🏆 Winning Menu', '⭐ Biggest', 'Got the job', 'This year', 'Movers booked', 'For a goal', '🏠 House move', 'Earlier', 'Passed the exam'].map((t) => html.indexOf(t));
  assert.ok(order.every((i, k) => i >= 0 && (k === 0 || i > order[k - 1])), String(order));
  assert.match(html, /<details[^>]*>\s*<summary>Earlier<\/summary>/);
  assert.match(html, /data-action="win-add"[^>]*>\+ Add a win</);
  assert.match(html, /data-action="menu-win-open" data-id="w\d+"/);
  assert.match(html, /Dec 2026/);
});

test('menuScreen shows no counts', () => {
  const items = [win({ text: 'a', when: null, biggest: true }), win({ text: 'b', when: null }), win({ text: 'c', when: null })];
  assert.ok(!/\d/.test(strip(menuScreen(items, now))), strip(menuScreen(items, now)));
});

test('empty menu shows the start line', () => {
  const html = menuScreen([], now);
  assert.match(html, /Start with three: what are you proud of\?/);
  assert.match(html, /data-action="win-start"/);
  const start = startSheet();
  assert.equal((start.match(/name="start"/g) ?? []).length, 3);
  assert.match(start, /data-action="win-start-save"/);
});

test('winSheet Delete only when saved; project select lists active projects', () => {
  const active = newProject({ name: 'House move' }, now, 'p1');
  const w = editWin(win({ text: 'Booked movers', projectId: 'p1' }), { biggest: true }, now);
  const html = winSheet(w, { projects: [active], saved: true });
  assert.match(html, /data-form="win"/);
  assert.match(html, /<textarea name="text"[^>]*>Booked movers<\/textarea>/);
  assert.match(html, /name="when" value="2026"/);
  assert.match(html, /<input type="checkbox" name="biggest" checked/);
  assert.match(html, /<option value="p1" selected>House move<\/option>/);
  assert.match(html, /data-action="win-save"/);
  assert.match(html, /data-action="win-bin"/);
  assert.doesNotMatch(winSheet(w, { projects: [], saved: false }), /win-bin/);
});

test('promoteButton add vs open', () => {
  assert.match(promoteButton(undefined, { kind: 'task', id: 't1' }), /data-action="win-promote" data-kind="task" data-id="t1"[^>]*>⭐ Add to Winning Menu</);
  const w = win({ text: 'x' });
  assert.match(promoteButton(w, { kind: 'task', id: 't1' }), new RegExp(`data-action="menu-win-open" data-id="${w.id}"[^>]*>⭐ On your Winning Menu<`));
});

test('readWinsSheet lists project wins then biggest', () => {
  const p = newProject({ name: 'House move' }, now, 'p1');
  const html = readWinsSheet({ project: p, wins: [win({ text: 'Movers booked' })], biggest: [win({ text: 'Got the job', biggest: true })] });
  assert.ok(html.indexOf('Movers booked') < html.indexOf('Got the job'));
  assert.match(html, /data-action="close"[^>]*>Back to it</);
  assert.doesNotMatch(html, /menu-win-open|win-bin/);
});

test('biggestBlock is empty with none', () => {
  assert.equal(biggestBlock([]), '');
  assert.match(biggestBlock([win({ text: 'Got the job', biggest: true })]), /⭐ Your biggest wins[\s\S]*Got the job/);
});

test('escapes user text', () => {
  const w = win({ text: '<b>x</b>', note: '<i>n</i>' });
  assert.doesNotMatch(menuScreen([w], now), /<b>x/);
  assert.doesNotMatch(winSheet(w, { projects: [], saved: true }), /<i>n/);
  assert.doesNotMatch(biggestBlock([{ ...w, biggest: true }]), /<b>x/);
});

import { inspire } from '../js/views.js';
import { winsSection, doneTaskSheet, stillWantCard, today } from '../js/views/tasks.js';
import { ideaSheet } from '../js/views/ideas.js';
import { projectPage } from '../js/views/projects.js';
import { rereadSheet } from '../js/views/bank.js';
import { newBank, editBank } from '../js/bank.js';
import { newTask, completeTask } from '../js/tasks.js';
import { newIdea, keepIdea, markIdeaDone } from '../js/ideas.js';
import { editProject } from '../js/projects.js';
import { DEFAULT_CONTEXTS } from '../js/contexts.js';

test('inspire shows the Winning Menu card before Systems', () => {
  const html = inspire([]);
  assert.ok(html.indexOf('menu-open') >= 0 && html.indexOf('menu-open') < html.indexOf('🛠 Systems'));
});

test('Wins header has a Menu link', () => {
  assert.match(winsSection([], '2026-12-07', '2026-12-07'), /data-action="menu-open"[^>]*>Menu</);
});

test('doneTaskSheet shows Add to Winning Menu, or On your Winning Menu when promoted', () => {
  const t = completeTask(newTask({ text: 'Rang the dentist', timeframe: 'today' }, now, 't1'), now);
  assert.match(doneTaskSheet(t), /data-action="win-promote" data-kind="task" data-id="t1"/);
  const w = win({ text: 'Rang the dentist', from: { kind: 'task', id: 't1' } });
  assert.match(doneTaskSheet(t, { existing: w }), /⭐ On your Winning Menu/);
});

test('done idea sheet offers promote, open idea does not', () => {
  const open = keepIdea(newIdea({ text: 'Fix the gate' }, now, 'i1'), now);
  const ctx = (items) => ({ items, contexts: DEFAULT_CONTEXTS, projects: [], now });
  assert.doesNotMatch(ideaSheet(open, ctx([open])), /win-promote/);
  const done = markIdeaDone(open, now);
  assert.match(ideaSheet(done, ctx([done])), /data-action="win-promote" data-kind="idea" data-id="i1"/);
  const w = win({ text: 'Fix the gate', from: { kind: 'idea', id: 'i1' } });
  assert.match(ideaSheet(done, ctx([done, w])), /On your Winning Menu/);
});

test('projectPage: promote only when done; Read my wins only with wins or biggest', () => {
  const p = newProject({ name: 'House move' }, now, 'p1');
  assert.doesNotMatch(projectPage(p, [p], now), /win-promote|win-read/);
  const done = editProject(p, { status: 'done' }, now);
  assert.match(projectPage(done, [done], now), /data-action="win-promote" data-kind="project" data-id="p1"/);
  const w = win({ text: 'Movers booked', projectId: 'p1' });
  assert.match(projectPage(p, [p, w], now), /data-action="win-read" data-id="p1"[^>]*>Read my wins for this</);
  assert.match(projectPage(p, [p, win({ text: 'Got the job', biggest: true })], now), /win-read/);
});

test('rereadSheet puts biggest wins first and keeps More for bank entries', () => {
  const e = editBank(newBank(now, { rand: () => 0 }), { effort: 'kept going' }, now);
  const big = win({ text: 'Got the job', biggest: true });
  const html = rereadSheet([e], { more: true, biggest: [big] });
  assert.ok(html.indexOf('⭐ Your biggest wins') < html.indexOf('kept going'));
  assert.match(html, /bank-more/);
  const alone = rereadSheet([], { more: false, biggest: [big] });
  assert.match(alone, /Got the job/);
  assert.doesNotMatch(alone, /bank-more/);
});

test('stillWantCard shows the reread line with only Biggest wins', () => {
  const stale = newTask({ text: 'ring the dentist', timeframe: 'today' }, new Date(2026, 10, 1, 10), 'st');
  const ctxv = { contexts: DEFAULT_CONTEXTS };
  assert.match(today([stale, win({ text: 'Got the job', biggest: true })], now, ctxv), /Still want this\?[\s\S]*bank-reread/);
  assert.doesNotMatch(today([stale, win({ text: 'small' })], now, ctxv), /bank-reread/);
});

test('menuScreen has a back arrow', () => {
  assert.match(menuScreen([], now), /class="search-back" data-action="menu-close" aria-label="Back"/);
});

test('winSheet keeps a linked project that is no longer active', () => {
  const done = editProject(newProject({ name: 'House move' }, now, 'p9'), { status: 'done' }, now);
  const w = win({ text: 'House move', projectId: 'p9' });
  assert.match(winSheet(w, { projects: [], linked: done, saved: false }), /<option value="p9" selected>House move<\/option>/);
});
