// Reduced-motion celebration: a soft full-screen colour wash.
export default {
  id: '_fade',
  play(layer) {
    return new Promise((resolve) => {
      const el = document.createElement('div');
      el.className = 'cel-fade';
      layer.appendChild(el);
      const done = () => { el.remove(); resolve(); };
      el.addEventListener('animationend', done, { once: true });
      setTimeout(done, 700);
    });
  },
};
