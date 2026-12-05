import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dropTarget, moved } from '../js/views/grid-drag.js';

const rects = {
  do: { left: 0, top: 0, right: 100, bottom: 100 },
  plan: { left: 100, top: 0, right: 200, bottom: 100 },
  tray: { left: 0, top: 200, right: 200, bottom: 260 },
};

test('dropTarget finds the square or tray under the point', () => {
  assert.equal(dropTarget({ x: 10, y: 10 }, rects), 'do');
  assert.equal(dropTarget({ x: 150, y: 50 }, rects), 'plan');
  assert.equal(dropTarget({ x: 20, y: 230 }, rects), 'tray');
});

test('dropTarget is null outside every rect, and a shared edge belongs to the right/lower rect', () => {
  assert.equal(dropTarget({ x: 10, y: 150 }, rects), null);
  assert.equal(dropTarget({ x: 300, y: 10 }, rects), null);
  assert.equal(dropTarget({ x: 99.9, y: 10 }, rects), 'do');
  assert.equal(dropTarget({ x: 100, y: 10 }, rects), 'plan');
});

test('moved is true only beyond the 6 px threshold', () => {
  assert.equal(moved({ x: 0, y: 0 }, { x: 4, y: 4 }), false);
  assert.equal(moved({ x: 0, y: 0 }, { x: 6, y: 1 }), true);
  assert.equal(moved({ x: 0, y: 0 }, { x: 0, y: -7 }), true);
});
