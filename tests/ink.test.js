import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as ink from '../js/ink.js';

const line = (id, x1, y1, x2, y2, size = 2) => ({
  id, kind: 'pen', color: '#000', size,
  points: Array.from({ length: 11 }, (_, i) => [x1 + ((x2 - x1) * i) / 10, y1 + ((y2 - y1) * i) / 10, 0.5]),
});

test('rectangle selection picks strokes mostly inside', () => {
  const strokes = [line('a', 10, 10, 50, 10), line('b', 200, 200, 260, 200), line('c', 60, 20, 160, 20)];
  assert.deepEqual(ink.selectInRect(strokes, { x1: 0, y1: 0, x2: 100, y2: 100 }), ['a']);
  assert.deepEqual(ink.selectInRect(strokes, { x1: 100, y1: 100, x2: 0, y2: 0 }), ['a'], 'drag direction does not matter');
});

test('lasso selection uses the drawn shape', () => {
  const strokes = [line('a', 10, 10, 30, 10), line('b', 80, 80, 90, 80)];
  const triangle = [[0, 0], [60, 0], [0, 60]];
  assert.deepEqual(ink.selectInLasso(strokes, triangle), ['a']);
  assert.deepEqual(ink.selectInLasso(strokes, [[0, 0], [1, 1]]), [], 'a line is not a lasso');
});

test('stroke eraser removes whole touched strokes and keeps identity when nothing is hit', () => {
  const strokes = [line('a', 0, 0, 100, 0), line('b', 0, 50, 100, 50)];
  assert.deepEqual(ink.eraseStrokes(strokes, 50, 2, 4).map((s) => s.id), ['b']);
  assert.equal(ink.eraseStrokes(strokes, 50, 25, 4), strokes);
});

test('point eraser splits a stroke in two', () => {
  const strokes = [line('a', 0, 0, 100, 0)];
  const out = ink.erasePoints(strokes, 50, 0, 5);
  assert.equal(out.length, 2);
  assert.ok(out[0].points.every(([x]) => x < 45));
  assert.ok(out[1].points.every(([x]) => x > 55));
  assert.equal(ink.erasePoints(strokes, 50, 40, 5), strokes, 'a miss changes nothing');
});

test('insert space moves only ink below the line', () => {
  const strokes = [line('above', 0, 10, 100, 10), line('below', 0, 100, 100, 100)];
  const out = ink.insertSpace(strokes, 50, 40);
  assert.equal(out[0], strokes[0]);
  assert.equal(out[1].points[0][1], 140);
});

test('removing space never pulls ink above the line', () => {
  const strokes = [line('below', 0, 100, 100, 100, 2)];
  const out = ink.insertSpace(strokes, 50, -500);
  assert.equal(ink.strokeBounds(out[0]).minY, 50);
});

test('move, recolour, remove and clone', () => {
  const strokes = [line('a', 0, 0, 10, 0), line('b', 0, 20, 10, 20)];
  assert.equal(ink.moveStrokes(strokes, ['a'], 5, 5)[0].points[0][0], 5);
  assert.equal(ink.moveStrokes(strokes, ['a'], 5, 5)[1], strokes[1]);
  assert.equal(ink.recolorStrokes(strokes, ['b'], '#f00')[1].color, '#f00');
  assert.deepEqual(ink.removeStrokes(strokes, ['a']).map((s) => s.id), ['b']);
  const copies = ink.cloneStrokes(strokes, 0, 30);
  assert.notEqual(copies[0].id, 'a');
  assert.equal(copies[1].points[0][1], 50);
});

test('history undoes and redoes, and a new edit clears redo', () => {
  const h = ink.createHistory([]);
  const one = [line('a', 0, 0, 1, 1)];
  const two = [...one, line('b', 0, 0, 1, 1)];
  h.push(one); h.push(two);
  assert.equal(h.undo(), one);
  assert.equal(h.undo().length, 0);
  assert.equal(h.canUndo, false);
  assert.equal(h.redo(), one);
  h.push([]);
  assert.equal(h.canRedo, false);
});

test('export frame fits device canvas limits', () => {
  assert.equal(ink.exportFrame([]), null);
  const huge = [line('a', 0, 0, 4000, 12000)];
  const f = ink.exportFrame(huge);
  assert.ok(f.width * f.height * f.scale ** 2 <= 16e6 + 1);
  assert.ok(f.height * f.scale <= 8000);
});

test('export frame keeps an older drawing picture in view', () => {
  const f = ink.exportFrame([], { include: { x: 0, y: 0, width: 300, height: 200 } });
  assert.equal(f.x, 0);
  assert.equal(f.width, 324);
  assert.equal(f.height, 224);
});

test('ink files round-trip and reject other data', () => {
  const strokes = [line('a', 0, 0, 10, 10)];
  const bg = { file: 'old.png', width: 300, height: 200 };
  assert.deepEqual(ink.deserialize(ink.serialize(strokes, bg)), { strokes, background: bg });
  assert.throws(() => ink.deserialize('{"hello":1}'));
});
