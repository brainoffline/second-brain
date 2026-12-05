import { stage, origin } from './_stage.js';

const COLS = ['var(--a1)', 'var(--a2)', 'var(--a3)', 'var(--a4)'];

export default {
  id: 'dominoes',
  play(layer, rect) {
    const o = origin(rect);
    const x = Math.min(Math.max(o.x, 100), innerWidth - 100);
    const s = stage(layer, 1150);
    const row = s.add('cel-dominoes-row', x, o.y + 20);
    s.add('cel-dominoes-floor', null, null, {}, '', row);
    for (let i = 0; i < 7; i++) {
      s.add('cel-dominoes-tile', null, null, {
        lx: `${(i - 3) * 24 - 6}px`, c: COLS[i % COLS.length], del: `${120 + i * 85}ms`,
      }, '', row);
    }
    return s.done;
  },
};
