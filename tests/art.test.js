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

const MOTIONS = ['bounce', 'wiggle', 'spin', 'breathe', 'hop'];
const motionOf = (group) => group.match(/data-motion="(\w+)"/)?.[1];

test('every shape has a lively 3–6 s cycle, staggered', () => {
  for (const d of days) {
    const groups = shapeGroups(dailyTheme(d).svg);
    assert.ok(groups.length > 0, `${d}: no floating shapes`);
    for (const group of groups) {
      const dur = seconds(group, 'd');
      assert.ok(dur >= 3 && dur <= 6, `${d}: --d ${dur}`);
      assert.ok(seconds(group, 'delay') <= 0, 'starts part-way through, so shapes are staggered');
      assert.ok(seconds(group, 'delay') > -dur, 'never more than one cycle in');
    }
  }
});

test('every shape gets a playful motion type from the day seed', () => {
  for (const d of days) {
    const groups = shapeGroups(dailyTheme(d).svg);
    for (const group of groups) assert.ok(MOTIONS.includes(motionOf(group)), `${d}: ${group}`);
    assert.ok(new Set(groups.map(motionOf)).size >= 2, `${d}: one motion for every shape`);
  }
  const all = new Set(days.flatMap((d) => shapeGroups(dailyTheme(d).svg).map(motionOf)));
  assert.deepEqual([...all].sort(), [...MOTIONS].sort(), 'every motion shows up over a month');
  assert.deepEqual(dailyTheme('2026-12-06').motions, dailyTheme('2026-12-06').motions);
});

test('motion sizes stay happy, not frantic', () => {
  for (const d of days) {
    for (const group of shapeGroups(dailyTheme(d).svg)) {
      const amp = seconds(group, 'amp');
      assert.ok(amp >= 3 && amp <= 10, `${d}: --amp ${amp}`);
    }
  }
});

// How far each motion reaches at its peak (viewBox units; a shape reaches 1.12 r from its centre).
function peak({ motion, x, y, r, amp }) {
  const e = 1.12 * r;
  if (motion === 'bounce') return { top: y - 1.05 * e - 1.6 * amp, right: x + 1.1 * e, bottom: y + e, left: x - 1.1 * e };
  if (motion === 'hop') return { top: y - e - 1.2 * amp, right: x + e + 1.6 * amp, bottom: y + 1.08 * e, left: x - e };
  if (motion === 'breathe') { const k = e * (1 + 0.03 * amp * 1.35); return { top: y - k, right: x + k, bottom: y + k, left: x - k }; }
  return { top: y - e, right: x + e, bottom: y + e, left: x - e }; // spin and wiggle only turn
}

test('no shape moves past the edge of the picture at the peak of its motion', () => {
  const at = Array.from({ length: 120 }, (_, i) => new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10));
  for (const d of at) {
    const { layout } = dailyTheme(d);
    for (const s of layout) {
      const rest = peak({ ...s, motion: 'spin', amp: 0 });
      assert.ok(rest.top >= 0 && rest.right <= 320 && rest.bottom <= 96, `${d}: a shape's turning circle is inside the picture`);
      const p = peak(s);
      // A move may only reach past an edge the shape already reaches at rest.
      assert.ok(p.top >= Math.min(0, rest.top) - 0.01, `${d} ${s.motion} top ${p.top}`);
      assert.ok(p.right <= Math.max(320, rest.right) + 0.01, `${d} ${s.motion} right ${p.right}`);
      assert.ok(p.bottom <= Math.max(96, rest.bottom) + 0.01, `${d} ${s.motion} bottom ${p.bottom}`);
    }
  }
});
