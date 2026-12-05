import { stage, origin, rnd, pick } from './_stage.js';

const COLORS = ['var(--a1)', 'var(--a2)', 'var(--a3)', 'var(--a4)', '#ff5fa2', '#ffe14d'];
const EMOJI = ['✨', '⭐', '\u{1F389}', '\u{1F496}'];

export default {
  id: 'gift',
  play(layer, rect) {
    const o = origin(rect);
    const s = stage(layer, 1150);
    const box = s.add('cel-gift-box', o.x, o.y + 12);
    s.add('cel-gift-body', null, null, {}, '', box);
    s.add('cel-gift-lid', null, null, {}, '', box);
    for (let i = 0; i < 16; i++) {
      const a = -Math.PI / 2 + rnd(-1.2, 1.2);
      const r = rnd(60, 130);
      const dx = `${Math.cos(a) * r}px`;
      const dy = `${Math.sin(a) * r}px`;
      if (i % 4 === 3) s.add('cel-gift-star', o.x, o.y, { dx, dy, del: '400ms' }, pick(EMOJI));
      else s.add('cel-gift-bit', o.x, o.y, { dx, dy, c: COLORS[i % COLORS.length], del: '400ms' });
    }
    return s.done;
  },
};
