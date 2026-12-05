import { pickNext } from './bag.js';
import fade from './anims/_fade.js';

const KEY = 'secondbrain.celebrate';
const KEEP = 20;
const SMALL_MS = 1200;
const FINALE_MS = 2000;

function loadHistory() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY));
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string').slice(-KEEP) : [];
  } catch { return []; }
}
function saveHistory(h) {
  try { localStorage.setItem(KEY, JSON.stringify(h)); } catch { /* storage unavailable */ }
}

export function createCelebrator({
  anims,
  rng = Math.random,
  layer = (typeof document !== 'undefined' ? document.body : null),
  reducedMotion = () => (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches),
  vibrate = (typeof navigator !== 'undefined' && navigator.vibrate ? navigator.vibrate.bind(navigator) : null),
} = {}) {
  let history = loadHistory();
  let host = null;

  function getHost() {
    if (host && host.isConnected) return host;
    host = document.createElement('div');
    host.className = 'cel-layer';
    host.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:9999;overflow:hidden';
    layer.appendChild(host);
    return host;
  }

  function remember(id) {
    history = [...history, id].slice(-KEEP);
    saveHistory(history);
  }

  // Run one anim in its own wrapper, capped at maxMs; always cleans up, never throws.
  async function run(anim, rect, maxMs) {
    let wrap = null;
    let timer;
    try {
      wrap = document.createElement('div');
      wrap.style.cssText = 'position:absolute;inset:0;pointer-events:none';
      getHost().appendChild(wrap);
      const timeout = new Promise((res) => { timer = setTimeout(res, maxMs); });
      await Promise.race([Promise.resolve().then(() => anim.play(wrap, rect)), timeout]);
    } catch { /* a broken animation must never surface */ }
    finally {
      clearTimeout(timer);
      if (wrap) wrap.remove();
    }
  }

  function buzz(pattern) {
    try { if (vibrate) vibrate(pattern); } catch { /* unsupported */ }
  }

  function small(rect) {
    try {
      buzz(30);
      let anim = fade;
      if (!reducedMotion()) {
        anim = pickNext(anims, history, rng);
        remember(anim.id);
      }
      return run(anim, rect, SMALL_MS);
    } catch { return Promise.resolve(); }
  }

  function finale() {
    try {
      buzz([40, 60, 40]);
      const rect = typeof document !== 'undefined'
        ? { left: 0, top: 0, right: innerWidth, bottom: innerHeight, width: innerWidth, height: innerHeight, x: 0, y: 0 }
        : null;
      let chosen;
      if (reducedMotion()) {
        chosen = [fade];
      } else {
        const fw = anims.find((a) => a.id === 'fireworks');
        const cf = anims.find((a) => a.id === 'confetti');
        if (fw && cf) chosen = [fw, cf];
        else {
          const first = pickNext(anims, history, rng);
          const rest = anims.filter((a) => a !== first);
          chosen = [first];
          if (rest.length) chosen.push(pickNext(rest, [...history, first.id], rng));
        }
        chosen.forEach((a) => remember(a.id));
      }
      return Promise.all(chosen.map((a) => run(a, rect, FINALE_MS))).then(() => {});
    } catch { return Promise.resolve(); }
  }

  return { small, finale };
}
