import { stage, origin } from './_stage.js';

const PETALS = ['var(--a4)', 'var(--a1)', 'var(--a4)', 'var(--a1)', 'var(--a4)', 'var(--a1)'];

export default {
  id: 'flower',
  play(layer, rect) {
    const { x, y } = origin(rect);
    const s = stage(layer, 1150);
    const root = s.add('cel-flower-root', x, y + 40);
    s.add('cel-flower-stem', null, null, {}, '', root);
    const head = s.add('cel-flower-head', null, null, {}, '', root);
    PETALS.forEach((c, i) => {
      const wrap = s.add('cel-flower-wrap', null, null, { r: `${i * 60}deg` }, '', head);
      s.add('cel-flower-petal', null, null, { c, del: `${450 + i * 50}ms` }, '', wrap);
    });
    s.add('cel-flower-core', null, null, {}, '', head);
    return s.done;
  },
};
