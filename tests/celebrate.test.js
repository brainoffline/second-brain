import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickNext } from '../js/celebrate/bag.js';

const mk = (n, rare = false, p = rare ? 'r' : 'c') => Array.from({ length: n }, (_, i) => ({ id: `${p}${i}`, ...(rare ? { rare: true } : {}) }));

test('never repeats within the last 10', () => {
  const anims = [...mk(30), ...mk(3, true)];
  const history = [];
  for (let i = 0; i < 2000; i++) {
    const id = pickNext(anims, history, Math.random).id;
    assert.ok(!history.slice(-10).includes(id), `repeat of ${id} at ${i}`);
    history.push(id);
  }
});

test('rare ones are about 1 in 25', () => {
  const anims = [...mk(30), ...mk(3, true)];
  const history = [];
  let rare = 0;
  const N = 100000;
  for (let i = 0; i < N; i++) {
    const a = pickNext(anims, history, Math.random);
    if (a.rare) rare++;
    history.push(a.id);
    if (history.length > 20) history.shift();
  }
  const share = rare / N;
  assert.ok(share > 0.02 && share < 0.06, `rare share ${share}`);
});

test('works with fewer than 11 animations', () => {
  for (const n of [1, 2, 3, 5, 10]) {
    const anims = mk(n);
    const history = [];
    for (let i = 0; i < 200; i++) {
      const a = pickNext(anims, history, Math.random);
      assert.ok(anims.includes(a));
      if (n > 1) assert.notEqual(a.id, history[history.length - 1]);
      history.push(a.id);
    }
  }
});
