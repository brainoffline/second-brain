// A small animated picture for each inspiration page, showing its main idea.
// Pure SVG strings; the motion is CSS (styles.css, "page art"), and stops when the device asks for reduced motion.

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

// The My Day world: ink outlines, a sun in sunglasses, grass and flowers.
// Shared by the banner (routine) and the stage pictures (stageArt).
const INK = '#1c1530';
const GRASS = '#0ca678';
const at = (x, y, body, flip = '') => `<g transform="translate(${x} ${y})${flip}">${body}</g>`;
const flower = (x, y, c) => `<path d="M${x} ${y}v7" stroke="#087f5b" stroke-width="2" stroke-linecap="round"/><circle cx="${x}" cy="${y}" r="3.4" fill="${c}"/><circle cx="${x}" cy="${y}" r="1.4" fill="#fff"/>`;
const SUN_RAYS = `<g class="rt-rays" stroke="#ff922b" stroke-width="5" stroke-linecap="round">${Array.from({ length: 10 }, (_, i) => {
  const a = (i / 10) * Math.PI * 2;
  return `<path d="M${r1(Math.cos(a) * 25)} ${r1(Math.sin(a) * 25)}L${r1(Math.cos(a) * 31)} ${r1(Math.sin(a) * 31)}"/>`;
}).join('')}</g>`;
// mouth: drawn over the smile, under the sunglasses.
const sunHead = (mouth = '') => `<circle r="20" fill="#ffd43b" stroke="${INK}" stroke-width="2.5"/>
    <circle cx="-13" cy="6" r="3.2" fill="#ff8787" opacity=".8"/><circle cx="13" cy="6" r="3.2" fill="#ff8787" opacity=".8"/>
    <path d="M-7 7q7 7 14 0" fill="none" stroke="${INK}" stroke-width="2.5" stroke-linecap="round"/>
    ${mouth}
    <path d="M-16 -8h32" stroke="${INK}" stroke-width="2.5"/>
    <rect x="-15" y="-9" width="13" height="9" rx="4" fill="${INK}"/><rect x="2" y="-9" width="13" height="9" rx="4" fill="${INK}"/>
    <path d="M-12 -6l3 -1M5 -6l3 -1" stroke="#fff" stroke-width="1.6" stroke-linecap="round"/>`;

// The rocket, standing on 0,0; its flame is added by whoever flies it.
const ROCKET = `<path d="M-8 -16L-17 -1L-8 -5z" fill="#ff6b6b" stroke="${INK}" stroke-width="2.5" stroke-linejoin="round"/>
      <path d="M8 -16L17 -1L8 -5z" fill="#ff6b6b" stroke="${INK}" stroke-width="2.5" stroke-linejoin="round"/>
      <path d="M0 -44C10 -36 11 -18 8 -4H-8C-11 -18 -10 -36 0 -44z" fill="#fff" stroke="${INK}" stroke-width="2.5" stroke-linejoin="round"/>
      <path d="M0 -44C4.5 -40.5 7 -36 8.4 -32H-8.4C-7 -36 -4.5 -40.5 0 -44z" fill="#ff6b6b" stroke="${INK}" stroke-width="2.5" stroke-linejoin="round"/>
      <circle cx="0" cy="-21" r="6.5" fill="#74c0fc" stroke="${INK}" stroke-width="2.5"/>
      <circle cx="-2.4" cy="-22" r="1.3" fill="${INK}"/><circle cx="2.4" cy="-22" r="1.3" fill="${INK}"/>
      <path d="M-2.2 -19q2.2 2.4 4.4 0" fill="none" stroke="${INK}" stroke-width="1.5" stroke-linecap="round"/>`;
const FLAME = `<path d="M-6 0Q0 20 6 0z" fill="#ff922b" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/><path d="M-2.5 1Q0 9 2.5 1z" fill="#ffe066"/>`;

// The moon in its nightcap, rocking and snoring.
const MOON = `<g class="rt-rock">
      <path d="M9 -23a23 23 0 1 0 14 37a18.5 18.5 0 1 1 -14 -37z" fill="#fff3bf" stroke="${INK}" stroke-width="2.5" stroke-linejoin="round"/>
      <path d="M-13 -3q3.5 3.5 7 0" fill="none" stroke="${INK}" stroke-width="2.5" stroke-linecap="round"/>
      <circle cx="-14" cy="5" r="2.8" fill="#ffa8a8"/>
      ${at(-6, 8, `<ellipse class="rt-snore" rx="2.6" ry="3" fill="${INK}"/>`)}
      <path d="M-13 -17L8 -25L-11 -39z" fill="#ff6b6b" stroke="${INK}" stroke-width="2.5" stroke-linejoin="round"/>
      <path d="M-13 -17L8 -25" stroke="${INK}" stroke-width="8.5" stroke-linecap="round"/><path d="M-13 -17L8 -25" stroke="#fff" stroke-width="4.5" stroke-linecap="round"/>
      <circle cx="-11" cy="-39" r="4" fill="#fff" stroke="${INK}" stroke-width="2"/>
    </g>`;

// My Day: one day, left to right. A sun in sunglasses pops up over the hill,
// yawns and stretches; a coffee cup dances; the moon snores in a nightcap.
// Every moving part is a <g> placed with translate() holding a <g> that CSS
// animates, so each turns and scales about its own 0,0.
// The middle band (y 30 to 108) holds the cast: the wide banner crops to it,
// the square-ish card shows the extra sky and grass.
function routine() {
  const arm = `<g class="rt-arm"><path d="M0 0L10 7" stroke="${INK}" stroke-width="3" stroke-linecap="round"/><circle cx="11" cy="8" r="3" fill="#ffd43b" stroke="${INK}" stroke-width="2"/></g>`;
  const sun = at(38, 60, `<g class="rt-sun">
    ${SUN_RAYS}
    ${at(18, 5, arm)}${at(-18, 5, arm, ' scale(-1 1)')}
    ${sunHead(at(0, 10, `<ellipse class="rt-yawn" rx="7.5" ry="8" fill="#c2255c" stroke="${INK}" stroke-width="2.5"/>`))}
  </g>`);

  const leg = `<g class="rt-leg"><path d="M0 0v8" stroke="${INK}" stroke-width="3" stroke-linecap="round"/><ellipse cx="-2.5" cy="9" rx="5" ry="2.8" fill="#ff6b6b" stroke="${INK}" stroke-width="2"/></g>`;
  const cup = at(100, 108, `<ellipse cx="0" cy="1" rx="17" ry="3" fill="rgba(0,0,0,.2)"/>
    <g class="rt-dance">
      ${at(-7, -11, leg)}${at(7, -11, `<g class="rt-leg-2">${leg}</g>`, ' scale(-1 1)')}
      ${[-9, 0, 9].map((x, i) => `<path class="rt-steam" style="--d:${i * 0.6}s" d="M${x} -50q-4 -5 0 -10t0 -10" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round"/>`).join('')}
      <circle cx="20" cy="-29" r="7.5" fill="none" stroke="${INK}" stroke-width="8"/><circle cx="20" cy="-29" r="7.5" fill="none" stroke="#fff" stroke-width="3.5"/>
      ${at(-17, -30, `<g class="rt-wave"><path d="M0 0L-9 -8" stroke="${INK}" stroke-width="3" stroke-linecap="round"/><circle cx="-10" cy="-9" r="3" fill="#fff" stroke="${INK}" stroke-width="2"/></g>`)}
      <path d="M-18 -44h36v20a14 14 0 0 1-14 14h-8a14 14 0 0 1-14-14z" fill="#fff" stroke="${INK}" stroke-width="2.5" stroke-linejoin="round"/>
      <ellipse cx="0" cy="-44" rx="18" ry="4.5" fill="#99582a" stroke="${INK}" stroke-width="2.5"/>
      <path d="M-18 -22h36" stroke="#ff6b6b" stroke-width="4"/>
      <path d="M-11 -32q3 -4.5 6 0M5 -32q3 -4.5 6 0" fill="none" stroke="${INK}" stroke-width="2.5" stroke-linecap="round"/>
      <circle cx="-13" cy="-28" r="2.8" fill="#ffa8a8"/><circle cx="13" cy="-28" r="2.8" fill="#ffa8a8"/>
      <path d="M-5 -29q5 8 10 0z" fill="#e64980" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/>
    </g>`);

  const moon = at(164, 66, `${MOON}
    ${[[6, -4, 9, 0], [6, -4, 9, 1], [6, -4, 9, 2]].map(([x, y, f, d]) => `<text class="rt-zzz" style="--d:${d}s" x="${x}" y="${y}" font-size="${f}" font-weight="900" font-family="system-ui,sans-serif" fill="#fff">z</text>`).join('')}`);

  const stars = [[126, 40, 0], [192, 34, 1.2], [146, 16, 2.2], [190, 86, 1.8], [132, 74, 0.6], [176, 12, 2.8]]
    .map(([x, y, d]) => `<circle class="a-twinkle" cx="${x}" cy="${y}" r="2.2" fill="#fff" style="--d:${d}s"/>`).join('');
  const cloud = `<g class="a-bob" fill="#fff" opacity=".9"><circle cx="72" cy="44" r="6"/><circle cx="80" cy="41" r="8"/><circle cx="89" cy="45" r="5.5"/><rect x="68" y="44" width="25" height="6.5" rx="3.2"/></g>`;
  return `<svg class="art art-fit" viewBox="0 0 200 140" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    ${stars}${cloud}${sun}
    <path d="M-60 140V100Q40 82 100 106V140z" fill="#69db7c"/>
    <path d="M100 106Q165 90 260 104V140H100z" fill="#1098ad"/>
    ${moon}
    <path d="M-60 140V106Q50 100 100 105T260 105V140z" fill="${GRASS}"/>
    ${flower(22, 118, '#ffd43b')}${flower(58, 126, '#ff8787')}${flower(140, 122, '#e599f7')}${flower(178, 128, '#ffd43b')}
    ${cup}
  </svg>`;
}

// The picture at the top of one stage of the My Day page, in the banner's
// world. One function per scene kind (dawn, desk, dusk); a kind without one
// gets '' and the page falls back to its plain header.
// Wide and short (200x80): keep the cast inside x 20 to 180, y 8 to 72, and
// end on GRASS so the title strip below joins on.
const stageScene = (body) => `<svg class="art" viewBox="0 0 200 80" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${body}
    <path d="M-60 80V68Q50 62 100 67T260 67V80z" fill="${GRASS}"/></svg>`;

// Morning: the sun is up, and the toaster pops a very pleased slice of toast.
function dawnScene() {
  const toaster = at(142, 70, `<ellipse cx="0" cy="1" rx="25" ry="3" fill="rgba(0,0,0,.2)"/>
    <g class="rt-toaster">
      <rect x="-18" y="-4" width="7" height="5" rx="2" fill="${INK}"/><rect x="11" y="-4" width="7" height="5" rx="2" fill="${INK}"/>
      ${at(0, -30, `<g class="rt-toast">
        <rect x="-10" y="-18" width="20" height="24" rx="5" fill="#ffc078" stroke="${INK}" stroke-width="2.5"/>
        <rect x="-6.5" y="-14.5" width="13" height="18" rx="3" fill="#ffe8cc"/>
        <circle cx="-3.5" cy="-9" r="1.5" fill="${INK}"/><circle cx="3.5" cy="-9" r="1.5" fill="${INK}"/>
        <path d="M-3 -5q3 3.5 6 0" fill="none" stroke="${INK}" stroke-width="1.8" stroke-linecap="round"/>
      </g>`)}
      <rect x="24" y="-22" width="6" height="7" rx="2.5" fill="#ff6b6b" stroke="${INK}" stroke-width="2"/>
      <rect x="-24" y="-30" width="48" height="28" rx="8" fill="#74c0fc" stroke="${INK}" stroke-width="2.5"/>
      <path d="M-13 -30h26" stroke="${INK}" stroke-width="3.5" stroke-linecap="round"/>
      <path d="M-18 -8h36" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".7"/>
      <circle cx="-8" cy="-19" r="2.2" fill="${INK}"/><circle cx="8" cy="-19" r="2.2" fill="${INK}"/>
      <circle cx="-14" cy="-15" r="2.8" fill="#ffa8a8"/><circle cx="14" cy="-15" r="2.8" fill="#ffa8a8"/>
      <path d="M-4.5 -16q4.5 7 9 0z" fill="#e64980" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/>
    </g>`);
  return stageScene(`
    <g fill="#fff" opacity=".9"><circle cx="100" cy="22" r="6"/><circle cx="108" cy="19" r="8"/><circle cx="117" cy="23" r="5.5"/><rect x="96" y="22" width="25" height="6.5" rx="3.2"/></g>
    ${at(56, 45, `${SUN_RAYS}${sunHead()}`)}
    <path d="M-60 80V62Q50 44 112 66V80z" fill="#69db7c"/>
    ${flower(24, 60, '#ff8787')}${flower(92, 61, '#fff')}${flower(180, 60, '#ffd43b')}
    ${toaster}`);
}

const cloud = (x, y) => `<g fill="#fff" opacity=".9"><circle cx="${x}" cy="${y}" r="6"/><circle cx="${x + 8}" cy="${y - 3}" r="8"/><circle cx="${x + 17}" cy="${y + 1}" r="5.5"/><rect x="${x - 4}" y="${y}" width="25" height="6.5" rx="3.2"/></g>`;

// Getting into work: the sun is high, the laptop is ready, and the rocket
// cannot wait: it rumbles, takes off, and lands itself again.
function deskScene() {
  const laptop = at(54, 70, `<ellipse cx="0" cy="1" rx="25" ry="3" fill="rgba(0,0,0,.2)"/>
    <rect x="-18" y="-31" width="36" height="26" rx="5" fill="#e5dbff" stroke="${INK}" stroke-width="2.5"/>
    <circle cx="-6" cy="-21" r="2.2" fill="${INK}"/><circle cx="6" cy="-21" r="2.2" fill="${INK}"/>
    <circle cx="-11" cy="-16" r="2.6" fill="#ffa8a8"/><circle cx="11" cy="-16" r="2.6" fill="#ffa8a8"/>
    <path d="M-4.5 -17q4.5 6 9 0z" fill="#e64980" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/>
    <path d="M-23 -5h46l-3 5h-40z" fill="#ced4da" stroke="${INK}" stroke-width="2.5" stroke-linejoin="round"/>`);
  const rocket = at(146, 69, `<ellipse cx="0" cy="1" rx="14" ry="3" fill="rgba(0,0,0,.2)"/>
    <g class="rt-rocket">
      ${at(0, -5, `<g class="rt-flame"><path d="M-6 0Q0 20 6 0z" fill="#ff922b" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/><path d="M-2.5 1Q0 9 2.5 1z" fill="#ffe066"/></g>`)}
      ${ROCKET}
    </g>`);
  return stageScene(`
    ${cloud(24, 24)}${cloud(168, 34)}
    ${at(100, 27, `${SUN_RAYS}${sunHead()}`, ' scale(.55)')}
    <path d="M260 80V62Q150 44 88 66V80z" fill="#69db7c"/>
    ${flower(18, 61, '#ffd43b')}${flower(104, 61, '#ff8787')}${flower(182, 58, '#fff')}
    ${laptop}${rocket}`);
}

// Finishing work: the moon is already snoring, and the lamp pulls its own
// cord and nods off.
function duskScene() {
  const lamp = at(142, 70, `<path class="rt-glow" d="M-14 -26L-30 0H30L14 -26z" fill="#ffe066"/>
    <ellipse cx="0" cy="-1" rx="11" ry="3.2" fill="#9775fa" stroke="${INK}" stroke-width="2.5"/>
    <rect x="-2.2" y="-27" width="4.4" height="25" fill="#9775fa" stroke="${INK}" stroke-width="2"/>
    ${at(10, -26, `<g class="rt-cord"><path d="M0 0v9" stroke="${INK}" stroke-width="2" stroke-linecap="round"/><circle cx="0" cy="11" r="2.4" fill="#ff6b6b" stroke="${INK}" stroke-width="1.5"/></g>`)}
    <path d="M-9 -46H9L15 -26H-15z" fill="#ffd43b" stroke="${INK}" stroke-width="2.5" stroke-linejoin="round"/>
    <path class="rt-dark" d="M-9 -46H9L15 -26H-15z" fill="#7048e8" stroke="${INK}" stroke-width="2.5" stroke-linejoin="round"/>
    <g class="rt-awake" fill="${INK}"><circle cx="-5" cy="-37" r="1.9"/><circle cx="5" cy="-37" r="1.9"/></g>
    <path class="rt-asleep" d="M-7.5 -37q2.5 2.5 5 0M2.5 -37q2.5 2.5 5 0" fill="none" stroke="${INK}" stroke-width="2" stroke-linecap="round"/>
    <path d="M-3 -32q3 3 6 0" fill="none" stroke="${INK}" stroke-width="2" stroke-linecap="round"/>`);
  const stars = [[24, 18, 0], [92, 14, 1.2], [112, 40, 2.2], [178, 22, 0.6]]
    .map(([x, y, d]) => `<circle class="a-twinkle" cx="${x}" cy="${y}" r="2.2" fill="#fff" style="--d:${d}s"/>`).join('');
  return stageScene(`
    ${stars}
    <path d="M-60 80V62Q50 46 112 66V80z" fill="#1098ad"/>
    ${at(54, 40, MOON, ' scale(.75)')}
    ${flower(20, 62, '#e599f7')}${flower(98, 62, '#ffd43b')}${flower(182, 60, '#e599f7')}
    ${lamp}`);
}

const STAGE_ART = { dawn: dawnScene, desk: deskScene, dusk: duskScene };
export const stageArt = (kind) => STAGE_ART[kind]?.() ?? '';

// ---- step pictures ----
// One small cartoon per step of the My Day page, keyed by the emoji the line
// starts with, so an edited page keeps its pictures and a new emoji simply
// shows as itself. Each is 100x80, stands on a shadow at y 70, and has one
// motion of its own (styles.css, "step pictures").
const stepScene = (body) => `<svg class="art" viewBox="0 0 100 80" aria-hidden="true">${body}</svg>`;
const shadow = (rx = 20) => `<ellipse cx="0" cy="1" rx="${rx}" ry="3" fill="rgba(0,0,0,.18)"/>`;
const eyes = (y, dx = 6, r = 2.2) => `<circle cx="${-dx}" cy="${y}" r="${r}" fill="${INK}"/><circle cx="${dx}" cy="${y}" r="${r}" fill="${INK}"/>`;
const cheeks = (y, dx = 11) => `<circle cx="${-dx}" cy="${y}" r="2.6" fill="#ff8787" opacity=".8"/><circle cx="${dx}" cy="${y}" r="2.6" fill="#ff8787" opacity=".8"/>`;
const grin = (y) => `<path d="M-4.5 ${y}q4.5 6 9 0z" fill="#e64980" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/>`;
const face = (y, dx = 6) => `${eyes(y, dx)}${cheeks(y + 4, dx + 5)}${grin(y + 3)}`;
const sparkle = (x, y, d, c = '#ffd43b') => at(x, y, `<path class="a-twinkle" style="--d:${d}s" d="M0 -5L1.4 -1.4L5 0L1.4 1.4L0 5L-1.4 1.4L-5 0L-1.4 -1.4z" fill="${c}" stroke="${INK}" stroke-width="1"/>`);
const outline = `stroke="${INK}" stroke-width="2.5" stroke-linejoin="round"`;

// The Second Brain itself, standing on 0,0.
const BRAIN = `<path d="M-7 -10v8M7 -10v8" stroke="${INK}" stroke-width="3" stroke-linecap="round"/>
      <ellipse cx="-9" cy="-1" rx="5" ry="2.8" fill="#ff6b6b" stroke="${INK}" stroke-width="2"/><ellipse cx="9" cy="-1" rx="5" ry="2.8" fill="#ff6b6b" stroke="${INK}" stroke-width="2"/>
      <path d="M-18 -8c-9 0-13-9-8-15c-3-9 6-16 14-12c4-8 20-8 24 0c8-4 17 3 14 12c5 6 1 15-8 15z" fill="#faa2c1" ${outline}/>
      <path d="M0 -41v8M-15 -32q5 3 1 8M15 -32q-5 3 -1 8" fill="none" stroke="${INK}" stroke-width="2" stroke-linecap="round" opacity=".45"/>
      ${face(-21)}`;
const starPath = (R, r) => `M${Array.from({ length: 10 }, (_, i) => {
  const a = -Math.PI / 2 + (i * Math.PI) / 5;
  return `${r1(Math.cos(a) * (i % 2 ? r : R))} ${r1(Math.sin(a) * (i % 2 ? r : R))}`;
}).join('L')}z`;

const STEP_ART = {
  // The brain bounces in, full of bright ideas.
  '🧠': () => stepScene(`${sparkle(18, 22, 0)}${sparkle(84, 16, 1.2, '#fff')}${sparkle(86, 46, 2.2)}
    ${at(50, 70, `${shadow(18)}<g class="rt-boing">
      ${BRAIN}
    </g>`)}`),

  // Phone down, arms up: the sun leaps into the day while the phone naps.
  '📵': () => stepScene(`${cloud(8, 20)}
    ${at(60, 42, `<g class="rt-boing">
      ${SUN_RAYS}
      <path d="M17 -4L27 -17M-17 -4L-27 -17" stroke="${INK}" stroke-width="3" stroke-linecap="round"/>
      <circle cx="28" cy="-18" r="3.2" fill="#ffd43b" stroke="${INK}" stroke-width="2"/><circle cx="-28" cy="-18" r="3.2" fill="#ffd43b" stroke="${INK}" stroke-width="2"/>
      ${sunHead(`<path d="M-7 6q7 11 14 0z" fill="#c2255c" ${outline}/>`)}
    </g>`, ' scale(.85)')}
    <path d="M-10 80V64Q50 50 110 64V80z" fill="#51cf66"/>
    ${flower(84, 66, '#fff')}
    ${at(31, 72, `<g transform="rotate(-72)"><rect x="-7" y="-24" width="14" height="24" rx="3.5" fill="#495057" stroke="${INK}" stroke-width="2"/>
      <path d="M-4 -15q1.6 1.8 3.2 0M1 -15q1.6 1.8 3.2 0" fill="none" stroke="#fff" stroke-width="1.5" stroke-linecap="round"/></g>
      <text x="-12" y="-13" font-size="8" font-weight="900" font-family="system-ui,sans-serif" fill="${INK}" opacity=".6">z</text>`)}`),

  // The cup takes one long, slow breath.
  '☕': () => stepScene(at(48, 70, `${shadow(19)}
    ${[-9, 0, 9].map((x, i) => `<path class="rt-steam" style="--d:${i * 0.6}s" d="M${x} -44q-4 -5 0 -10t0 -10" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round"/>`).join('')}
    <g class="rt-inhale">
      <circle cx="20" cy="-20" r="7.5" fill="none" stroke="${INK}" stroke-width="8"/><circle cx="20" cy="-20" r="7.5" fill="none" stroke="#fff" stroke-width="3.5"/>
      <path d="M-18 -35h36v20a14 14 0 0 1-14 14h-8a14 14 0 0 1-14-14z" fill="#fff" ${outline}/>
      <ellipse cx="0" cy="-35" rx="18" ry="4.5" fill="#99582a" stroke="${INK}" stroke-width="2.5"/>
      <path d="M-18 -13h36" stroke="#ff6b6b" stroke-width="4"/>
      <path d="M-11 -23q3 -4.5 6 0M5 -23q3 -4.5 6 0" fill="none" stroke="${INK}" stroke-width="2.5" stroke-linecap="round"/>
      ${cheeks(-19, 13)}
      <path d="M-4 -19q4 4 8 0" fill="none" stroke="${INK}" stroke-width="2.2" stroke-linecap="round"/>
    </g>`)),

  // One arrow, one bullseye; the target wobbles with delight.
  '🎯': () => stepScene(`${at(54, 70, shadow(20))}
    <path d="M44 58L38 70M64 58L70 70" stroke="${INK}" stroke-width="3.5" stroke-linecap="round"/>
    ${at(54, 38, `<g class="rt-recoil">
      <circle r="26" fill="#ff6b6b" stroke="${INK}" stroke-width="2.5"/><circle r="18" fill="#fff" stroke="${INK}" stroke-width="2.5"/><circle r="9" fill="#ff6b6b" stroke="${INK}" stroke-width="2.5"/>
      ${eyes(-2, 13.5, 2)}<path d="M-5 12.5q5 3.5 10 0" fill="none" stroke="${INK}" stroke-width="2.2" stroke-linecap="round"/>
    </g>
    <g class="rt-arrow"><path d="M-30 -14L-2 -1" stroke="${INK}" stroke-width="3.5" stroke-linecap="round"/><path d="M-27 -12.6L-38 -12L-33 -22z" fill="#ffd43b" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/></g>`)}`),

  // The calendar lifts its page to say hello.
  '📅': () => stepScene(at(50, 70, `${shadow(22)}
    <rect x="-24" y="-54" width="48" height="50" rx="7" fill="#fff" ${outline}/>
    ${face(-22)}
    ${at(0, -40, `<g class="rt-flip"><rect x="-22.7" y="0" width="45.4" height="34.7" rx="5" fill="#fff3bf"/><path d="M-14 9h28M-14 17h18M-14 25h24" stroke="#ced4da" stroke-width="3.5" stroke-linecap="round"/><circle cx="12" cy="17" r="3" fill="#ff6b6b"/></g>`)}
    <path d="M-24 -40v-7a7 7 0 0 1 7-7h34a7 7 0 0 1 7 7v7z" fill="#ff6b6b" ${outline}/>
    <path d="M-11 -59v9M11 -59v9" stroke="${INK}" stroke-width="4" stroke-linecap="round"/>`)),

  // The envelope opens, shows its letter, and shuts again. The clock is running.
  '📬': () => stepScene(at(48, 70, `${shadow(24)}
    ${at(0, -32, `<g class="rt-letter"><rect x="-16" y="-3" width="32" height="24" rx="3" fill="#ffe066" ${outline}/><path d="M-9 4h18M-9 10h12" stroke="${INK}" stroke-width="2" stroke-linecap="round" opacity=".5"/></g>`)}
    <rect x="-26" y="-35" width="52" height="33" rx="5" fill="#fff" ${outline}/>
    ${face(-13, 7)}
    ${at(0, -35, `<g class="rt-flap"><path d="M-25 0L0 17L25 0z" fill="#74c0fc" ${outline}/></g>`)}
    ${at(27, -40, `<circle r="9" fill="#fff" ${outline}/><path d="M0 0h4" stroke="${INK}" stroke-width="2" stroke-linecap="round"/><path class="rt-tick" d="M0 0V-6" stroke="#ff6b6b" stroke-width="2.2" stroke-linecap="round"/>`)}`)),

  // The rocket is already going, flat out.
  '🚀': () => stepScene(`${sparkle(18, 18, 0.4, '#fff')}${sparkle(84, 60, 1.6)}
    <g transform="translate(40 66) rotate(38)">
      <path class="rt-streak" d="M-17 -30v11" stroke="${INK}" stroke-width="2.5" stroke-linecap="round"/>
      <path class="rt-streak rt-streak-2" d="M18 -22v11" stroke="${INK}" stroke-width="2.5" stroke-linecap="round"/>
      <path class="rt-streak rt-streak-3" d="M-22 -6v9" stroke="${INK}" stroke-width="2.5" stroke-linecap="round"/>
      <g class="rt-jitter">${at(0, -5, `<g class="rt-flick">${FLAME}</g>`)}${ROCKET}</g>
    </g>`),

  // The tick draws itself and the box jumps for joy.
  '✅': () => stepScene(`${[[16, 20, '#ff6b6b', 0], [86, 26, '#ffd43b', 0.9], [14, 52, '#74c0fc', 1.8], [84, 56, '#e599f7', 2.6]].map(([x, y, c, d]) => `<circle class="a-twinkle" style="--d:${d}s" cx="${x}" cy="${y}" r="3" fill="${c}"/>`).join('')}
    ${at(50, 70, `${shadow(20)}<g class="rt-jump">
      <rect x="-22" y="-46" width="44" height="44" rx="10" fill="#51cf66" ${outline}/>
      ${face(-17, 7)}
      <path class="rt-check" pathLength="1" d="M-11 -31l8 8l17 -20" fill="none" stroke="${INK}" stroke-width="10.5" stroke-linecap="round" stroke-linejoin="round"/>
      <path class="rt-check" pathLength="1" d="M-11 -31l8 8l17 -20" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>
    </g>`)}`),

  // A note drops in and the tray gulps it down.
  '📥': () => stepScene(at(50, 70, `${shadow(24)}
    <path d="M-22 -27H22L18 -6H-18z" fill="#4dabf7" ${outline}/>
    ${at(0, -24, `<g class="rt-drop"><g transform="rotate(-10)"><rect x="-9" y="-10" width="18" height="21" rx="3" fill="#ffe066" ${outline}/><path d="M-4 -4h8M-4 1h6" stroke="${INK}" stroke-width="1.8" stroke-linecap="round" opacity=".5"/></g></g>`)}
    <g class="rt-gulp"><path d="M-27 -19H27L22 0H-22z" fill="#74c0fc" ${outline}/>${face(-12, 7)}</g>`)),

  // Out of the head, onto the page: thoughts drift in and the pencil writes them down.
  '🗑': () => stepScene(at(46, 70, `${shadow(22)}
    <rect x="-22" y="-52" width="42" height="50" rx="5" fill="#fff" ${outline}/>
    <path d="M-26 -44h7M-26 -34h7M-26 -24h7M-26 -14h7" stroke="${INK}" stroke-width="3" stroke-linecap="round"/>
    ${[0, 1, 2].map((i) => `<path class="rt-line rt-line-${i + 1}" pathLength="1" d="M-10 ${-41 + i * 6.5}h23" stroke="#4dabf7" stroke-width="3" stroke-linecap="round"/>`).join('')}
    ${at(-1, 0, face(-15, 6))}
    <circle class="rt-think" cx="-36" cy="-50" r="4.5" fill="#fff" stroke="${INK}" stroke-width="2"/>
    <circle class="rt-think rt-think-2" cx="-33" cy="-36" r="3" fill="#fff" stroke="${INK}" stroke-width="2"/>
    ${at(-10, -41, `<g class="rt-pencil"><g transform="rotate(35)">
      <rect x="-3.5" y="-29" width="7" height="6" rx="2" fill="#ff8787" stroke="${INK}" stroke-width="2"/>
      <rect x="-3.5" y="-24" width="7" height="17" fill="#ffd43b" stroke="${INK}" stroke-width="2"/>
      <path d="M-3.5 -7H3.5L0 0z" fill="#ffd8a8" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/>
    </g></g>`)}`)),

  // One star is picked from the sky and handed to the Second Brain, ready
  // for tomorrow's sunrise.
  '⭐': () => stepScene(`
    ${at(82, 62, `${SUN_RAYS}${sunHead()}`, ' scale(.5)')}
    <path d="M-10 80V66Q50 57 110 65V80z" fill="#51cf66"/>
    ${[18, 66].map((x) => at(x, 14, `<path d="${starPath(7, 3.4)}" fill="#fff9db" stroke="${INK}" stroke-width="1.6" stroke-linejoin="round" opacity=".7"/>`)).join('')}
    ${at(42, 71, `${shadow(15)}<g class="rt-catch">${BRAIN}</g>`, ' scale(.78)')}
    ${at(42, 31, `<g class="rt-pick"><path d="${starPath(11, 5.4)}" fill="#ffd43b" stroke="${INK}" stroke-width="2.2" stroke-linejoin="round"/></g>`)}`),
};

// '' when the emoji has no picture: the page then shows the emoji itself.
export const stepArt = (emoji) => STEP_ART[String(emoji ?? '').replace(/\uFE0F/g, '')]?.() ?? '';

const ART = { kind, habits, gtd, atomic, routine, sun };

// photoHtml: the page's own picture, for pages sorted in from the Inbox.
export function pageArt(page, photoHtml = '') {
  const kindOf = artFor(page);
  if (kindOf === 'photo') return { kind: kindOf, html: photoHtml || sun() };
  return { kind: kindOf, html: ART[kindOf]() };
}
