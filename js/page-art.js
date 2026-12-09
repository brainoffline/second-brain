// A small animated picture for each inspiration page, showing its main idea.
// Pure SVG strings; the motion is CSS (styles.css, "page art"), slow and
// gentle, and stops when the device asks for reduced motion.

const HEART = 'M50 86C20 64 4 48 4 28 4 13 16 4 29 4c9 0 17 5 21 13 4-8 12-13 21-13 13 0 25 9 25 24 0 20-16 36-46 58z';

// Pages that came with the app, by id, so devices that added them before
// they had art get it too.
const BY_ID = {
  'inspiration-7-habits': 'habits',
  'inspiration-gtd': 'gtd',
  'inspiration-atomic-habits': 'atomic',
  'inspiration-be-kind': 'kind',
  'inspiration-my-day': 'routine',
};

export const ART_KINDS = ['habits', 'gtd', 'atomic', 'kind', 'routine', 'photo', 'sun'];

export function artFor(page) {
  if (page.card && ART_KINDS.includes(page.card)) return page.card;
  if (BY_ID[page.id]) return BY_ID[page.id];
  if (page.media && page.media.type !== 'audio') return 'photo';
  return 'sun';
}

const r1 = (n) => Math.round(n * 10) / 10;
const svg = (body) => `<svg class="art" viewBox="0 0 200 140" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${body}</svg>`;

// "Be kind": a breathing heart, ripples, little hearts drifting up.
function kind() {
  const floats = [[22, 0, 11, 0.13], [52, 3.5, 13, 0.09], [80, 7, 12, 0.11], [118, 1.8, 14, 0.08], [146, 5.2, 11.5, 0.14], [172, 8.6, 13.5, 0.1]];
  const sparks = [[36, 30, 0], [164, 26, 1.4], [58, 104, 2.6], [150, 96, 0.8], [104, 16, 3.2]];
  return svg(`
    ${sparks.map(([x, y, d]) => `<circle class="a-twinkle" cx="${x}" cy="${y}" r="2.4" fill="#fff" style="--d:${d}s"/>`).join('')}
    <circle class="a-ripple" cx="100" cy="66" r="26" fill="none" stroke="#fff" stroke-width="1.6"/>
    <circle class="a-ripple" cx="100" cy="66" r="26" fill="none" stroke="#fff" stroke-width="1.6" style="--d:2.4s"/>
    <g class="a-breathe"><path transform="translate(76 46) scale(.48)" d="${HEART}" fill="#ff6f91"/></g>
    ${floats.map(([x, d, t, s]) => `<g class="a-rise" style="--d:${d}s;--t:${t}s"><path transform="translate(${x} 142) scale(${s})" d="${HEART}" fill="${s > 0.1 ? 'rgba(255,111,145,.75)' : '#fff'}"/></g>`).join('')}`);
}

// 7 Habits: seven habits orbiting a calm centre; rings pulse inside-out.
function habits() {
  const colours = ['#4c6ef5', '#7950f2', '#be4bdb', '#f06595', '#ff922b', '#fab005', '#20c997'];
  const dots = colours.map((c, i) => {
    const a = (i / 7) * Math.PI * 2 - Math.PI / 2;
    return `<circle cx="${r1(100 + Math.cos(a) * 46)}" cy="${r1(70 + Math.sin(a) * 46)}" r="7" fill="${c}"/>`;
  }).join('');
  return svg(`
    <circle class="a-ripple" cx="100" cy="70" r="18" fill="none" stroke="#fff" stroke-width="1.6"/>
    <circle class="a-ripple" cx="100" cy="70" r="18" fill="none" stroke="#fff" stroke-width="1.6" style="--d:2.4s"/>
    <circle cx="100" cy="70" r="46" fill="none" stroke="rgba(255,255,255,.75)" stroke-width="1.5" stroke-dasharray="2 6"/>
    <g class="a-orbit">${dots}</g>
    <circle class="a-breathe" cx="100" cy="70" r="15" fill="#fff"/>
    <circle class="a-breathe" cx="100" cy="70" r="8" fill="#4c6ef5"/>`);
}

// GTD: a check drawing itself above calm water; a drop falls in.
function gtd() {
  const wave = (y, w, cls, colour) => {
    let d = `M-100 ${y}`;
    for (let x = -100; x < 300; x += 50) d += ` q12.5 -${w} 25 0 t25 0`;
    return `<path class="${cls}" d="${d}" fill="none" stroke="${colour}" stroke-width="3" stroke-linecap="round"/>`;
  };
  return svg(`
    <rect x="0" y="98" width="200" height="42" fill="rgba(255,255,255,.28)"/>
    ${wave(100, 5, 'a-wave', 'rgba(255,255,255,.9)')}
    ${wave(114, 4, 'a-wave a-wave-2', 'rgba(255,255,255,.65)')}
    ${wave(127, 3, 'a-wave a-wave-3', 'rgba(255,255,255,.45)')}
    <g class="a-bob">
      <circle cx="100" cy="52" r="24" fill="#fff"/>
      <path class="a-draw" d="M88 52l8 9 17-18" pathLength="1" fill="none" stroke="#12b886" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
    </g>
    <circle class="a-drop" cx="152" cy="14" r="3.2" fill="#fff"/>
    <ellipse class="a-splash" cx="152" cy="101" rx="10" ry="2.6" fill="none" stroke="#fff" stroke-width="1.5"/>`);
}

// Atomic Habits: small steps growing, each a little taller (1% better).
function atomic() {
  const bars = Array.from({ length: 8 }, (_, i) => {
    const h = r1(9 * 1.3 ** i);
    const x = 34 + i * 17;
    const colour = ['#94d82d', '#74c69d', '#51cf66', '#40c057', '#20c997', '#12b886', '#0ca678', '#099268'][i];
    return `<rect class="a-grow" x="${x}" y="${r1(118 - h)}" width="12" height="${h}" rx="3" fill="${colour}" style="--d:${r1(i * 0.32)}s"/>`;
  }).join('');
  return svg(`
    <line x1="26" y1="118.5" x2="176" y2="118.5" stroke="rgba(255,255,255,.85)" stroke-width="2" stroke-linecap="round"/>
    ${bars}
    <path class="a-twinkle" d="M159 30l2.4 6 6 2.4-6 2.4-2.4 6-2.4-6-6-2.4 6-2.4z" fill="#fff" style="--d:2.4s"/>
    <circle class="a-twinkle" cx="40" cy="34" r="2.4" fill="#fff" style="--d:.8s"/>`);
}

// Anything else: a slow, smiling sun.
function sun() {
  const rays = Array.from({ length: 12 }, (_, i) => {
    const a = (i / 12) * Math.PI * 2;
    const p = (r) => `${r1(100 + Math.cos(a) * r)} ${r1(68 + Math.sin(a) * r)}`;
    return `<path d="M${p(32)}L${p(42)}"/>`;
  }).join('');
  return svg(`
    <g class="a-spin" stroke="#fff" stroke-width="4" stroke-linecap="round">${rays}</g>
    <circle class="a-breathe" cx="100" cy="68" r="24" fill="#ffd43b"/>
    <path d="M90 72q10 9 20 0" fill="none" stroke="#e67700" stroke-width="3" stroke-linecap="round"/>
    <circle cx="92" cy="63" r="2.6" fill="#e67700"/><circle cx="108" cy="63" r="2.6" fill="#e67700"/>
    ${[[30, 0, 12], [60, 4, 14], [150, 2, 13], [176, 6, 11]].map(([x, d, t]) => `<circle class="a-rise" cx="${x}" cy="146" r="4" fill="rgba(255,255,255,.7)" style="--d:${d}s;--t:${t}s"/>`).join('')}`);
}

// My Day: sun, coffee and moon take turns jumping, like ticking off the day.
// Drawn to fit (not cropped) so it reads the same on every screen.
function routine() {
  const hop = (x, d, body) => `<g transform="translate(${x} 78)"><g class="a-hop" style="--d:${d}s">${body}</g></g>`;
  const sun = `<g class="a-spin-self">${Array.from({ length: 8 }, (_, i) => {
    const a = (i / 8) * Math.PI * 2;
    return `<path d="M${r1(Math.cos(a) * 21)} ${r1(Math.sin(a) * 21)}L${r1(Math.cos(a) * 28)} ${r1(Math.sin(a) * 28)}" stroke="#ff922b" stroke-width="4" stroke-linecap="round"/>`;
  }).join('')}</g>
    <circle r="18" fill="#ffd43b"/>
    <rect x="-13" y="-7" width="11" height="7" rx="3" fill="#212529"/><rect x="2" y="-7" width="11" height="7" rx="3" fill="#212529"/>
    <path d="M-2 -4h4" stroke="#212529" stroke-width="2"/>
    <path d="M-7 6q7 7 14 0" fill="none" stroke="#e8590c" stroke-width="2.6" stroke-linecap="round"/>`;
  const cup = `<path d="M-15 -10h26v16a11 11 0 0 1-11 11h-4a11 11 0 0 1-11-11z" fill="#fff"/>
    <path d="M11 -5h4a6 6 0 0 1 0 12h-4" fill="none" stroke="#fff" stroke-width="4"/>
    <circle cx="-7" cy="1" r="2" fill="#212529"/><circle cx="3" cy="1" r="2" fill="#212529"/>
    <path d="M-6 7q4 4 8 0" fill="none" stroke="#e64980" stroke-width="2.2" stroke-linecap="round"/>
    ${[-8, 0, 8].map((x, i) => `<path class="a-steam" style="--d:${i * 0.5}s" d="M${x} -14q-4 -6 0 -12t0 -12" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/>`).join('')}`;
  const moon = `<path d="M8 -20a20 20 0 1 0 12 32a16 16 0 1 1 -12 -32z" fill="#fff3bf"/>
    <path d="M-6 -2q3 3 6 0" fill="none" stroke="#5f3dc4" stroke-width="2.2" stroke-linecap="round"/>
    <text x="12" y="-14" font-size="10" font-weight="800" fill="#5f3dc4" class="a-twinkle" style="--d:.4s">z</text>
    <text x="20" y="-24" font-size="8" font-weight="800" fill="#5f3dc4" class="a-twinkle" style="--d:1.2s">z</text>`;
  const arrow = (x) => `<path d="M${x} 78h22" stroke="rgba(255,255,255,.9)" stroke-width="3" stroke-dasharray="1 6" stroke-linecap="round"/><path d="M${x + 22} 73l6 5-6 5" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`;
  return `<svg class="art art-fit" viewBox="0 0 200 140" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
    ${[[24, 24, 0], [176, 30, 1.2], [100, 18, 2.2], [40, 122, 1.8], [164, 120, 0.6]].map(([x, y, d]) => `<circle class="a-twinkle" cx="${x}" cy="${y}" r="3" fill="#fff" style="--d:${d}s"/>`).join('')}
    ${arrow(56)}${arrow(116)}
    ${hop(36, 0, sun)}${hop(100, 0.6, cup)}${hop(164, 1.2, moon)}
  </svg>`;
}

const ART = { kind, habits, gtd, atomic, routine, sun };

// photoHtml: the page's own picture, for pages sorted in from the Inbox.
export function pageArt(page, photoHtml = '') {
  const kindOf = artFor(page);
  if (kindOf === 'photo') return { kind: kindOf, html: photoHtml || sun() };
  return { kind: kindOf, html: ART[kindOf]() };
}
