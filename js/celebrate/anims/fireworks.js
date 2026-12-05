import { stage, origin, rnd, pick } from './_stage.js';

const COLORS = ['var(--a1)', 'var(--a2)', 'var(--a3)', 'var(--a4)', '#ffd400', '#3ec1ff', '#ff4fa3'];

export default {
  id: 'fireworks',
  play(layer, rect) {
    const { x, y } = origin(rect);
    const s = stage(layer, 1150);
    const bursts = [[0, -40, 0], [-90, -110, 250], [90, -80, 450]];
    bursts.forEach(([ox, oy, del], b) => {
      const color = COLORS[(b * 2 + Math.floor(rnd(0, 2))) % COLORS.length];
      const n = 12;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        const dist = rnd(45, 75);
        s.add('cel-fireworks-spark', x + ox, y + oy, {
          c: i % 4 === 0 ? pick(COLORS) : color,
          dx: `${Math.cos(a) * dist}px`,
          dy: `${Math.sin(a) * dist}px`,
          del: `${del}ms`,
        });
      }
    });
    return s.done;
  },
};
