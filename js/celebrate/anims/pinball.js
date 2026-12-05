import { stage, origin } from './_stage.js';

const BUMPERS = [
  { dx: -55, dy: -35, c: 'var(--a1)', del: '170ms' },
  { dx: 55, dy: -35, c: 'var(--a4)', del: '420ms' },
  { dx: 0, dy: 25, c: 'var(--a2)', del: '670ms' },
];

export default {
  id: 'pinball',
  play(layer, rect) {
    const o = origin(rect);
    const x = Math.min(Math.max(o.x, 90), innerWidth - 90);
    const y = Math.max(o.y, 130);
    const s = stage(layer, 1150);
    for (const b of BUMPERS) s.add('cel-pinball-bumper', x + b.dx, y + b.dy, { c: b.c, del: b.del });
    s.add('cel-pinball-ball', x, y);
    return s.done;
  },
};
