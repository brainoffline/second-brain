import { test } from 'node:test';
import assert from 'node:assert/strict';
import { routineSections, renderRoutine } from '../js/page.js';
import { SEED_PAGES } from '../js/inspiration-seed.js';
import { artFor } from '../js/page-art.js';

test('the work-day page splits into morning, getting in and finishing, each with steps', () => {
  const page = SEED_PAGES.find((p) => p.id === 'inspiration-my-day');
  assert.equal(artFor(page), 'routine');
  const s = routineSections(page.body);
  assert.deepEqual(s.map((x) => x.title), ['Morning', 'Getting into work', 'Finishing work']);
  assert.ok(s.every((x) => x.steps.length >= 3));
});

test('each section gets a fitting scene; an edited page without headings falls back to plain text', () => {
  const html = renderRoutine('## Morning\n- 💧 water\n## At the desk\n- plan\n## Going home\n- lock up');
  assert.deepEqual([...html.matchAll(/routine-(dawn|desk|dusk)/g)].map((m) => m[1]), ['dawn', 'desk', 'dusk']);
  assert.doesNotMatch(renderRoutine('just a line'), /class="routine"/);
});
