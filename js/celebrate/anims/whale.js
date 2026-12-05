import { stage, origin, rnd } from './_stage.js';

export default {
  id: 'whale',
  rare: true,
  play(layer, rect) {
    const o = origin(rect);
    const x = Math.min(Math.max(o.x, 90), innerWidth - 90);
    const s = stage(layer, 1150);
    s.add('cel-whale-leap', x, o.y, {}, '\u{1F433}');
    s.add('cel-whale-water', x, o.y + 36);
    s.add('cel-whale-ring', x, o.y + 36, { del: '0ms' });
    s.add('cel-whale-ring', x, o.y + 36, { del: '550ms' });
    for (let i = 0; i < 8; i++) {
      s.add('cel-whale-drop', x, o.y - 50, {
        dx: `${(i - 3.5) * 13}px`, dy: `${-rnd(30, 60)}px`, del: `${360 + i * 15}ms`,
      }, '\u{1F4A7}');
    }
    return s.done;
  },
};
