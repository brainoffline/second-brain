// Full-screen picture viewer: fit to the screen, pinch or wheel to zoom, drag
// to pan. Photos also get rotate (⟲ ⟳) and crop. Nothing is saved until Save;
// closing with changes (✕, Escape or Back) asks first.
//
// openViewer({ url, label, editable, loadBlob, onSave, onError, onClose, opener })
//   loadBlob()   → the stored picture as a Blob (read on the first edit)
//   onSave(blob) → stores the edited JPEG; throws when it could not

import { rotate, outputSize, sourceRect, clampCrop, frameSize, orientationSwapped } from '../image-edit.js';

const MAX_EDGE = 4096; // longest edge kept in memory and saved
const PREVIEW_EDGE = 2560;
const MIN_ZOOM = 1;
const MAX_ZOOM = 6;
const CROP_MARGIN = 28; // room round the picture for the crop handles

const svg = (body) => `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
const ICONS = {
  close: svg('<path d="M6 6l12 12M18 6L6 18"/>'),
  ccw: svg('<path d="M4 4v5h5"/><path d="M4.6 9A8 8 0 1 1 4 13"/>'),
  cw: svg('<path d="M20 4v5h-5"/><path d="M19.4 9A8 8 0 1 0 20 13"/>'),
  crop: svg('<path d="M6 2v14a2 2 0 0 0 2 2h14"/><path d="M18 22V8a2 2 0 0 0-2-2H2"/>'),
};

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// The picture as something drawImage takes, EXIF orientation applied and the
// longest edge no more than MAX_EDGE, so a huge photo never sits in memory at
// full size while it is edited.
// An <img> applies EXIF orientation by default.
async function decodeAsImg(blob) {
  const url = URL.createObjectURL(blob);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return image;
  } finally {
    URL.revokeObjectURL(url);
  }
}

// shown: { w, h } of the picture as the viewer's <img> shows it (EXIF applied).
async function loadSource(blob, shown) {
  let image;
  try {
    image = await createImageBitmap(blob, { imageOrientation: 'from-image' });
    // A browser may accept the option yet ignore EXIF: then the bitmap is
    // turned against what the <img> shows, and the <img> decode is used.
    if (orientationSwapped({ w: image.width, h: image.height }, shown)) {
      image.close();
      image = await decodeAsImg(blob);
    }
  } catch {
    image = await decodeAsImg(blob);
  }
  const w = image.naturalWidth || image.width;
  const h = image.naturalHeight || image.height;
  const scale = Math.min(1, MAX_EDGE / Math.max(w, h));
  if (scale === 1) return { image, w, h };
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w * scale));
  canvas.height = Math.max(1, Math.round(h * scale));
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close?.();
  return { image: canvas, w: canvas.width, h: canvas.height };
}

// Lets a loaded source's memory go.
function release(source) {
  source.image.close?.();
  if (source.image instanceof HTMLCanvasElement) { source.image.width = 0; source.image.height = 0; }
}

// Draws the source rect, turned, into a canvas sized by outputSize.
function render(canvas, source, edit, maxEdge) {
  const out = outputSize(edit, maxEdge);
  const r = sourceRect(edit);
  canvas.width = out.w;
  canvas.height = out.h;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff'; // JPEG has no transparency
  ctx.fillRect(0, 0, out.w, out.h);
  ctx.imageSmoothingQuality = 'high';
  ctx.setTransform(out.scale, 0, 0, out.scale, 0, 0);
  const t = edit.turns;
  if (t === 1) ctx.translate(r.h, 0);
  if (t === 2) ctx.translate(r.w, r.h);
  if (t === 3) ctx.translate(0, r.w);
  ctx.rotate((t * Math.PI) / 2);
  ctx.drawImage(source.image, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}

export function openViewer({ url, label = 'Picture', editable = false, loadBlob, onSave, onError, onClose, opener }) {
  const root = document.createElement('div');
  root.className = 'viewer';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-label', label);
  root.innerHTML = `
    <div class="viewer-top">
      <button type="button" class="viewer-btn" data-v="close" aria-label="Close">${ICONS.close}</button>
      <span class="viewer-status" aria-live="polite"></span>
      ${editable ? '<button type="button" class="btn btn-strong viewer-save" data-v="save" disabled>Save</button>' : ''}
    </div>
    <div class="viewer-stage">
      <div class="viewer-pan">
        <img class="viewer-img" alt="${esc(label)}" draggable="false">
        <canvas class="viewer-img" hidden aria-label="${esc(label)}, edited"></canvas>
      </div>
      <div class="viewer-crop" hidden>
        <div class="crop-shade"><div class="crop-hole"></div></div>
        <div class="crop-box" data-h="move" aria-label="Crop area">
          <i class="crop-h" data-h="nw"></i><i class="crop-h" data-h="ne"></i>
          <i class="crop-h" data-h="sw"></i><i class="crop-h" data-h="se"></i>
        </div>
      </div>
    </div>
    ${editable ? `<div class="viewer-bar" role="toolbar" aria-label="Photo tools">
      <div class="viewer-tools" data-mode="edit">
        <button type="button" class="viewer-btn" data-v="ccw" aria-label="Rotate left" title="Rotate left">${ICONS.ccw}</button>
        <button type="button" class="viewer-btn" data-v="cw" aria-label="Rotate right" title="Rotate right">${ICONS.cw}</button>
        <button type="button" class="viewer-btn viewer-wide" data-v="crop">${ICONS.crop}<span>Crop</span></button>
      </div>
      <div class="viewer-tools" data-mode="crop" hidden>
        <button type="button" class="btn btn-quiet viewer-pill" data-v="crop-cancel">Cancel</button>
        <button type="button" class="btn btn-strong viewer-pill" data-v="crop-done">Done</button>
      </div>
    </div>` : ''}`;
  document.body.append(root);

  const $ = (sel) => root.querySelector(sel);
  const stage = $('.viewer-stage');
  const pan = $('.viewer-pan');
  const img = $('img.viewer-img');
  const canvas = $('canvas.viewer-img');
  const cropLayer = $('.viewer-crop');
  const hole = $('.crop-hole');
  const box = $('.crop-box');
  const status = $('.viewer-status');
  const saveBtn = $('[data-v="save"]');

  let source = null; // { image, w, h } once an edit starts
  let edit = null; // { w, h, turns, crop }
  let cropping = null; // the box being dragged, in the displayed frame
  let busy = false;
  let done = false;
  let zoom = 1;
  let tx = 0;
  let ty = 0;
  const dirty = () => Boolean(edit && (edit.turns || edit.crop));

  // ----- layout -----

  // The shown element's natural size: the edited preview, or the stored picture.
  function shownSize() {
    if (!canvas.hidden) return { w: canvas.width, h: canvas.height };
    return { w: img.naturalWidth, h: img.naturalHeight };
  }

  function layout() {
    const el = canvas.hidden ? img : canvas;
    const { w, h } = shownSize();
    if (!w || !h) return;
    const margin = cropping ? CROP_MARGIN : 0;
    const sw = stage.clientWidth - margin * 2;
    const sh = stage.clientHeight - margin * 2;
    const fit = Math.min(sw / w, sh / h);
    el.style.width = `${w * fit}px`;
    el.style.height = `${h * fit}px`;
    applyTransform();
    if (cropping) placeCrop();
  }

  function clampPan() {
    const el = canvas.hidden ? img : canvas;
    const maxX = Math.max(0, (el.offsetWidth * zoom - stage.clientWidth) / 2);
    const maxY = Math.max(0, (el.offsetHeight * zoom - stage.clientHeight) / 2);
    tx = Math.min(maxX, Math.max(-maxX, tx));
    ty = Math.min(maxY, Math.max(-maxY, ty));
  }

  function applyTransform() {
    clampPan();
    pan.style.transform = zoom === 1 && !tx && !ty ? '' : `translate(${tx}px, ${ty}px) scale(${zoom})`;
  }

  // Zoom to z, keeping the stage point (px, py) — relative to the stage centre — still.
  function zoomTo(z, px = 0, py = 0) {
    const next = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));
    tx = px - ((px - tx) * next) / zoom;
    ty = py - ((py - ty) * next) / zoom;
    zoom = next;
    if (zoom === 1) { tx = 0; ty = 0; }
    applyTransform();
  }

  function resetZoom() { zoom = 1; tx = 0; ty = 0; applyTransform(); }

  // ----- editing -----

  function showPreview() {
    if (!edit) return;
    // While cropping, the whole turned picture shows; otherwise the result.
    const view = cropping ? { ...edit, crop: null } : edit;
    render(canvas, source, view, PREVIEW_EDGE);
    canvas.hidden = false;
    img.hidden = true;
    layout();
    if (saveBtn) saveBtn.disabled = !dirty() || busy;
  }

  async function ensureSource() {
    if (source) return true;
    setBusy(true, 'Loading…');
    try {
      if (!img.naturalWidth) await img.decode().catch(() => {});
      const loaded = await loadSource(await loadBlob(), { w: img.naturalWidth, h: img.naturalHeight });
      if (done) { release(loaded); return false; } // closed while loading
      source = loaded;
      edit = { w: source.w, h: source.h, turns: 0, crop: null };
      return true;
    } catch {
      if (done) return false;
      onError?.('Could not load this photo for editing. Check the connection and try again.');
      return false;
    } finally {
      setBusy(false);
    }
  }

  function setBusy(on, text = '') {
    busy = on;
    status.textContent = text;
    root.querySelectorAll('.viewer-bar button').forEach((b) => { b.disabled = on; });
    if (saveBtn) saveBtn.disabled = on || !dirty();
  }

  async function turn(dir) {
    if (busy || !(await ensureSource())) return;
    edit = rotate(edit, dir);
    resetZoom();
    showPreview();
  }

  const fullFrame = () => { const f = frameSize(edit); return { x: 0, y: 0, w: f.w, h: f.h }; };

  async function startCrop() {
    if (busy || !(await ensureSource())) return;
    resetZoom();
    cropping = { ...(edit.crop ?? fullFrame()) };
    $('[data-mode="edit"]').hidden = true;
    $('[data-mode="crop"]').hidden = false;
    if (saveBtn) saveBtn.hidden = true;
    cropLayer.hidden = false;
    root.classList.add('cropping');
    showPreview();
    $('[data-v="crop-done"]').focus();
  }

  function endCrop(keep) {
    if (!cropping) return;
    if (keep) {
      const f = frameSize(edit);
      const r = clampCrop({
        x: Math.round(cropping.x), y: Math.round(cropping.y), w: Math.round(cropping.w), h: Math.round(cropping.h),
      }, f.w, f.h, Math.min(32, f.w, f.h));
      const whole = r.x === 0 && r.y === 0 && r.w === f.w && r.h === f.h;
      edit = { ...edit, crop: whole ? null : r };
    }
    cropping = null;
    cropLayer.hidden = true;
    root.classList.remove('cropping');
    $('[data-mode="edit"]').hidden = false;
    $('[data-mode="crop"]').hidden = true;
    if (saveBtn) saveBtn.hidden = false;
    showPreview();
    $('[data-v="crop"]').focus();
  }

  // Crop layer sits exactly over the canvas; the box is placed in % of the frame.
  function placeCrop() {
    const f = frameSize(edit);
    const s = stage.getBoundingClientRect();
    const c = canvas.getBoundingClientRect();
    Object.assign(cropLayer.style, {
      left: `${c.left - s.left}px`, top: `${c.top - s.top}px`, width: `${c.width}px`, height: `${c.height}px`,
    });
    const pos = {
      left: `${(cropping.x / f.w) * 100}%`, top: `${(cropping.y / f.h) * 100}%`,
      width: `${(cropping.w / f.w) * 100}%`, height: `${(cropping.h / f.h) * 100}%`,
    };
    Object.assign(hole.style, pos);
    Object.assign(box.style, pos);
  }

  let drag = null;
  cropLayer.addEventListener('pointerdown', (e) => {
    const handle = e.target.closest('[data-h]')?.dataset.h;
    if (!handle || !cropping) return;
    e.preventDefault();
    e.stopPropagation();
    const f = frameSize(edit);
    const rect = cropLayer.getBoundingClientRect();
    drag = { id: e.pointerId, handle, x: e.clientX, y: e.clientY, start: { ...cropping }, kx: f.w / rect.width, ky: f.h / rect.height };
    try { cropLayer.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
  });
  cropLayer.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const f = frameSize(edit);
    const min = Math.min(32, f.w, f.h);
    const dx = (e.clientX - drag.x) * drag.kx;
    const dy = (e.clientY - drag.y) * drag.ky;
    const s = drag.start;
    let x1 = s.x; let y1 = s.y; let x2 = s.x + s.w; let y2 = s.y + s.h;
    if (drag.handle === 'move') {
      cropping = clampCrop({ x: s.x + dx, y: s.y + dy, w: s.w, h: s.h }, f.w, f.h, min);
    } else {
      if (drag.handle.includes('w')) x1 = Math.min(x2 - min, Math.max(0, s.x + dx));
      if (drag.handle.includes('e')) x2 = Math.max(x1 + min, Math.min(f.w, s.x + s.w + dx));
      if (drag.handle.includes('n')) y1 = Math.min(y2 - min, Math.max(0, s.y + dy));
      if (drag.handle.includes('s')) y2 = Math.max(y1 + min, Math.min(f.h, s.y + s.h + dy));
      cropping = clampCrop({ x: x1, y: y1, w: x2 - x1, h: y2 - y1 }, f.w, f.h, min);
    }
    placeCrop();
  });
  const endDrag = (e) => { if (drag && e.pointerId === drag.id) drag = null; };
  cropLayer.addEventListener('pointerup', endDrag);
  cropLayer.addEventListener('pointercancel', endDrag);

  // Arrow keys nudge the crop box; with Shift they resize it.
  box.tabIndex = 0;
  box.addEventListener('keydown', (e) => {
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!step || !cropping) return;
    e.preventDefault();
    const f = frameSize(edit);
    const n = Math.max(1, Math.round(Math.max(f.w, f.h) / 100));
    const c = cropping;
    cropping = clampCrop(e.shiftKey
      ? { ...c, w: c.w + step[0] * n, h: c.h + step[1] * n }
      : { ...c, x: c.x + step[0] * n, y: c.y + step[1] * n }, f.w, f.h, Math.min(32, f.w, f.h));
    placeCrop();
  });

  async function saveEdit() {
    if (busy || !dirty()) return;
    setBusy(true, 'Saving…');
    try {
      const out = document.createElement('canvas');
      render(out, source, edit, MAX_EDGE);
      const blob = await new Promise((resolve) => { out.toBlob(resolve, 'image/jpeg', 0.9); });
      out.width = 0; out.height = 0; // let the memory go
      if (!blob) throw new Error('encode failed');
      await onSave(blob);
    } catch {
      setBusy(false);
      onError?.('Could not save the photo. It has not been changed.');
      return;
    }
    teardown(true);
  }

  // ----- zoom and pan (not while cropping) -----

  const pointers = new Map();
  let gesture = null;
  let down = null; // where a lone pointer went down, to tell a tap from a drag
  const centred = (x, y) => {
    const r = stage.getBoundingClientRect();
    return [x - r.left - r.width / 2, y - r.top - r.height / 2];
  };
  stage.addEventListener('pointerdown', (e) => {
    if (cropping) return;
    pointers.set(e.pointerId, [e.clientX, e.clientY]);
    down = pointers.size === 1 ? { id: e.pointerId, x: e.clientX, y: e.clientY } : null;
    try { stage.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
    gesture = null;
  });
  stage.addEventListener('pointermove', (e) => {
    if (cropping || !pointers.has(e.pointerId)) return;
    const prev = pointers.get(e.pointerId);
    pointers.set(e.pointerId, [e.clientX, e.clientY]);
    if (pointers.size >= 2) {
      const [a, b] = [...pointers.values()];
      const dist = Math.hypot(a[0] - b[0], a[1] - b[1]);
      const mid = centred((a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
      if (gesture?.type === 'pinch') {
        tx += mid[0] - gesture.mid[0];
        ty += mid[1] - gesture.mid[1];
        zoomTo(zoom * (dist / gesture.dist), mid[0], mid[1]);
      }
      gesture = { type: 'pinch', dist, mid };
    } else if (zoom > 1) {
      tx += e.clientX - prev[0];
      ty += e.clientY - prev[1];
      applyTransform();
    }
  });
  // A double tap (or double click) zooms in on that spot, or back out.
  let tap = null; // { x, y, at } of the last tap
  const lift = (e) => {
    const isTap = down?.id === e.pointerId && pointers.size === 1 && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 10;
    pointers.delete(e.pointerId);
    if (pointers.size < 2) gesture = null;
    if (e.type !== 'pointerup' || !isTap || cropping) return;
    const now = performance.now();
    if (tap && now - tap.at < 320 && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < 30) {
      tap = null;
      const [px, py] = centred(e.clientX, e.clientY);
      if (zoom > 1) resetZoom(); else zoomTo(2.5, px, py);
    } else {
      tap = { x: e.clientX, y: e.clientY, at: now };
    }
  };
  stage.addEventListener('pointerup', lift);
  stage.addEventListener('pointercancel', lift);
  stage.addEventListener('wheel', (e) => {
    if (cropping) return;
    e.preventDefault();
    const [px, py] = centred(e.clientX, e.clientY);
    if (e.ctrlKey || e.metaKey) zoomTo(zoom * Math.exp(-e.deltaY / 200), px, py);
    else if (zoom > 1) { tx -= e.deltaX; ty -= e.deltaY; applyTransform(); }
  }, { passive: false });

  // ----- closing -----

  function requestClose() {
    if (busy && status.textContent === 'Saving…') return false;
    // eslint-disable-next-line no-alert
    if (dirty() && !window.confirm('Discard changes?')) return false;
    teardown(true);
    return true;
  }

  function teardown(popHistory) {
    if (done) return;
    done = true;
    document.removeEventListener('keydown', onKey, true);
    window.removeEventListener('popstate', onPop);
    observer.disconnect();
    if (source) release(source);
    canvas.width = 0; canvas.height = 0;
    root.remove();
    if (popHistory && history.state?.viewer) history.back();
    if (opener?.isConnected) opener.focus();
    onClose?.();
  }

  function onKey(e) {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (cropping) endCrop(false); else requestClose();
      return;
    }
    // Keep Tab inside the viewer.
    if (e.key === 'Tab') {
      const list = [...root.querySelectorAll('button:not([disabled]):not([hidden]), [tabindex="0"]')].filter((el) => el.offsetParent);
      if (!list.length) return;
      const at = list.indexOf(document.activeElement);
      if (e.shiftKey && at <= 0) { e.preventDefault(); list.at(-1).focus(); } else if (!e.shiftKey && at === list.length - 1) { e.preventDefault(); list[0].focus(); }
    }
  }

  // Back: the viewer added a history entry, so Back closes it.
  function onPop() {
    if (done) return;
    // eslint-disable-next-line no-alert
    if (busy || (dirty() && !window.confirm('Discard changes?'))) { history.pushState({ viewer: true }, ''); return; }
    teardown(false);
  }

  root.addEventListener('click', (e) => {
    const v = e.target.closest('[data-v]')?.dataset.v;
    if (!v) return;
    if (v === 'close') requestClose();
    if (v === 'cw' || v === 'ccw') turn(v);
    if (v === 'crop') startCrop();
    if (v === 'crop-done') endCrop(true);
    if (v === 'crop-cancel') endCrop(false);
    if (v === 'save') saveEdit();
  });

  document.addEventListener('keydown', onKey, true);
  history.pushState({ viewer: true }, '');
  window.addEventListener('popstate', onPop);
  const observer = new ResizeObserver(layout);
  observer.observe(stage);
  img.addEventListener('load', layout);
  img.addEventListener('error', () => { status.textContent = 'Could not load the picture'; });
  img.src = url;
  $('[data-v="close"]').focus();
  return { close: requestClose };
}
