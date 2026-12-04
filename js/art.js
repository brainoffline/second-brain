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

const KINDS = ['circles', 'blobs', 'stripes', 'confetti'];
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

const DRAW = {
  circles(rng, colours) {
    return Array.from({ length: 7 }, (_, i) => {
      const cx = r1(W * 0.35 + rng() * W * 0.65);
      const cy = r1(rng() * H);
      const r = r1(8 + rng() * 30);
      return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${colours[i % 4]}"/>`;
    }).join('');
  },
  blobs(rng, colours) {
    return Array.from({ length: 4 }, (_, i) => {
      const cx = r1(W * 0.4 + rng() * W * 0.55);
      const cy = r1(H * 0.2 + rng() * H * 0.6);
      const rx = r1(22 + rng() * 34);
      const ry = r1(16 + rng() * 26);
      const rot = Math.round(rng() * 180);
      return `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="${colours[i]}" transform="rotate(${rot} ${cx} ${cy})"/>`;
    }).join('');
  },
  stripes(rng, colours) {
    const tilt = Math.round(-30 + rng() * 60);
    const start = W * 0.45;
    return Array.from({ length: 6 }, (_, i) => {
      const x = r1(start + i * 30 + rng() * 8);
      const w = r1(10 + rng() * 14);
      return `<rect x="${x}" y="-40" width="${w}" height="${H + 80}" rx="${r1(w / 2)}" fill="${colours[i % 4]}" transform="rotate(${tilt} ${x} ${H / 2})"/>`;
    }).join('');
  },
  confetti(rng, colours) {
    return Array.from({ length: 22 }, (_, i) => {
      const x = r1(W * 0.3 + rng() * W * 0.7);
      const y = r1(rng() * H);
      const s = r1(6 + rng() * 12);
      const rot = Math.round(rng() * 90);
      return i % 3 === 0
        ? `<circle cx="${x}" cy="${y}" r="${r1(s / 2)}" fill="${colours[i % 4]}"/>`
        : `<rect x="${x}" y="${y}" width="${s}" height="${s}" rx="3" fill="${colours[i % 4]}" transform="rotate(${rot} ${x} ${y})"/>`;
    }).join('');
  },
};

export function dailyTheme(dayString) {
  const rng = mulberry32(hash(dayString));
  const palette = PALETTES[(dayNumber(dayString) * 3) % PALETTES.length];
  const kind = KINDS[Math.floor(rng() * KINDS.length)];
  const shapes = DRAW[kind](rng, palette.accents);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMaxYMid slice" aria-hidden="true">${shapes}</svg>`;
  return { palette: { ...palette, accents: [...palette.accents] }, kind, svg };
}
