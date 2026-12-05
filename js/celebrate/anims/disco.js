import { stage, origin } from './_stage.js';

const COLORS = ['var(--a1)', 'var(--a2)', 'var(--a3)', 'var(--a4)', '#ff5fa2', '#ffe14d'];

export default {
  id: 'disco',
  play(layer, rect) {
    const o = origin(rect);
    const x = Math.min(Math.max(o.x, 60), innerWidth - 60);
    const by = Math.max(o.y - 40, 60);
    const s = stage(layer, 1150);
    const ball = s.add('cel-disco-drop', x, by, { up: `${by + 90}px` });
    s.add('cel-disco-string', null, null, {}, '', ball);
    s.add('cel-disco-ball', null, null, {}, '', ball);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const r = 70 + (i % 3) * 22;
      s.add('cel-disco-spark', x, by, {
        dx: `${Math.cos(a) * r}px`, dy: `${Math.sin(a) * r}px`,
        c: COLORS[i % COLORS.length], del: `${350 + i * 25}ms`,
      }, i % 2 ? '✦' : '✧');
    }
    return s.done;
  },
};
