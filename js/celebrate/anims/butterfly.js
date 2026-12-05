import { stage, origin } from './_stage.js';

export default {
  id: 'butterfly',
  play(layer, rect) {
    const { x, y } = origin(rect);
    const s = stage(layer, 1150);
    const dir = x > innerWidth / 2 ? -1 : 1;
    const b = s.add('cel-butterfly-fly', x, y, {
      dx: `${dir * (innerWidth * 0.6)}px`, dy: `${-(y + 60)}px`,
    });
    s.add('cel-butterfly-wings', null, null, {}, '\u{1F98B}', b);
    return s.done;
  },
};
