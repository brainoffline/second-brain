import { stage, origin, rnd, pick } from './_stage.js';

const BRIGHTS = ['#ff3d71', '#ffb400', '#00c2a8', '#3d8bff', '#a45bff', '#ff7a1a', '#2ecc40'];

export default {
  id: 'paint',
  play(layer, rect) {
    const { x, y } = origin(rect);
    const s = stage(layer, 1150);
    const c = pick(BRIGHTS);
    s.add('cel-paint-blob', x, y, { c, r: `${rnd(-25, 25)}deg` });
    s.add('cel-paint-drip', x + rnd(-14, 14), y + 20, { c });
    const n = 10;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + rnd(-0.2, 0.2);
      const dist = rnd(60, 105);
      s.add('cel-paint-drop', x, y, {
        c, dx: `${Math.cos(a) * dist}px`, dy: `${Math.sin(a) * dist}px`, s: `${Math.round(rnd(8, 18))}px`,
      });
    }
    return s.done;
  },
};
