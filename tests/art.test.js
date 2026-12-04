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
  assert.ok(new Set(themes.map((t) => t.kind)).size >= 3, 'at least 3 pattern kinds');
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
