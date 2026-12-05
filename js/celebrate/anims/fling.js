import { stage, origin } from './_stage.js';

export default {
  id: 'fling',
  play(layer, rect) {
    const { x, y } = origin(rect);
    const s = stage(layer, 1100);
    const w = rect && rect.width ? Math.min(rect.width, 320) : 200;
    const h = rect && rect.height ? Math.min(rect.height, 140) : 70;
    const dir = x > innerWidth / 2 ? -1 : 1;
    const card = s.add('cel-fling-card', x, y, {
      w: `${w}px`, h: `${h}px`,
      dx: `${dir * (innerWidth * 0.7 + w)}px`, dy: `${-innerHeight * 0.5}px`,
      rot: `${dir * 540}deg`,
    });
    card.append(document.createElement('i'), document.createElement('i'));
    return s.done;
  },
};
