import { stage, origin } from './_stage.js';

const SYMS = ['\u{1F352}', '\u{1F34B}', '\u{1F514}', '\u{1F48E}', '\u{1F352}', '\u{1F34B}', '⭐'];
const ROW = 44;

export default {
  id: 'slot',
  play(layer, rect) {
    const o = origin(rect);
    const x = Math.min(Math.max(o.x, 70), innerWidth - 70);
    const s = stage(layer, 1150);
    const box = s.add('cel-slot-box', x, o.y);
    for (let r = 0; r < 3; r++) {
      const win = s.add('cel-slot-win', 6 + r * 40, 6, {}, '', box);
      const col = s.add('cel-slot-col', 0, 0, {
        end: `${-(SYMS.length - 1) * ROW}px`, d: `${650 + r * 150}ms`,
      }, '', win);
      SYMS.forEach((sym, i) => s.add('cel-slot-sym', 0, i * ROW, {}, sym, col));
    }
    s.add('cel-slot-glow', x, o.y);
    return s.done;
  },
};
