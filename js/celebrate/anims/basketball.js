import { stage, origin } from './_stage.js';

export default {
  id: 'basketball',
  play(layer, rect) {
    const { x, y } = origin(rect);
    const s = stage(layer, 1150);
    const hx = Math.min(Math.max(x + 40, 60), innerWidth - 60);
    s.add('cel-basketball-board', hx, y - 40);
    s.add('cel-basketball-net', hx, y - 14);
    s.add('cel-basketball-ball', hx, y - 14, {}, '\u{1F3C0}');
    s.add('cel-basketball-rim', hx, y - 16);
    s.add('cel-basketball-swish', hx, y + 10, {}, 'swish!');
    return s.done;
  },
};
