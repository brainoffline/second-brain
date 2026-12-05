process.env.TZ = 'Europe/London';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { today, stillWantCard, followUpCard } from '../js/views/tasks.js';
import { bottomNav, header } from '../js/views.js';
import { newTask } from '../js/tasks.js';
import { waitOnExternal } from '../js/waiting.js';
import { placeOnGrid } from '../js/grid.js';
import { DEFAULT_CONTEXTS } from '../js/contexts.js';

const at = (y, mo, d, h = 10, mi = 0) => new Date(y, mo - 1, d, h, mi);
const mk = (id, timeframe, now, extra = {}) => newTask({ text: id, timeframe, ...extra }, now, id);
const cards = (html) => (html.match(/class="card /g) ?? []).length;

test('Today lists today\'s tasks with a done circle, first step and context emoji, and offers Pick one', () => {
  const now = at(2026, 12, 5, 9);
  const items = [
    mk('call', 'today', now, { firstStep: 'find the number', contexts: ['phone'] }),
    mk('later', 'week', now),
  ];
  const html = today(items, now, { contexts: DEFAULT_CONTEXTS });
  assert.match(html, /data-action="task-done" data-id="call"/);
  assert.match(html, /First: find the number/);
  assert.match(html, /📞/);
  assert.doesNotMatch(html, /data-id="later"/);
  assert.match(html, /data-action="pick"/);
  assert.equal(cards(html), 0);
});

test('Today with nothing due says so and has no Pick one', () => {
  const html = today([], at(2026, 12, 5), {});
  assert.match(html, /Nothing for today/);
  assert.doesNotMatch(html, /data-action="pick"/);
});

test('Today shows one card at a time: oldest still-want first, then follow-up, then let-go', () => {
  const now = at(2026, 12, 20);
  const oldest = mk('oldest', 'today', at(2026, 12, 1));
  const newer = mk('newer', 'week', at(2026, 12, 2));
  const waiting = waitOnExternal(mk('waits', 'month', at(2026, 12, 19)), "Sam's reply", at(2026, 12, 10));
  const letGo = placeOnGrid(mk('meh', 'someday', at(2026, 12, 1)), 'drop', at(2026, 12, 1));

  let html = today([newer, oldest, waiting, letGo], now, {});
  assert.equal(cards(html), 1);
  assert.match(html, /data-action="still-want" data-choice="week" data-id="oldest"/);

  html = today([waiting, letGo], now, {});
  assert.equal(cards(html), 1);
  assert.match(html, /data-action="follow-up" data-choice="chase" data-id="waits"/);

  html = today([letGo], now, {});
  assert.equal(cards(html), 1);
  assert.match(html, /data-action="let-go" data-choice="drop" data-id="meh"/);
});

test('still-want offers every timeframe and Done; follow-up offers chase, keep and arrived', () => {
  const now = at(2026, 12, 20);
  const sw = stillWantCard(mk('x', 'today', at(2026, 12, 1)), now);
  for (const c of ['today', 'week', 'month', 'someday', 'done']) assert.match(sw, new RegExp(`data-choice="${c}"`));
  const item = waitOnExternal(mk('y', 'month', now), 'parts', at(2026, 12, 10));
  const fu = followUpCard(item, [item], now);
  for (const c of ['chase', 'keep', 'arrived']) assert.match(fu, new RegExp(`data-action="follow-up" data-choice="${c}"`));
  assert.match(fu, /parts · 10 days/);
});

test('six tabs in order and a search button in the header', () => {
  const nav = bottomNav('today', []);
  const views = [...nav.matchAll(/data-view="(\w+)"/g)].map((m) => m[1]);
  assert.deepEqual(views, ['today', 'inbox', 'tasks', 'ideas', 'inspire', 'music']);
  assert.match(nav, /class="tab active" data-action="nav" data-view="today"/);
  const head = header({ svg: '' }, at(2026, 12, 5), '');
  assert.match(head, /data-action="search-open" aria-label="Search"/);
});

test('no follow-up card for a finished or dropped task', async () => {
  const { completeTask, dropTask } = await import('../js/tasks.js');
  const waiting = waitOnExternal(mk('w', 'someday', at(2026, 12, 1)), 'parts', at(2026, 12, 1));
  const later = at(2026, 12, 20);
  assert.doesNotMatch(today([completeTask(waiting, later)], later, {}), /data-action="follow-up"/);
  assert.doesNotMatch(today([dropTask(waiting, later)], later, {}), /data-action="follow-up"/);
});
