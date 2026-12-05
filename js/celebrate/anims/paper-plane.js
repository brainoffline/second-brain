import { stage, origin } from './_stage.js';

const PLANE = '<svg viewBox="0 0 48 48" width="48" height="48" aria-hidden="true">'
  + '<polygon points="2,22 46,4 30,44 22,28" fill="#fff" stroke="var(--day-ink)" stroke-width="2" stroke-linejoin="round"/>'
  + '<polygon points="22,28 46,4 26,32" fill="var(--a3)" stroke="var(--day-ink)" stroke-width="2" stroke-linejoin="round"/>'
  + '</svg>';

export default {
  id: 'paper-plane',
  play(layer, rect) {
    const { x, y } = origin(rect);
    const s = stage(layer, 1150);
    s.add('cel-paper-plane-sheet', x, y);
    const p = s.add('cel-paper-plane-plane', x, y, {
      dx: `${innerWidth * 0.7}px`, dy: `${-(y + 80)}px`,
    });
    p.innerHTML = PLANE;
    return s.done;
  },
};
