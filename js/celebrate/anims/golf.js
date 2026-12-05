import { stage, origin } from './_stage.js';

export default {
  id: 'golf',
  play(layer, rect) {
    const o = origin(rect);
    const x = Math.min(Math.max(o.x, 130), innerWidth - 100);
    const y = o.y;
    const s = stage(layer, 1150);
    s.add('cel-golf-green', x, y);
    s.add('cel-golf-hole', x + 20, y);
    s.add('cel-golf-pole', x + 20, y);
    s.add('cel-golf-flag', x + 20, y);
    s.add('cel-golf-ball', x - 110, y - 2);
    return s.done;
  },
};
