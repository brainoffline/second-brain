// Shared helper for celebration animations: tracks created elements, removes them all on a timer.
export function origin(rect) {
  if (rect && rect.width != null) return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  return { x: innerWidth / 2, y: innerHeight / 2 };
}

export const rnd = (a, b) => a + Math.random() * (b - a);
export const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

// stage(layer, ms): add(cls, x, y, vars, text, parent) creates an absolutely positioned item;
// done resolves after ms (after removing everything that was added).
export function stage(layer, ms) {
  const made = [];
  const add = (cls, x, y, vars = {}, text = '', parent = layer) => {
    const e = document.createElement('div');
    e.className = cls;
    if (x != null) { e.style.left = `${x}px`; e.style.top = `${y}px`; }
    for (const k of Object.keys(vars)) e.style.setProperty(`--${k}`, vars[k]);
    if (text) e.textContent = text;
    parent.appendChild(e);
    made.push(e);
    return e;
  };
  const done = new Promise((resolve) => {
    setTimeout(() => { made.forEach((e) => e.remove()); resolve(); }, ms);
  });
  return { add, done };
}
