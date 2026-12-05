import { stage, origin } from './_stage.js';

const LEAVES = [[-16, -6, 0], [16, -6, 1], [0, -22, 2], [-10, -34, 3], [10, -34, 4]];

export default {
  id: 'tree',
  play(layer, rect) {
    const { x, y } = origin(rect);
    const s = stage(layer, 1150);
    const root = s.add('cel-tree-root', x, y + 40);
    s.add('cel-tree-trunk', null, null, {}, '', root);
    const top = s.add('cel-tree-top', null, null, {}, '', root);
    LEAVES.forEach(([lx, ly, i]) => {
      s.add('cel-tree-leaf', null, null, {
        lx: `${lx}px`, ly: `${ly}px`, del: `${350 + i * 90}ms`, c: i % 2 ? 'var(--a2)' : '#4cc36b',
      }, '', top);
    });
    s.add('cel-tree-apple', null, null, { lx: '-6px', ly: '-14px', del: '800ms' }, '', top);
    return s.done;
  },
};
