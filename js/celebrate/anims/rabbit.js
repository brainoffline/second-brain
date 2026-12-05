import { stage, origin } from './_stage.js';

export default {
  id: 'rabbit',
  rare: true,
  play(layer, rect) {
    const o = origin(rect);
    const x = Math.min(Math.max(o.x, 60), innerWidth - 60);
    const s = stage(layer, 1150);
    const act = s.add('cel-rabbit-act', x, o.y);
    const clip = s.add('cel-rabbit-clip', null, null, {}, '', act);
    const bun = s.add('cel-rabbit-bun', null, null, {}, '', clip);
    for (const c of ['ear l', 'ear r', 'head', 'eye l', 'eye r', 'nose']) {
      s.add(`cel-rabbit-${c.replace(' ', ' cel-rabbit-')}`, null, null, {}, '', bun);
    }
    s.add('cel-rabbit-hat', null, null, {}, '', act);
    s.add('cel-rabbit-band', null, null, {}, '', act);
    s.add('cel-rabbit-brim', null, null, {}, '', act);
    [[-46, -50], [48, -58], [-30, -86], [34, -92]].forEach(([dx, dy], i) => {
      s.add('cel-rabbit-spark', x + dx, o.y + dy, { del: `${520 + i * 90}ms` }, '✨');
    });
    return s.done;
  },
};
