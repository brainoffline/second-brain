import { test } from 'node:test';
import assert from 'node:assert/strict';
import { routineSections, renderRoutine } from '../js/page.js';
import { SEED_PAGES, seedPages } from '../js/inspiration-seed.js';
import { artFor } from '../js/page-art.js';

test('the My Day page splits into morning, getting in and finishing, each with steps', () => {
  const page = SEED_PAGES.find((p) => p.id === 'inspiration-my-day');
  assert.equal(artFor(page), 'routine');
  const s = routineSections(page.body);
  assert.deepEqual(s.map((x) => x.title), ['Morning', 'Getting into work', 'Finishing work']);
  assert.ok(s.every((x) => x.steps.length >= 2));
});

test('each section gets a fitting scene; an edited page without headings falls back to plain text', () => {
  const html = renderRoutine('## Morning\n- 💧 water\n## At the desk\n- plan\n## Going home\n- lock up');
  assert.deepEqual([...html.matchAll(/routine-(dawn|desk|dusk)/g)].map((m) => m[1]), ['dawn', 'desk', 'dusk']);
  assert.doesNotMatch(renderRoutine('just a line'), /class="routine"/);
});

test('a do-not step is marked so it can look different', () => {
  assert.match(renderRoutine('## Morning\n- 📵 No scrolling'), /routine-step [^"]*dont/);
});


import { newPage } from '../js/model.js';

test('an unedited first My Day page moves to the new words; an edited one is left alone', () => {
  const now = new Date('2026-12-09T15:00:00Z');
  const old = { ...newPage({ title: 'My work day', body: 'old' }, now, 'inspiration-my-day'), card: 'routine', updatedAt: '2026-01-01T00:00:00.000Z' };
  const [moved] = seedPages([old], now, newPage).filter((p) => p.id === 'inspiration-my-day');
  assert.equal(moved.text, 'My Day');
  assert.match(moved.body, /Second Brain before breakfast/);
  const edited = { ...old, updatedAt: '2026-12-09T14:00:00.000Z' };
  assert.equal(seedPages([edited], now, newPage).filter((p) => p.id === 'inspiration-my-day').length, 0);
});
