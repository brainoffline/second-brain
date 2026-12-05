import { stage, origin } from './_stage.js';

export default {
  id: 'puzzle',
  play(layer, rect) {
    const o = origin(rect);
    const x = Math.min(Math.max(o.x, 60), innerWidth - 60);
    const s = stage(layer, 1150);
    s.add('cel-puzzle-slot', x, o.y);
    s.add('cel-puzzle-ring', x, o.y);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      s.add('cel-puzzle-tick', x, o.y, { dx: `${Math.cos(a) * 44}px`, dy: `${Math.sin(a) * 44}px` }, '✦');
    }
    s.add('cel-puzzle-piece', x, o.y, { from: `${-(x + 60)}px` }, '\u{1F9E9}');
    return s.done;
  },
};
