import { stage, origin, rnd, pick } from './_stage.js';

const COLORS = ['var(--a1)', 'var(--a2)', 'var(--a3)', 'var(--a4)', '#ffd400', '#3ec1ff', '#ff4fa3', '#7c4dff'];

export default {
  id: 'confetti',
  play(layer, rect) {
    const { x, y } = origin(rect);
    const s = stage(layer, 1150);
    for (let i = 0; i < 32; i++) {
      s.add('cel-confetti-piece', x, y, {
        c: pick(COLORS),
        dx: `${rnd(-150, 150)}px`,
        up: `${rnd(-200, -80)}px`,
        fall: `${rnd(120, 280)}px`,
        rot: `${rnd(-720, 720)}deg`,
        d: `${rnd(750, 950)}ms`,
        del: `${rnd(0, 150)}ms`,
        r: i % 3 === 0 ? '50%' : '2px',
      });
    }
    return s.done;
  },
};
