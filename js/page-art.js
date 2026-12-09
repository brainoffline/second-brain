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

// My work day: the sun travels from sunrise, over the desk, to sunset and home.
function routine() {
  const sky = 'M20 112Q100 -4 180 112';
  return svg(`
    <path d="${sky}" fill="none" stroke="rgba(255,255,255,.8)" stroke-width="2" stroke-dasharray="3 6"/>
    <line x1="8" y1="112.5" x2="192" y2="112.5" stroke="rgba(255,255,255,.9)" stroke-width="2"/>
    <g transform="translate(20 96)"><path d="M-12 16a12 12 0 0 1 24 0z" fill="#ffd43b"/></g>
    <g transform="translate(100 82)" fill="#fff">
      <rect x="-15" y="0" width="30" height="20" rx="3"/><rect x="-11" y="4" width="22" height="12" rx="1.5" fill="#748ffc"/>
      <rect x="-20" y="22" width="40" height="4" rx="2"/>
    </g>
    <g transform="translate(180 90)" fill="#fff">
      <path d="M-12 22v-12l12-10 12 10v12z"/><rect x="-4" y="12" width="8" height="10" fill="#f08c00"/>
    </g>
    <g class="a-travel" style="offset-path: path('${sky}')"><circle r="9" fill="#ffd43b"/><circle r="13" fill="none" stroke="#fff" stroke-width="1.5" opacity=".7"/></g>`);
}

const ART = { kind, habits, gtd, atomic, routine, sun };

// photoHtml: the page's own picture, for pages sorted in from the Inbox.
export function pageArt(page, photoHtml = '') {
  const kindOf = artFor(page);
  if (kindOf === 'photo') return { kind: kindOf, html: photoHtml || sun() };
  return { kind: kindOf, html: ART[kindOf]() };
}
