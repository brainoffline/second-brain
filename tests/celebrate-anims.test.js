import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import anims from '../js/celebrate/anims/index.js';

const RARE_ALLOWED = new Set(['rabbit', 'unicorn', 'whale']);

test('registry entries have unique ids matching their file names', () => {
  const ids = anims.map((a) => a.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const id of ids) {
    assert.equal(typeof id, 'string');
    assert.ok(id.length > 0);
    assert.ok(existsSync(new URL(`../js/celebrate/anims/${id}.js`, import.meta.url)), `${id}.js exists`);
  }
});

test('every animation has a play function', () => {
  for (const a of anims) assert.equal(typeof a.play, 'function', a.id);
});

test('rare is only set on rabbit, unicorn and whale', () => {
  for (const a of anims) {
    if (a.rare) assert.ok(RARE_ALLOWED.has(a.id), `${a.id} must not be rare`);
  }
});

test('registry does not include the reduced-motion fade', () => {
  assert.ok(!anims.some((a) => a.id === '_fade'));
});

test('celebrations 1-11 are registered', () => {
  const want = ['fling', 'confetti', 'fireworks', 'basketball', 'paper-plane', 'balloon',
    'rocket', 'flower', 'tree', 'bubbles', 'butterfly'];
  for (const id of want) assert.ok(anims.some((a) => a.id === id), id);
});

test('celebrations 12-22 are registered and common', () => {
  const want = ['shooting-star', 'rainbow', 'pinball', 'bowling', 'golf', 'dominoes',
    'stamp', 'origami', 'popcorn', 'paint', 'dandelion'];
  for (const id of want) {
    const a = anims.find((x) => x.id === id);
    assert.ok(a, id);
    assert.ok(!a.rare, `${id} is not rare`);
  }
});
