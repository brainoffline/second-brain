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
  assert.doesNotMatch(html, /data-action="pick"/, 'no Pick one on Today');
  assert.doesNotMatch(html, /now-card/, 'no Now card on Today');
  assert.equal(cards(html), 0);
});

test('Today with nothing due says so and has no Pick one', () => {
  const html = today([], at(2026, 12, 5), {});
  assert.match(html, /Nothing planned for today/);
  assert.match(html, /data-action="nav" data-view="tasks"/);
  assert.doesNotMatch(html, /data-action="pick"/);
});

test('Today shows one card at a time: oldest still-want first, then follow-up, then let-go', () => {
  const now = at(2026, 12, 20);
  const oldest = mk('oldest', 'today', at(2026, 12, 1));
  const newer = mk('newer', 'week', at(2026, 12, 2));
  const waiting = waitOnExternal(mk('waits', 'month', at(2026, 12, 19)), "Sam's reply", at(2026, 12, 10));
  const letGo = placeOnGrid(mk('meh', 'someday', at(2026, 12, 1)), 'drop', at(2026, 12, 1));

  // A carried-over today task asks in its row; the card is for the rest.
  let html = today([newer, oldest, waiting, letGo], now, {});
  assert.equal(cards(html), 1);
  assert.match(html, /data-action="still-want" data-choice="today" data-id="oldest"/);
  assert.match(html, /data-action="still-want" data-choice="week" data-id="newer"/);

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

test('four tabs with + in the middle, and a search button in the header', () => {
  const nav = bottomNav('today', []);
  const views = [...nav.matchAll(/data-view="(\w+)"/g)].map((m) => m[1]);
  assert.deepEqual(views, ['today', 'lists', 'me', 'more']);
  assert.match(nav, /data-view="lists"[\s\S]*class="tab-add" data-action="compose-open"[\s\S]*data-view="me"/);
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

test('navSlide: the pill slides from the last tab to the new one, and stays put on re-renders', async () => {
  const { navSlide } = await import('../js/views.js');
  const first = navSlide(null, 'today', 1000);
  assert.equal(first.from, 0);
  assert.equal(first.to, 0);
  const moved = navSlide(first, 'ideas', 5000);
  assert.deepEqual(moved, { from: 0, to: 1, at: 5000 }, 'Ideas lives under Lists');
  assert.equal(navSlide(moved, 'ideas', 5100), moved, 'a re-render keeps the same slide, so it never restarts');
  assert.equal(navSlide(moved, 'inbox', 5200), moved, 'moving within Lists keeps the pill where it is');
  assert.deepEqual(first, { from: 0, to: 0, at: first.at }, 'the old slide is not changed');
  const away = navSlide(moved, 'search', 6000);
  assert.equal(away.to, -1, 'no tab for Search');
  assert.deepEqual(navSlide(away, 'music', 7000), { from: 4, to: 4, at: 7000 }, 'coming back from a page with no tab: the pill pops in, no slide');
  assert.equal(navSlide(null, 'patterns', 0).to, 3, 'Patterns lives under Me');
});

test('bottomNav carries the slide so the pill picks up where it was', () => {
  const nav = bottomNav('me', [], { slide: { from: 0, to: 3, at: 5000 }, nowMs: 5120 });
  assert.match(nav, /class="tab-pill"/);
  assert.match(nav, /--from:0;--to:3;--nav-t:120ms/);
  const settled = bottomNav('me', [], { slide: { from: 0, to: 3, at: 0 }, nowMs: 60_000 });
  assert.match(settled, /--nav-t:1000ms/, 'the elapsed time is capped once the slide is over');
  assert.doesNotMatch(bottomNav('search', [], { slide: { from: 3, to: -1, at: 0 }, nowMs: 10 }), /tab-pill/);
  assert.match(bottomNav('today', []), /class="tab-pill"/, 'works without a slide');
});

test('the loading line sits inside the header', () => {
  const html = header({ svg: '' }, at(2026, 12, 5), '', { syncing: true });
  const hero = html.slice(html.indexOf('<header'), html.indexOf('</header>'));
  assert.match(hero, /class="sync-line"/);
});
