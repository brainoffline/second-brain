import { stage, origin, rnd } from './_stage.js';

export default {
  id: 'dandelion',
  play(layer, rect) {
    const { x, y } = origin(rect);
    const s = stage(layer, 1150);
    const dir = x > innerWidth * 0.6 ? -1 : 1;
    s.add('cel-dandelion-stem', x, y + 8);
    s.add('cel-dandelion-core', x, y);
    const n = 14;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      s.add('cel-dandelion-seed', x + Math.cos(a) * 16, y + Math.sin(a) * 16, {
        r: `${(a * 180) / Math.PI + 90}deg`, dx: `${dir * rnd(120, 300)}px`, dy: `${rnd(-160, -20)}px`,
        spin: `${dir * rnd(60, 240)}deg`, d: '800ms', del: `${Math.round(rnd(150, 330))}ms`,
      });
    }
    return s.done;
  },
};
