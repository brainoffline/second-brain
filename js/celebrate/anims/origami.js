import { stage, origin } from './_stage.js';

export default {
  id: 'origami',
  play(layer, rect) {
    const { x, y } = origin(rect);
    const s = stage(layer, 1150);
    const dir = x > innerWidth / 2 ? -1 : 1;
    s.add('cel-origami-paper', x, y, { dx: `${dir * innerWidth * 0.5}px`, dy: `${-(y * 0.8 + 80)}px` });
    return s.done;
  },
};
