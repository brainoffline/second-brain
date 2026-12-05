// Pure geometry for the photo editor: quarter-turn rotation and crop.
// state = { w, h, turns, crop } — w×h is the source image (EXIF already
// applied), turns ∈ 0..3 clockwise quarter turns, crop = { x, y, w, h } in the
// displayed (rotated) frame, or null for the whole image.

// Size of the displayed frame for a given state.
export const frameSize = ({ w, h, turns }) => (turns % 2 ? { w: h, h: w } : { w, h });

// A rect in a fw×fh frame, after turning that frame a quarter clockwise.
const turnRectCw = (r, fw, fh) => ({ x: fh - r.y - r.h, y: r.x, w: r.h, h: r.w });
const turnRectCcw = (r, fw) => ({ x: r.y, y: fw - r.x - r.w, w: r.h, h: r.w });

export function rotate(state, dir) {
  const frame = frameSize(state);
  const cw = dir !== 'ccw';
  const turns = (state.turns + (cw ? 1 : 3)) % 4;
  const crop = state.crop && (cw ? turnRectCw(state.crop, frame.w, frame.h) : turnRectCcw(state.crop, frame.w, frame.h));
  return { ...state, turns, crop };
}

// The crop box in source-image pixels (the whole image when not cropped).
export function sourceRect(state) {
  if (!state.crop) return { x: 0, y: 0, w: state.w, h: state.h };
  let r = { ...state.crop };
  let frame = frameSize(state);
  for (let i = 0; i < (4 - state.turns) % 4; i += 1) {
    r = turnRectCw(r, frame.w, frame.h);
    frame = { w: frame.h, h: frame.w };
  }
  return r;
}

// Size of the saved image: crop applied, rotated, longest edge ≤ max.
export function outputSize(state, max = 4096) {
  const { w, h } = state.crop || frameSize(state);
  const scale = Math.min(1, max / Math.max(w, h));
  return { w: Math.max(1, Math.round(w * scale)), h: Math.max(1, Math.round(h * scale)), scale };
}

// Keeps the crop box inside the frame and at least min px each way.
export function clampCrop(crop, frameW, frameH, min = 32) {
  const w = Math.min(frameW, Math.max(min, crop.w));
  const h = Math.min(frameH, Math.max(min, crop.h));
  const x = Math.min(frameW - w, Math.max(0, crop.x));
  const y = Math.min(frameH - h, Math.max(0, crop.y));
  return { x, y, w, h };
}

// The item after an edited picture is saved under a new file name. With
// `expected`, returns null unless the item still shows that file, so an edit
// of an old picture never replaces a newer one synced in meanwhile.
export function withMediaFile(item, file, now, expected) {
  if (!item?.media || (expected !== undefined && item.media.file !== expected)) return null;
  return { ...item, media: { ...item.media, file }, updatedAt: now.toISOString() };
}

// True when a decoded bitmap is the shown picture turned a quarter: the
// decoder ignored EXIF orientation. A square (or undecoded) picture can't tell.
export function orientationSwapped(bitmap, shown) {
  if (!shown.w || !shown.h || bitmap.w === bitmap.h) return false;
  return bitmap.w === shown.h && bitmap.h === shown.w && bitmap.w !== shown.w;
}
