import { stage, origin } from './_stage.js';

export default {
  id: 'unicorn',
  rare: true,
  play(layer, rect) {
    const o = origin(rect);
    const y = Math.min(Math.max(o.y, 60), innerHeight - 60);
    const s = stage(layer, 1150);
    const W = innerWidth;
    s.add('cel-unicorn-rainbow', 0, y - 4, { w: `${W}px` });
    const run = s.add('cel-unicorn-run', 0, y, { run: `${W + 120}px` });
    s.add('cel-unicorn-gallop', null, null, {}, '\u{1F984}', run);
    for (let i = 0; i < 6; i++) {
      s.add('cel-unicorn-spark', ((i + 1) / 7) * W, y + (i % 2 ? 22 : -22), { del: `${(i + 1) * 120}ms` }, '✨');
    }
    return s.done;
  },
};
