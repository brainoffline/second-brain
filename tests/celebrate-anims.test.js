import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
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

// Static check: no animation declared on a cel-<id>-* rule may run past the 1150 ms stage.
// Skipped on purpose: declarations using var() (duration set at runtime) and `infinite`
// loops (decorative, removed with the element by the stage timer).
test('css animations on registered celebrations end within 1150 ms', () => {
  const css = readFileSync(new URL('../styles.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const ms = (t) => (t.endsWith('ms') ? parseFloat(t) : parseFloat(t) * 1000);
  const bad = [];
  let checked = 0;
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const sel = m[1].trim();
    if (!anims.some((a) => sel.includes(`.cel-${a.id}-`))) continue;
    for (const d of m[2].matchAll(/animation\s*:\s*([^;]+);/g)) {
      if (/var\(|infinite/.test(d[1])) continue;
      for (const part of d[1].split(/,(?![^(]*\))/)) {
        const times = part.match(/(?<![\w.-])\d*\.?\d+m?s\b/g) || [];
        if (!times.length) continue;
        const count = (part.match(/(?<![\w.%-])\d+(?![\w.%-]|ms|s\b)/g) || []).map(Number)[0] || 1;
        const total = ms(times[0]) * count + (times[1] ? ms(times[1]) : 0);
        checked++;
        if (total > 1150) bad.push(`${sel}: ${part.trim()} = ${total}ms`);
      }
    }
  }
  assert.ok(checked > 20, `checked ${checked} declarations`);
  assert.deepEqual(bad, []);
});

test('celebrations 23-33 are registered; rare only rabbit, unicorn, whale', () => {
  for (const id of ['fish', 'disco', 'puzzle', 'gift', 'kite', 'snow-globe', 'slot', 'wave']) {
    const a = anims.find((x) => x.id === id);
    assert.ok(a, id);
    assert.ok(!a.rare, `${id} is not rare`);
  }
  for (const id of ['rabbit', 'unicorn', 'whale']) {
    assert.equal(anims.find((x) => x.id === id)?.rare, true, `${id} is rare`);
  }
});

test('registry has exactly 30 common and 3 rare animations', () => {
  assert.equal(anims.filter((a) => !a.rare).length, 30);
  assert.equal(anims.filter((a) => a.rare).length, 3);
});
