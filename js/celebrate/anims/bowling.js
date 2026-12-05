import { stage, origin } from './_stage.js';

const PINS = [[0, 0, 40, -30, 200], [14, -13, 70, -70, -260], [14, 13, 60, 70, 300],
  [28, -26, 110, -90, 180], [28, 0, 120, 0, -220], [28, 26, 100, 90, 240]];

export default {
  id: 'bowling',
  play(layer, rect) {
    const o = origin(rect);
    const cx = Math.min(Math.max(o.x, 150), Math.max(150, innerWidth - 140));
    const s = stage(layer, 1150);
    s.add('cel-bowling-ball', cx - 140, o.y);
    for (const [px, py, fx, fy, fr] of PINS) {
      s.add('cel-bowling-pin', cx + px, o.y + py, { fx: `${fx}px`, fy: `${fy}px`, fr: `${fr}deg` });
    }
    s.add('cel-bowling-word', cx + 10, o.y - 56, {}, 'STRIKE!');
    return s.done;
  },
};
