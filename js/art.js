// A different colour palette and generated header picture for every day.
// Deterministic: the same day string always gives the same result.

const PALETTES = [
  { bg: '#cecbf6', ink: '#26215c', accents: ['#f0997b', '#5dcaa5', '#fac775', '#ed93b1'] },
  { bg: '#9fe1cb', ink: '#04342c', accents: ['#fac775', '#f4c0d1', '#85b7eb', '#f0997b'] },
  { bg: '#f5c4b3', ink: '#4a1b0c', accents: ['#7f77dd', '#5dcaa5', '#fac775', '#85b7eb'] },
  { bg: '#b5d4f4', ink: '#042c53', accents: ['#ed93b1', '#fac775', '#5dcaa5', '#afa9ec'] },
  { bg: '#fac775', ink: '#412402', accents: ['#d4537e', '#378add', '#1d9e75', '#7f77dd'] },
  { bg: '#f4c0d1', ink: '#4b1528', accents: ['#5dcaa5', '#fac775', '#85b7eb', '#afa9ec'] },
  { bg: '#c0dd97', ink: '#173404', accents: ['#f0997b', '#afa9ec', '#fac775', '#ed93b1'] },
  { bg: '#ffe08a', ink: '#3a2a00', accents: ['#f0997b', '#5dcaa5', '#afa9ec', '#85b7eb'] },
];

// Shape kinds a day can draw. Repeats make the simple ones a little more common.
const KINDS = ['circle', 'circle', 'ring', 'blob', 'blob', 'flower', 'star', 'squiggle'];
const W = 320;
const H = 96;

function hash(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function dayNumber(dayString) {
  const [y, m, d] = dayString.split('-').map(Number);
  return Math.floor(Date.UTC(y, m - 1, d) / 86400000);
}

const r1 = (n) => Math.round(n * 10) / 10;

const pick = (rng, list) => list[Math.floor(rng() * list.length)];

// A soft closed curve through points around the centre (Catmull-Rom as cubic Béziers).
function blobPath(rng, r) {
  const n = 6;
  const pts = Array.from({ length: n }, (_, i) => {
    const a = (Math.PI * 2 * i) / n;
    const k = r * (0.75 + rng() * 0.35);
    return [Math.cos(a) * k, Math.sin(a) * k];
  });
  const at = (i) => pts[(i + n) % n];
  let d = `M${r1(pts[0][0])} ${r1(pts[0][1])}`;
  for (let i = 0; i < n; i += 1) {
    const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += `C${r1(c1[0])} ${r1(c1[1])} ${r1(c2[0])} ${r1(c2[1])} ${r1(p2[0])} ${r1(p2[1])}`;
  }
  return `${d}Z`;
}

// Each shape is drawn around (0, 0); the caller moves it into place.
const DRAW = {
  circle: (rng, r, c) => `<circle r="${r1(r * 0.8)}" fill="${c}"/>`,
  ring: (rng, r, c) => `<circle r="${r1(r * 0.75)}" fill="none" stroke="${c}" stroke-width="${r1(r * 0.3)}"/>`,
  blob: (rng, r, c) => `<path d="${blobPath(rng, r)}" fill="${c}"/>`,
  flower(rng, r, c, centre) {
    const n = 5 + Math.floor(rng() * 2);
    const petals = Array.from({ length: n }, (_, i) =>
      `<ellipse cy="${r1(-r * 0.5)}" rx="${r1(r * 0.3)}" ry="${r1(r * 0.5)}" transform="rotate(${Math.round((360 * i) / n)})"/>`).join('');
    return `<g fill="${c}">${petals}</g><circle r="${r1(r * 0.28)}" fill="${centre}"/>`;
  },
  star(rng, r, c) {
    const points = 4 + Math.floor(rng() * 2);
    const inner = 0.42 + rng() * 0.1;
    const xy = Array.from({ length: points * 2 }, (_, i) => {
      const a = (Math.PI * i) / points - Math.PI / 2;
      const k = r * (i % 2 ? inner : 0.95);
      return `${r1(Math.cos(a) * k)},${r1(Math.sin(a) * k)}`;
    }).join(' ');
    return `<polygon points="${xy}" fill="${c}" stroke="${c}" stroke-width="3" stroke-linejoin="round"/>`;
  },
  squiggle(rng, r, c) {
    const waves = 3;
    const step = (r * 2) / (waves * 2);
    const amp = r * (0.25 + rng() * 0.15);
    let d = `M${r1(-r)} 0`;
    for (let i = 0; i < waves * 2; i += 1) {
      d += `Q${r1(-r + step * (i + 0.5))} ${r1(i % 2 ? amp : -amp)} ${r1(-r + step * (i + 1))} 0`;
    }
    return `<path d="${d}" fill="none" stroke="${c}" stroke-width="${r1(Math.max(4, r * 0.22))}" stroke-linecap="round"/>`;
  },
};

// Each shape gets its own playful motion, picked from the day seed. Cycles are
// 3–6 s with springy easing (in styles.css); --amp sizes the move (px for bounce
// and hop, 2° per unit for wiggle, 3% growth per unit for breathe). Each shape starts
// part-way through its cycle, so they never move in step.
export const MOTIONS = Object.freeze(['bounce', 'wiggle', 'spin', 'breathe', 'hop']);

// The largest --amp a motion can use for a shape at (x, y) reaching `e` from its
// centre, so its peak stays inside the picture (keep in step with the keyframes
// in styles.css). Spin and wiggle only turn, so they never reach further.
export function motionRoom(kind, x, y, e) {
  const room = (v) => Math.max(0, v);
  // The landing squash widens a bounce (×1.1) and flattens a hop (×1.08) whatever the size.
  if (kind === 'bounce') return x + 1.1 * e > W ? 0 : room((y - 1.05 * e) / 1.6);
  if (kind === 'hop') return y + 1.08 * e > H ? 0 : room(Math.min((y - e) / 1.2, (W - x - e) / 1.6));
  if (kind === 'breathe') return room(((Math.min(y, H - y, W - x) / e) - 1) / (0.03 * 1.35));
  return Infinity;
}

function motion(rng, i, first, x, y, r) {
  // Rotate through the list from a seeded start so a day always mixes a few.
  let kind = MOTIONS[(first + i + (rng() < 0.3 ? 2 : 0)) % MOTIONS.length];
  const d = r1(3 + rng() * 3);
  const delay = r1(-rng() * d * 0.95);
  const want = 3 + rng() * 7;
  // Near an edge: a smaller move; with no room for a lively one, a wiggle instead.
  const fit = Math.floor(motionRoom(kind, x, y, 1.12 * r) * 10) / 10;
  if (fit < 3) kind = 'wiggle';
  const amp = kind === 'wiggle' ? r1(want) : Math.min(r1(want), fit);
  return { kind, amp, style: `--d:${d}s;--delay:${delay}s;--amp:${amp}` };
}

function floatingShapes(rng, colours) {
  const count = 5 + Math.floor(rng() * 4);
  // A jittered two-row zigzag over the right of the picture: the part a phone shows.
  const left = 192;
  const cols = Math.ceil(count / 2);
  const span = (W - 6 - left) / cols;
  const kinds = [];
  const motions = [];
  const layout = [];
  const first = Math.floor(rng() * MOTIONS.length);
  const shapes = Array.from({ length: count }, (_, i) => {
    const kind = pick(rng, KINDS);
    kinds.push(kind);
    const r = 8 + rng() * 9;
    const col = Math.floor(i / 2);
    const row = i % 2;
    // Kept so the whole turning circle (1.12 r) is inside the picture: a spin or wiggle never clips.
    const e = 1.12 * r;
    const x = r1(Math.min(W - e - 1, left + span * (col + 0.5 + (row ? 0.25 : -0.15)) + (rng() - 0.5) * span * 0.3));
    const y = r1(Math.min(H - e - 1, Math.max(e + 1, (row ? 64 : 26) + (rng() - 0.5) * 16)));
    const turn = Math.round(rng() * 360);
    const colour = colours[(i + Math.floor(rng() * 2)) % colours.length];
    const centre = colours[(colours.indexOf(colour) + 2) % colours.length];
    const body = DRAW[kind](rng, r, colour, centre);
    const m = motion(rng, i, first, x, y, r);
    motions.push(m.kind);
    layout.push({ motion: m.kind, x, y, r, amp: m.amp });
    return `<g class="hero-shape" data-kind="${kind}" data-motion="${m.kind}" style="${m.style}"><g transform="translate(${x} ${y}) rotate(${turn})">${body}</g></g>`;
  });
  return { kinds, motions, layout, shapes: shapes.join('') };
}

export function dailyTheme(dayString) {
  const rng = mulberry32(hash(dayString));
  const palette = PALETTES[(dayNumber(dayString) * 3) % PALETTES.length];
  const { kinds, motions, layout, shapes } = floatingShapes(rng, palette.accents);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMaxYMid slice" aria-hidden="true">${shapes}</svg>`;
  return { palette: { ...palette, accents: [...palette.accents] }, kinds, motions, layout, svg };
}
