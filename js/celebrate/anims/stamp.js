import { stage, origin } from './_stage.js';

export default {
  id: 'stamp',
  play(layer, rect) {
    const o = origin(rect);
    const x = Math.min(Math.max(o.x, 70), innerWidth - 70);
    const s = stage(layer, 1150);
    s.add('cel-stamp-mark', x, o.y + 22, {}, 'Sorted!');
    const press = s.add('cel-stamp-press', x, o.y);
    s.add('cel-stamp-handle', null, null, {}, '', press);
    s.add('cel-stamp-neck', null, null, {}, '', press);
    s.add('cel-stamp-block', null, null, {}, '', press);
    return s.done;
  },
};
