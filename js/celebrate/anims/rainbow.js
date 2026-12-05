import { stage, origin } from './_stage.js';

export default {
  id: 'rainbow',
  play(layer, rect) {
    const { x, y } = origin(rect);
    const s = stage(layer, 1150);
    const cx = Math.min(Math.max(x, 110), innerWidth - 110);
    s.add('cel-rainbow-arc', cx, y + 10);
    s.add('cel-rainbow-cloud', cx - 104, y + 10, { del: '0ms' }, '☁️');
    s.add('cel-rainbow-cloud', cx + 104, y + 10, { del: '120ms' }, '☁️');
    return s.done;
  },
};
