import { stage, origin } from './_stage.js';

export default {
  id: 'balloon',
  play(layer, rect) {
    const { x, y } = origin(rect);
    const s = stage(layer, 1150);
    const rise = `${-(y + 120)}px`;
    [[-30, 0, '0deg', 950], [0, 120, '120deg', 900], [30, 220, '250deg', 850]].forEach(([ox, del, hue, d]) => {
      s.add('cel-balloon-b', x + ox, y, {
        rise, hue, del: `${del}ms`, d: `${d}ms`,
      }, '\u{1F388}');
    });
    return s.done;
  },
};
