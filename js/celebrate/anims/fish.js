import { stage, origin, rnd } from './_stage.js';

export default {
  id: 'fish',
  play(layer, rect) {
    const o = origin(rect);
    const x = Math.min(Math.max(o.x, 70), innerWidth - 70);
    const s = stage(layer, 1150);
    s.add('cel-fish-ripple', x - 38, o.y + 26, { del: '0ms' });
    s.add('cel-fish-ripple', x + 40, o.y + 26, { del: '600ms' });
    s.add('cel-fish-leap', x, o.y, {}, '\u{1F41F}');
    for (let i = 0; i < 6; i++) {
      s.add('cel-fish-drop', x + 40, o.y + 20, {
        dx: `${(i - 2.5) * 11}px`, dy: `${-rnd(22, 46)}px`, del: `${600 + i * 15}ms`,
      }, '\u{1F4A7}');
    }
    return s.done;
  },
};
