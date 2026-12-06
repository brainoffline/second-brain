import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dailyTheme } from '../js/art.js';

const days = Array.from({ length: 30 }, (_, i) => `2026-12-${String(i + 1).padStart(2, '0')}`);

test('the same day always gives the same theme', () => {
  assert.deepEqual(dailyTheme('2026-12-04'), dailyTheme('2026-12-04'));
});

test('a month of days gives real variety', () => {
  const themes = days.map(dailyTheme);
  assert.ok(new Set(themes.map((t) => t.palette.bg)).size >= 6, 'at least 6 palettes');
  assert.ok(new Set(themes.map((t) => t.kinds.join())).size >= 20, 'shape mixes vary from day to day');
  assert.equal(new Set(themes.map((t) => t.svg)).size, 30, 'no two days look identical');
});

test('consecutive days never share a palette', () => {
  for (let i = 1; i < days.length; i += 1) {
    assert.notEqual(dailyTheme(days[i]).palette.bg, dailyTheme(days[i - 1]).palette.bg);
  }
});

test('the theme has a usable palette and safe svg', () => {
  const { palette, svg } = dailyTheme('2026-12-04');
  assert.match(palette.bg, /^#[0-9a-f]{6}$/i);
  assert.match(palette.ink, /^#[0-9a-f]{6}$/i);
  assert.equal(palette.accents.length, 4);
  assert.ok(svg.startsWith('<svg'));
  assert.ok(!svg.includes('<script'));
});

const week = days.slice(0, 7);
const shapeGroups = (svg) => svg.match(/<g class="hero-shape"[^>]*>/g) ?? [];
const seconds = (group, name) => Number(group.match(new RegExp(`--${name}:(-?[\\d.]+)`))[1]);

test('same day gives same svg', () => {
  assert.equal(dailyTheme('2026-12-06').svg, dailyTheme('2026-12-06').svg);
});

test('different days differ', () => {
  assert.notEqual(dailyTheme('2026-12-06').svg, dailyTheme('2026-12-07').svg);
});

test('uses at least 3 shape kinds over a week, from the full set', () => {
  const kinds = new Set(week.flatMap((d) => dailyTheme(d).kinds));
  assert.ok(kinds.size >= 3, `only ${[...kinds]}`);
  const all = new Set(days.flatMap((d) => dailyTheme(d).kinds));
  for (const kind of ['blob', 'ring', 'flower', 'star', 'squiggle', 'circle']) assert.ok(all.has(kind), `never draws a ${kind}`);
});

test('every day has 5 to 8 floating shapes, one per kind listed', () => {
  for (const d of days) {
    const { svg, kinds } = dailyTheme(d);
    const groups = shapeGroups(svg);
    assert.ok(groups.length >= 5 && groups.length <= 8, `${d}: ${groups.length} shapes`);
    assert.equal(groups.length, kinds.length);
  }
});

test('every shape has a duration between 14 and 24 s and a small drift', () => {
  for (const d of days) {
    const groups = shapeGroups(dailyTheme(d).svg);
    assert.ok(groups.length > 0, `${d}: no floating shapes`);
    for (const group of groups) {
      const dur = seconds(group, 'd');
      assert.ok(dur >= 14 && dur <= 24, `${d}: --d ${dur}`);
      assert.ok(seconds(group, 'delay') <= 0, 'starts part-way through, so shapes are staggered');
      assert.ok(Math.abs(seconds(group, 'dx')) <= 4 && Math.abs(seconds(group, 'dy')) <= 4, 'drift stays subtle');
    }
  }
});
