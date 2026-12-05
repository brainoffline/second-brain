import { stage, origin } from './_stage.js';

const BOWS = ['var(--a1)', 'var(--a3)', 'var(--a2)', 'var(--a4)', '#ff5fa2'];

export default {
  id: 'kite',
  play(layer, rect) {
    const o = origin(rect);
    const x = Math.min(Math.max(o.x, 60), innerWidth - 60);
    const s = stage(layer, 1150);
    const vars = { rise: `${-(o.y + 120)}px` };
    for (let i = 0; i < BOWS.length; i++) {
      s.add('cel-kite-bow', x, o.y, { ...vars, c: BOWS[i], del: `${(i + 1) * 55}ms` });
    }
    s.add('cel-kite-kite', x, o.y, vars, '\u{1FA81}');
    return s.done;
  },
};
