// Pure helpers for dragging chips on the grid (no DOM): which square is under
// the pointer, and whether a press has moved far enough to be a drag.

export const DRAG_THRESHOLD = 6;

// rects: { do, plan, quick, drop, tray } of { left, top, right, bottom }.
// Left/top edges are inside, right/bottom outside, so neighbours never overlap.
export function dropTarget({ x, y }, rects) {
  for (const [id, r] of Object.entries(rects)) {
    if (x >= r.left && x < r.right && y >= r.top && y < r.bottom) return id;
  }
  return null;
}

export const moved = (from, to) => Math.hypot(to.x - from.x, to.y - from.y) >= DRAG_THRESHOLD;
