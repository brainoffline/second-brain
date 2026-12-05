import { stage, origin, rnd } from './_stage.js';

export default {
  id: 'popcorn',
  play(layer, rect) {
    const { x, y } = origin(rect);
    const s = stage(layer, 1150);
    for (let i = 0; i < 16; i++) {
      s.add('cel-popcorn-piece', x, y, {
        dx: `${rnd(-90, 90)}px`, up: `${-rnd(70, 140)}px`, fall: `${rnd(40, 110)}px`,
        rot: `${rnd(-200, 200)}deg`, d: '850ms', del: `${Math.round(rnd(0, 250))}ms`,
      });
    }
    return s.done;
  },
};
