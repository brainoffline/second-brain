import { stage, origin, rnd } from './_stage.js';

export default {
  id: 'shooting-star',
  play(layer, rect) {
    const { y } = origin(rect);
    const s = stage(layer, 1150);
    const dir = Math.random() < 0.5 ? 1 : -1;
    const startX = dir > 0 ? -80 : innerWidth + 80;
    const startY = Math.min(Math.max(y - 120, 30), Math.max(innerHeight - 220, 30));
    const len = (innerWidth + 160) / Math.cos((15 * Math.PI) / 180);
    const fly = s.add('cel-shooting-star-fly', startX, startY, {
      ang: dir > 0 ? '15deg' : '165deg', len: `${len}px`,
    });
    s.add('cel-shooting-star-tail', null, null, {}, '', fly);
    for (let i = 0; i < 6; i++) {
      s.add('cel-shooting-star-spark', null, null, {
        sx: `${-rnd(20, 110)}px`, sy: `${rnd(-14, 14)}px`, del: `${i * 90}ms`,
      }, '✦', fly);
    }
    s.add('cel-shooting-star-head', null, null, {}, '⭐', fly);
    return s.done;
  },
};
