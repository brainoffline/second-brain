import { stage, origin } from './_stage.js';

export default {
  id: 'rocket',
  play(layer, rect) {
    const { x, y } = origin(rect);
    const s = stage(layer, 1150);
    const rise = -(y + 100);
    for (let i = 0; i < 7; i++) {
      s.add('cel-rocket-puff', x + (i % 2 ? 6 : -6), y + 14, {
        up: `${rise * (i / 7) * 0.4}px`, del: `${i * 90}ms`, s: `${1 + (i % 3) * 0.4}`,
      });
    }
    s.add('cel-rocket-ship', x, y, { rise: `${rise}px` }, '\u{1F680}');
    return s.done;
  },
};
