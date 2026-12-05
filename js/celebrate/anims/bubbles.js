import { stage, origin, rnd } from './_stage.js';

export default {
  id: 'bubbles',
  play(layer, rect) {
    const { x, y } = origin(rect);
    const s = stage(layer, 1150);
    for (let i = 0; i < 14; i++) {
      const size = rnd(16, 44);
      s.add('cel-bubbles-b', x + rnd(-70, 70), y + rnd(0, 30), {
        sz: `${size}px`,
        dx: `${rnd(-40, 40)}px`,
        rise: `${-rnd(90, 220)}px`,
        del: `${rnd(0, 250)}ms`,
        d: `${rnd(650, 800)}ms`,
      });
    }
    return s.done;
  },
};
