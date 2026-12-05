// Pure geometry for the ink canvas. No DOM here, so it is testable in node.
//
// A stroke is immutable: { id, kind: 'pen' | 'highlighter', color, size,
// points: [[x, y, pressure], ...] } in page coordinates. Every edit returns a
// new array of strokes, which is what makes undo/redo a plain list of states.

let counter = 0;
export const newId = () => `s${Date.now().toString(36)}${(counter += 1).toString(36)}`;

export function strokeBounds(stroke) {
  let minX = Infinity; let minY = Infinity; let maxX = -Infinity; let maxY = -Infinity;
  for (const [x, y] of stroke.points) {
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }
  const pad = stroke.size / 2;
  return { minX: minX - pad, minY: minY - pad, maxX: maxX + pad, maxY: maxY + pad };
}

export function unionBounds(strokes) {
  if (!strokes.length) return null;
  return strokes.map(strokeBounds).reduce((a, b) => ({
    minX: Math.min(a.minX, b.minX), minY: Math.min(a.minY, b.minY),
    maxX: Math.max(a.maxX, b.maxX), maxY: Math.max(a.maxY, b.maxY),
  }));
}

export function pointInPolygon(x, y, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i, i += 1) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

// A stroke counts as selected when most of its points fall inside the shape —
// forgiving of a lasso that clips the tail of a letter.
function selectWhere(strokes, inside) {
  return strokes
    .filter((s) => s.points.filter(([x, y]) => inside(x, y)).length / s.points.length >= 0.6)
    .map((s) => s.id);
}

export function selectInRect(strokes, rect) {
  const minX = Math.min(rect.x1, rect.x2); const maxX = Math.max(rect.x1, rect.x2);
  const minY = Math.min(rect.y1, rect.y2); const maxY = Math.max(rect.y1, rect.y2);
  return selectWhere(strokes, (x, y) => x >= minX && x <= maxX && y >= minY && y <= maxY);
}

export function selectInLasso(strokes, poly) {
  if (poly.length < 3) return [];
  return selectWhere(strokes, (x, y) => pointInPolygon(x, y, poly));
}

function distToSegment(px, py, ax, ay, bx, by) {
  const dx = bx - ax; const dy = by - ay;
  const len = dx * dx + dy * dy;
  const t = len ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len)) : 0;
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function touches(stroke, x, y, radius) {
  const reach = radius + stroke.size / 2;
  const b = strokeBounds(stroke);
  if (x < b.minX - radius || x > b.maxX + radius || y < b.minY - radius || y > b.maxY + radius) return false;
  const pts = stroke.points;
  if (pts.length === 1) return Math.hypot(pts[0][0] - x, pts[0][1] - y) <= reach;
  for (let i = 1; i < pts.length; i += 1) {
    if (distToSegment(x, y, pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]) <= reach) return true;
  }
  return false;
}

// Stroke eraser: anything the eraser touches goes, whole.
export function eraseStrokes(strokes, x, y, radius) {
  const kept = strokes.filter((s) => !touches(s, x, y, radius));
  return kept.length === strokes.length ? strokes : kept;
}

// Point eraser: removes only the touched part, splitting strokes in two.
export function erasePoints(strokes, x, y, radius) {
  let changed = false;
  const out = [];
  for (const stroke of strokes) {
    if (!touches(stroke, x, y, radius)) { out.push(stroke); continue; }
    changed = true;
    const reach = radius + stroke.size / 2;
    let run = [];
    const flush = () => {
      if (run.length) out.push({ ...stroke, id: newId(), points: run });
      run = [];
    };
    for (const p of stroke.points) {
      if (Math.hypot(p[0] - x, p[1] - y) <= reach) flush();
      else run.push(p);
    }
    flush();
  }
  return changed ? out : strokes;
}

export function moveStrokes(strokes, ids, dx, dy) {
  if (!dx && !dy) return strokes;
  const set = new Set(ids);
  return strokes.map((s) => (set.has(s.id)
    ? { ...s, points: s.points.map(([x, y, p]) => [x + dx, y + dy, p]) }
    : s));
}

export function recolorStrokes(strokes, ids, color) {
  const set = new Set(ids);
  return strokes.map((s) => (set.has(s.id) ? { ...s, color } : s));
}

export function removeStrokes(strokes, ids) {
  const set = new Set(ids);
  return strokes.filter((s) => !set.has(s.id));
}

// Copies with fresh ids, shifted by (dx, dy).
export function cloneStrokes(strokes, dx = 0, dy = 0) {
  return strokes.map((s) => ({ ...s, id: newId(), points: s.points.map(([x, y, p]) => [x + dx, y + dy, p]) }));
}

// Insert space: every stroke that starts below the line moves by dy. A
// negative dy removes space, but never pulls ink above the line.
export function spaceTargets(strokes, lineY) {
  return strokes.filter((s) => strokeBounds(s).minY >= lineY).map((s) => s.id);
}

export function clampSpace(strokes, lineY, dy) {
  if (dy >= 0) return dy;
  const below = strokes.filter((s) => strokeBounds(s).minY >= lineY);
  if (!below.length) return 0;
  const gap = Math.min(...below.map((s) => strokeBounds(s).minY)) - lineY;
  return Math.max(dy, -gap);
}

export function insertSpace(strokes, lineY, dy) {
  const shift = clampSpace(strokes, lineY, dy);
  return moveStrokes(strokes, spaceTargets(strokes, lineY), 0, shift);
}

// Undo/redo over immutable states.
export function createHistory(initial = []) {
  const past = [];
  const future = [];
  let present = initial;
  return {
    get current() { return present; },
    get canUndo() { return past.length > 0; },
    get canRedo() { return future.length > 0; },
    push(next) {
      if (next === present) return;
      past.push(present);
      present = next;
      future.length = 0;
    },
    undo() {
      if (!past.length) return present;
      future.push(present);
      present = past.pop();
      return present;
    },
    redo() {
      if (!future.length) return present;
      past.push(present);
      present = future.pop();
      return present;
    },
  };
}

// Size and scale for a PNG of the drawing that stays inside the canvas limits
// of iPhones and iPads (about 16.7M pixels).
// `include` is an extra rectangle to keep in the picture (an older drawing's image).
export function exportFrame(strokes, { pad = 24, maxScale = 2, maxPixels = 16e6, maxSide = 8000, include = null } = {}) {
  let b = unionBounds(strokes);
  if (include) {
    const r = { minX: include.x, minY: include.y, maxX: include.x + include.width, maxY: include.y + include.height };
    b = b ? { minX: Math.min(b.minX, r.minX), minY: Math.min(b.minY, r.minY), maxX: Math.max(b.maxX, r.maxX), maxY: Math.max(b.maxY, r.maxY) } : r;
  }
  if (!b) return null;
  const x = Math.max(0, b.minX - pad);
  const y = Math.max(0, b.minY - pad);
  const width = b.maxX + pad - x;
  const height = b.maxY + pad - y;
  const scale = Math.min(maxScale, Math.sqrt(maxPixels / (width * height)), maxSide / width, maxSide / height);
  return { x, y, width, height, scale };
}

// What is stored next to each drawing's picture so it can be opened again.
export function serialize(strokes, background = null) {
  return JSON.stringify({ version: 1, background, strokes });
}

export function deserialize(text) {
  const data = JSON.parse(text);
  if (data?.version !== 1 || !Array.isArray(data.strokes)) throw new Error('Not an ink file');
  return { strokes: data.strokes, background: data.background ?? null };
}
