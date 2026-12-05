import { stage, origin, rnd } from './_stage.js';

export default {
  id: 'snow-globe',
  play(layer, rect) {
    const o = origin(rect);
    const x = Math.min(Math.max(o.x, 60), innerWidth - 60);
    const s = stage(layer, 1150);
    s.add('cel-snow-globe-base', x, o.y + 40);
    const globe = s.add('cel-snow-globe-ball', x, o.y);
    for (let i = 0; i < 14; i++) {
      s.add('cel-snow-globe-flake', null, null, {
        a: `${rnd(0, 360)}deg`, r: `${rnd(10, 30)}px`, s: `${rnd(0.7, 1.2)}`,
      }, '❄', globe);
    }
    return s.done;
  },
};
