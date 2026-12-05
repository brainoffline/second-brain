import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rotate, outputSize, sourceRect, clampCrop, withMediaFile, orientationSwapped } from '../js/image-edit.js';

const base = Object.freeze({ w: 400, h: 300, turns: 0, crop: null });

test('rotate cw four times is identity', () => {
  const withCrop = { ...base, crop: { x: 10, y: 20, w: 100, h: 50 } };
  let s = withCrop;
  for (let i = 0; i < 4; i += 1) s = rotate(s, 'cw');
  assert.deepEqual(s, withCrop);
});

test('ccw undoes cw', () => {
  const withCrop = { ...base, crop: { x: 10, y: 20, w: 100, h: 50 } };
  assert.deepEqual(rotate(rotate(withCrop, 'cw'), 'ccw'), withCrop);
  assert.deepEqual(rotate(rotate(withCrop, 'ccw'), 'cw'), withCrop);
  assert.equal(rotate(base, 'ccw').turns, 3);
});

test('rotating swaps width and height', () => {
  assert.deepEqual(outputSize(base), { w: 400, h: 300, scale: 1 });
  assert.deepEqual(outputSize(rotate(base, 'cw')), { w: 300, h: 400, scale: 1 });
  assert.deepEqual(outputSize(rotate(rotate(base, 'cw'), 'cw')), { w: 400, h: 300, scale: 1 });
});

test('rotate does not mutate its input', () => {
  const s = { w: 400, h: 300, turns: 0, crop: { x: 1, y: 2, w: 50, h: 60 } };
  const copy = structuredClone(s);
  rotate(s, 'cw');
  assert.deepEqual(s, copy);
});

test('crop survives rotation (maps to same source pixels)', () => {
  const cropped = { ...base, crop: { x: 10, y: 20, w: 100, h: 50 } };
  const before = sourceRect(cropped);
  assert.deepEqual(before, { x: 10, y: 20, w: 100, h: 50 });
  let s = cropped;
  for (let i = 0; i < 3; i += 1) {
    s = rotate(s, 'cw');
    assert.deepEqual(sourceRect(s), before, `after ${i + 1} cw`);
  }
  assert.deepEqual(sourceRect(rotate(cropped, 'ccw')), before);
  // the box itself moves: after cw the displayed frame is 300x400
  assert.deepEqual(rotate(cropped, 'cw').crop, { x: 230, y: 10, w: 50, h: 100 });
});

test('sourceRect after cw + crop', () => {
  // 400x300 source, cw → displayed 300x400. Crop the top-left 30x40 of the display.
  // Top-left of the rotated display is the bottom-left of the source.
  const s = { ...rotate(base, 'cw'), crop: { x: 0, y: 0, w: 30, h: 40 } };
  assert.deepEqual(sourceRect(s), { x: 0, y: 270, w: 40, h: 30 });
  // ccw: top-left of display is top-right of source
  const c = { ...rotate(base, 'ccw'), crop: { x: 0, y: 0, w: 30, h: 40 } };
  assert.deepEqual(sourceRect(c), { x: 360, y: 0, w: 40, h: 30 });
  // half turn: top-left of display is bottom-right of source
  const h = { ...base, turns: 2, crop: { x: 0, y: 0, w: 30, h: 40 } };
  assert.deepEqual(sourceRect(h), { x: 370, y: 260, w: 30, h: 40 });
  // no crop → whole source
  assert.deepEqual(sourceRect(rotate(base, 'cw')), { x: 0, y: 0, w: 400, h: 300 });
  // output is the rotated crop size
  assert.deepEqual(outputSize(s), { w: 30, h: 40, scale: 1 });
});

test('outputSize caps the longest edge at 4096', () => {
  const big = { w: 4000, h: 3000, turns: 0, crop: null };
  assert.deepEqual(outputSize(big), { w: 4000, h: 3000, scale: 1 });
  const huge = { w: 8192, h: 6144, turns: 1, crop: null };
  const out = outputSize(huge);
  assert.equal(out.scale, 0.5);
  assert.deepEqual([out.w, out.h], [3072, 4096]);
  const odd = outputSize({ w: 9000, h: 1000, turns: 0, crop: null });
  assert.ok(Math.max(odd.w, odd.h) <= 4096);
  assert.equal(odd.w, 4096);
  assert.deepEqual(outputSize({ w: 2000, h: 1000, turns: 0, crop: null }, 1000), { w: 1000, h: 500, scale: 0.5 });
});

test('clampCrop keeps the box inside and at least 32px', () => {
  assert.deepEqual(clampCrop({ x: -10, y: -5, w: 50, h: 50 }, 300, 200), { x: 0, y: 0, w: 50, h: 50 });
  assert.deepEqual(clampCrop({ x: 280, y: 190, w: 50, h: 50 }, 300, 200), { x: 250, y: 150, w: 50, h: 50 });
  assert.deepEqual(clampCrop({ x: 10, y: 10, w: 5, h: 2 }, 300, 200), { x: 10, y: 10, w: 32, h: 32 });
  assert.deepEqual(clampCrop({ x: 0, y: 0, w: 900, h: 900 }, 300, 200), { x: 0, y: 0, w: 300, h: 200 });
  assert.deepEqual(clampCrop({ x: 0, y: 0, w: 10, h: 10 }, 20, 20, 32), { x: 0, y: 0, w: 20, h: 20 }, 'frame smaller than min');
  const input = { x: -1, y: -1, w: 1, h: 1 };
  clampCrop(input, 100, 100);
  assert.deepEqual(input, { x: -1, y: -1, w: 1, h: 1 }, 'input not mutated');
});

test('withMediaFile points the item at the new file and stamps updatedAt', () => {
  const item = { id: 'a', kind: 'idea', media: { type: 'photo', file: 'a.jpg' }, updatedAt: '2026-01-01T00:00:00.000Z' };
  const copy = structuredClone(item);
  const next = withMediaFile(item, 'a-xyz.jpg', new Date('2026-12-05T10:00:00Z'));
  assert.deepEqual(next, { ...item, media: { type: 'photo', file: 'a-xyz.jpg' }, updatedAt: '2026-12-05T10:00:00.000Z' });
  assert.deepEqual(item, copy, 'input not mutated');
});

test('withMediaFile refuses when the picture changed underneath (expected file differs)', () => {
  const item = { id: 'a', media: { type: 'photo', file: 'newer.jpg' }, updatedAt: '2026-01-01T00:00:00.000Z' };
  assert.equal(withMediaFile(item, 'edit.jpg', new Date(), 'old.jpg'), null);
  assert.equal(withMediaFile({ id: 'a' }, 'edit.jpg', new Date(), 'old.jpg'), null, 'no media');
  assert.equal(withMediaFile(item, 'edit.jpg', new Date('2026-12-05T10:00:00Z'), 'newer.jpg').media.file, 'edit.jpg');
});

test('orientationSwapped spots a bitmap that ignored EXIF', () => {
  assert.equal(orientationSwapped({ w: 4032, h: 3024 }, { w: 3024, h: 4032 }), true, 'portrait shown, landscape decoded');
  assert.equal(orientationSwapped({ w: 3024, h: 4032 }, { w: 3024, h: 4032 }), false, 'same');
  assert.equal(orientationSwapped({ w: 500, h: 500 }, { w: 500, h: 500 }), false, 'square cannot tell');
  assert.equal(orientationSwapped({ w: 4032, h: 3024 }, { w: 0, h: 0 }), false, 'img not decoded');
});
