import { stage, origin } from './_stage.js';

export default {
  id: 'wave',
  play(layer, rect) {
    const o = origin(rect);
    const s = stage(layer, 1150);
    const run = { run: `${innerWidth + 300}px` };
    s.add('cel-wave-body', -300, o.y - 36, run);
    s.add('cel-wave-crest', -300, o.y, run, '\u{1F30A}');
    for (let i = 0; i < 4; i++) {
      s.add('cel-wave-bubble', -300, o.y - 20 + i * 14, { ...run, del: `${60 + i * 50}ms` }, '\u{1FAE7}');
    }
    return s.done;
  },
};
