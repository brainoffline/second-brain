// Full-screen ink editor: an endless page you scroll and zoom, with pen,
// highlighter, eraser, lasso and rectangle select, insert space, and undo.
//
// Input rules (like OneNote): once a pen has been seen on this device, the
// pen draws and a finger scrolls; a "finger draws" toggle overrides that.
// Two fingers always scroll and pinch-zoom. A mouse wheel scrolls; with Ctrl
// or Cmd it zooms.
//
// Resolves { title, blob } or null when cancelled.

import * as ink from './ink.js';

const COLOURS = [
  '#1c1b22', '#5d5a66', '#a3a0ab', '#8b5a2b',
  '#e03131', '#f76707', '#f59f00', '#fcc419',
  '#94d82d', '#2f9e44', '#0ca678', '#1098ad',
  '#1971c2', '#4263eb', '#7048e8', '#ae3ec9',
  '#d6336c', '#f783ac',
];
const SIZES = {
  pen: [1.5, 3, 6],
  highlighter: [10, 18, 28],
  eraser: [6, 14, 30],
};
const MIN_ZOOM = 0.4;
const MAX_ZOOM = 4;
const PREFS_KEY = 'secondbrain.ink';

let clipboard = []; // survives between editor sessions while the app is open

const svg = (body) => `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
const ICONS = {
  pen: svg('<path d="M4 20l1-4L16 5l3 3L8 19z"/><path d="M14 7l3 3"/>'),
  highlighter: svg('<path d="M9 15l-3 3v2h4l3-3"/><path d="M9 15l6-11 5 5-11 6z"/><path d="M4 21h16" stroke-width="3" opacity=".45"/>'),
  eraser: svg('<path d="M7 20l-4-4L14 5l7 7-8 8z"/><path d="M7 20h13"/><path d="M9 11l5 5"/>'),
  lasso: svg('<path d="M12 4c5 0 9 2.2 9 5s-4 5-9 5-9-2.2-9-5 4-5 9-5z" stroke-dasharray="3 3"/><path d="M6 13c-1 2 0 4 2 4s2 2 1 4"/>'),
  rect: svg('<rect x="4" y="5" width="16" height="14" rx="1" stroke-dasharray="3 3"/>'),
  space: svg('<path d="M3 12h18" stroke-dasharray="2 3"/><path d="M12 3v6M9 6l3 3 3-3"/><path d="M12 21v-6M9 18l3-3 3 3"/>'),
  undo: svg('<path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>'),
  redo: svg('<path d="M15 14l5-5-5-5"/><path d="M20 9H10a6 6 0 0 0 0 12h3"/>'),
  paste: svg('<rect x="6" y="4" width="12" height="17" rx="2"/><path d="M9 4V3h6v1"/>'),
  finger: svg('<path d="M9 11V5a1.5 1.5 0 0 1 3 0v5"/><path d="M12 10V9a1.5 1.5 0 0 1 3 0v2"/><path d="M15 11a1.5 1.5 0 0 1 3 0v3a7 7 0 0 1-7 7h-1a6 6 0 0 1-5-3l-2-4a1.5 1.5 0 0 1 2.5-1.5L9 15"/>'),
};
const TOOL_LABELS = {
  pen: 'Pen', highlighter: 'Highlighter', eraser: 'Eraser', lasso: 'Lasso select', rect: 'Rectangle select', space: 'Insert space',
};

function loadPrefs() {
  const defaults = {
    tool: 'pen', penColour: COLOURS[0], hlColour: '#fcc419', sizes: { pen: 1, highlighter: 1, eraser: 1 },
    eraseWhole: true, penSeen: false, fingerDraws: false, custom: '#20c997',
  };
  try {
    return { ...defaults, ...JSON.parse(localStorage.getItem(PREFS_KEY) || '{}') };
  } catch {
    return defaults;
  }
}

function savePrefs(prefs) {
  try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch { /* private mode */ }
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// ---------- drawing ----------

function drawStroke(ctx, s) {
  const pts = s.points;
  ctx.strokeStyle = s.color;
  ctx.fillStyle = s.color;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (s.kind === 'highlighter') {
    ctx.globalAlpha = 0.35;
    ctx.lineWidth = s.size;
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i += 1) ctx.lineTo(pts[i][0], pts[i][1]);
    if (pts.length === 1) ctx.lineTo(pts[0][0] + 0.01, pts[0][1]);
    ctx.stroke();
    ctx.globalAlpha = 1;
    return;
  }
  const width = (p) => s.size * (0.4 + 1.2 * p);
  if (pts.length === 1) {
    ctx.beginPath();
    ctx.arc(pts[0][0], pts[0][1], width(pts[0][2]) / 2, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  // Smooth through midpoints; each piece takes the pressure of its control point.
  let [px, py] = pts[0];
  for (let i = 1; i < pts.length; i += 1) {
    const [cx, cy, cp] = pts[i - 1];
    const [nx, ny] = pts[i];
    const mx = (cx + nx) / 2;
    const my = (cy + ny) / 2;
    ctx.lineWidth = width(i === 1 ? pts[0][2] : cp);
    ctx.beginPath();
    ctx.moveTo(px, py);
    if (i === 1) ctx.lineTo(mx, my);
    else ctx.quadraticCurveTo(cx, cy, mx, my);
    ctx.stroke();
    px = mx; py = my;
  }
  const last = pts[pts.length - 1];
  ctx.lineWidth = width(last[2]);
  ctx.beginPath();
  ctx.moveTo(px, py);
  ctx.lineTo(last[0], last[1]);
  ctx.stroke();
}

function drawStrokes(ctx, strokes, view) {
  for (const s of strokes) {
    if (view) {
      const b = ink.strokeBounds(s);
      if (b.maxX < view.minX || b.minX > view.maxX || b.maxY < view.minY || b.minY > view.maxY) continue;
    }
    drawStroke(ctx, s);
  }
}

// bg: an older drawing's picture kept underneath, { img, x, y, width, height }.
function renderPng(strokes, bg = null) {
  const frame = ink.exportFrame(strokes, { include: bg });
  if (!frame) return Promise.resolve(null);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(frame.width * frame.scale));
  canvas.height = Math.max(1, Math.round(frame.height * frame.scale));
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.setTransform(frame.scale, 0, 0, frame.scale, -frame.x * frame.scale, -frame.y * frame.scale);
  if (bg) ctx.drawImage(bg.img, bg.x, bg.y, bg.width, bg.height);
  drawStrokes(ctx, strokes, null);
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
}

// ---------- editor ----------

// initial: { title, strokes, background: { url, file, width?, height? } } to
// reopen a saved drawing. Resolves { title, blob, strokes, background } or null.
export function openInkEditor(sheet, initial = {}) {
  return new Promise((resolve) => {
    const prefs = loadPrefs();
    const body = sheet.open(`
      <div class="ink">
        <header class="ink-top">
          <button class="btn btn-quiet" data-cancel>Cancel</button>
          <input class="ink-title" name="title" type="text" placeholder="Title (optional)" autocomplete="off" enterkeyhint="done" aria-label="Title">
          <button class="btn btn-strong" data-save>Save</button>
        </header>
        <div class="ink-bar" role="toolbar" aria-label="Drawing tools">
          ${Object.keys(TOOL_LABELS).map((t) => `<button class="ink-btn" data-tool="${t}" aria-label="${TOOL_LABELS[t]}" title="${TOOL_LABELS[t]}">${ICONS[t]}</button>`).join('')}
          <span class="ink-sep"></span>
          <button class="ink-btn" data-undo aria-label="Undo" title="Undo">${ICONS.undo}</button>
          <button class="ink-btn" data-redo aria-label="Redo" title="Redo">${ICONS.redo}</button>
          <button class="ink-btn" data-paste aria-label="Paste" title="Paste">${ICONS.paste}</button>
          <button class="ink-btn" data-finger aria-label="Finger draws" title="Finger draws" hidden>${ICONS.finger}</button>
        </div>
        <div class="ink-opts">
          <div class="ink-sizes" role="radiogroup" aria-label="Size">
            ${[0, 1, 2].map((i) => `<button class="ink-size" data-size="${i}" role="radio" aria-label="${['Fine', 'Medium', 'Bold'][i]}"><i style="--d:${[5, 9, 14][i]}px"></i></button>`).join('')}
          </div>
          <div class="ink-erase-mode" hidden>
            <button class="chip" data-erase="whole">Whole stroke</button>
            <button class="chip" data-erase="part">Partial</button>
          </div>
          <div class="ink-colours" role="radiogroup" aria-label="Colour">
            ${COLOURS.map((c) => `<button class="ink-colour" data-colour="${c}" role="radio" style="--c:${c}" aria-label="Colour ${c}"></button>`).join('')}
            <label class="ink-colour ink-custom" style="--c:${esc(prefs.custom)}" aria-label="Custom colour"><input type="color" value="${esc(prefs.custom)}"></label>
          </div>
        </div>
        <div class="ink-stage">
          <canvas aria-label="Drawing page"></canvas>
          <div class="ink-sel" hidden>
            <button data-sel="copy">Copy</button>
            <button data-sel="cut">Cut</button>
            <button data-sel="duplicate">Duplicate</button>
            <button data-sel="delete">Delete</button>
          </div>
          <div class="ink-hint" aria-live="polite"></div>
        </div>
      </div>`, () => finish(null));

    const $ = (sel) => body.querySelector(sel);
    const stage = $('.ink-stage');
    const canvas = $('canvas');
    const ctx = canvas.getContext('2d');
    const base = document.createElement('canvas'); // committed ink for the current view
    const baseCtx = base.getContext('2d');
    const selBar = $('.ink-sel');
    const hint = $('.ink-hint');
    const titleInput = $('.ink-title');

    const history = ink.createHistory(initial.strokes ?? []);
    const startTitle = initial.title ?? '';
    let bg = null;
    let strokes = history.current; // what is shown; differs from history during a gesture
    let view = { x: 0, y: 0, z: 1 };
    let size = { w: 0, h: 0, dpr: 1 };
    let selection = []; // stroke ids
    let gesture = null;
    let baseDirty = true;
    let frame = 0;
    let done = false;
    const pointers = new Map(); // touch pointers, for scrolling and pinch

    // ----- coordinates and page extent -----

    const toPage = (e) => {
      const r = canvas.getBoundingClientRect();
      return [view.x + (e.clientX - r.left) / view.z, view.y + (e.clientY - r.top) / view.z];
    };
    const pressure = (e) => (e.pointerType === 'pen' ? (e.pressure || 0.5) : 0.5);

    function pageExtent() {
      const vw = size.w / view.z;
      const vh = size.h / view.z;
      let b = ink.unionBounds(strokes);
      if (bg) b = { maxX: Math.max(b?.maxX ?? 0, bg.x + bg.width), maxY: Math.max(b?.maxY ?? 0, bg.y + bg.height) };
      return {
        w: Math.max(vw, (b ? b.maxX : 0) + vw * 0.5),
        h: Math.max(vh * 1.5, (b ? b.maxY : 0) + vh * 0.75), // always room to keep writing below
      };
    }

    function clampView() {
      const ext = pageExtent();
      view.x = Math.min(Math.max(0, view.x), Math.max(0, ext.w - size.w / view.z));
      view.y = Math.min(Math.max(0, view.y), Math.max(0, ext.h - size.h / view.z));
    }

    // ----- rendering -----

    function resize() {
      const r = stage.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 3);
      size = { w: r.width, h: r.height, dpr };
      for (const c of [canvas, base]) {
        c.width = Math.max(1, Math.round(r.width * dpr));
        c.height = Math.max(1, Math.round(r.height * dpr));
      }
      clampView();
      baseDirty = true;
      draw();
    }

    function viewBox(pad = 0) {
      return { minX: view.x - pad, minY: view.y - pad, maxX: view.x + size.w / view.z + pad, maxY: view.y + size.h / view.z + pad };
    }
    const applyView = (c) => c.setTransform(size.dpr * view.z, 0, 0, size.dpr * view.z, -view.x * view.z * size.dpr, -view.y * view.z * size.dpr);

    function renderBase(exclude) {
      baseCtx.setTransform(1, 0, 0, 1, 0, 0);
      baseCtx.fillStyle = '#ffffff';
      baseCtx.fillRect(0, 0, base.width, base.height);
      applyView(baseCtx);
      if (bg) baseCtx.drawImage(bg.img, bg.x, bg.y, bg.width, bg.height);
      drawStrokes(baseCtx, exclude ? strokes.filter((s) => !exclude.has(s.id)) : strokes, viewBox(40));
      baseDirty = false;
    }

    function draw() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(paint);
    }

    function paint() {
      const moving = gesture?.type === 'move' ? new Set(selection) : null;
      if (baseDirty || moving) renderBase(moving);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(base, 0, 0);
      applyView(ctx);
      const unit = 1 / view.z; // one screen pixel in page units

      if (moving) {
        ctx.save();
        ctx.translate(gesture.dx, gesture.dy);
        drawStrokes(ctx, strokes.filter((s) => moving.has(s.id)), null);
        ctx.restore();
      }
      if (gesture?.type === 'ink') drawStroke(ctx, gesture.stroke);

      ctx.lineWidth = 1.5 * unit;
      ctx.setLineDash([6 * unit, 4 * unit]);
      ctx.strokeStyle = '#4263eb';
      if (gesture?.type === 'lasso' && gesture.poly.length > 1) {
        ctx.beginPath();
        gesture.poly.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
        ctx.closePath();
        ctx.fillStyle = 'rgba(66, 99, 235, 0.06)';
        ctx.fill();
        ctx.stroke();
      }
      if (gesture?.type === 'rect') {
        const { x1, y1, x2, y2 } = gesture.rect;
        ctx.fillStyle = 'rgba(66, 99, 235, 0.06)';
        ctx.fillRect(x1, y1, x2 - x1, y2 - y1);
        ctx.strokeRect(x1, y1, x2 - x1, y2 - y1);
      }
      if (gesture?.type === 'space') {
        const v = viewBox();
        ctx.strokeStyle = '#0ca678';
        ctx.fillStyle = 'rgba(12, 166, 120, 0.08)';
        if (gesture.dy > 0) ctx.fillRect(v.minX, gesture.y, v.maxX - v.minX, gesture.dy);
        for (const y of [gesture.y, gesture.y + Math.max(0, gesture.dy)]) {
          ctx.beginPath(); ctx.moveTo(v.minX, y); ctx.lineTo(v.maxX, y); ctx.stroke();
        }
      }
      const sb = selectionBounds();
      if (sb) {
        const off = moving ? [gesture.dx, gesture.dy] : [0, 0];
        ctx.strokeStyle = '#4263eb';
        ctx.strokeRect(sb.minX - 6 * unit + off[0], sb.minY - 6 * unit + off[1], sb.maxX - sb.minX + 12 * unit, sb.maxY - sb.minY + 12 * unit);
      }
      ctx.setLineDash([]);
      if (gesture?.type === 'erase' && gesture.at) {
        ctx.strokeStyle = '#5d5a66';
        ctx.lineWidth = unit;
        ctx.beginPath();
        ctx.arc(gesture.at[0], gesture.at[1], gesture.radius, 0, Math.PI * 2);
        ctx.stroke();
      }
      paintScrollbars();
      placeSelBar(sb, moving);
    }

    function paintScrollbars() {
      const ext = pageExtent();
      ctx.setTransform(size.dpr, 0, 0, size.dpr, 0, 0);
      ctx.fillStyle = 'rgba(28, 27, 34, 0.28)';
      const vh = size.h / view.z;
      const vw = size.w / view.z;
      if (ext.h > vh + 1) {
        const len = Math.max(24, (size.h * vh) / ext.h);
        const top = ((size.h - len) * view.y) / (ext.h - vh);
        ctx.fillRect(size.w - 5, top, 3, len);
      }
      if (ext.w > vw + 1) {
        const len = Math.max(24, (size.w * vw) / ext.w);
        const left = ((size.w - len) * view.x) / (ext.w - vw);
        ctx.fillRect(left, size.h - 5, len, 3);
      }
    }

    // ----- selection -----

    function selectionBounds() {
      if (!selection.length) return null;
      const set = new Set(selection);
      return ink.unionBounds(strokes.filter((s) => set.has(s.id)));
    }

    function placeSelBar(sb, moving) {
      const show = Boolean(sb) && !gesture;
      selBar.hidden = !show;
      if (!show || moving) return;
      const left = (sb.minX - view.x) * view.z;
      const top = (sb.minY - view.y) * view.z - 52;
      const bottom = (sb.maxY - view.y) * view.z + 12;
      const barW = selBar.offsetWidth;
      selBar.style.left = `${Math.min(Math.max(8, left), size.w - barW - 8)}px`;
      selBar.style.top = `${top >= 8 ? top : Math.min(bottom, size.h - 52)}px`;
    }

    function setSelection(ids) {
      selection = ids;
      draw();
    }

    function selectionHit(x, y) {
      const sb = selectionBounds();
      const pad = 10 / view.z;
      return sb && x >= sb.minX - pad && x <= sb.maxX + pad && y >= sb.minY - pad && y <= sb.maxY + pad;
    }

    // ----- edits -----

    function commit(next) {
      if (next === history.current) { strokes = next; draw(); return; }
      history.push(next);
      strokes = next;
      const alive = new Set(strokes.map((s) => s.id));
      selection = selection.filter((id) => alive.has(id));
      baseDirty = true;
      updateButtons();
      draw();
    }

    function undo() { strokes = history.undo(); selection = []; baseDirty = true; updateButtons(); draw(); }
    function redo() { strokes = history.redo(); selection = []; baseDirty = true; updateButtons(); draw(); }

    function selectedStrokes() {
      const set = new Set(selection);
      return strokes.filter((s) => set.has(s.id));
    }

    async function copySelection() {
      clipboard = selectedStrokes();
      updateButtons();
      flash('Copied');
      // Best effort: also put a picture on the system clipboard.
      try {
        if (navigator.clipboard?.write && typeof ClipboardItem !== 'undefined') {
          await navigator.clipboard.write([new ClipboardItem({ 'image/png': renderPng(clipboard) })]);
        }
      } catch { /* not allowed here; the in-app copy still works */ }
    }

    function paste() {
      if (!clipboard.length) return;
      const b = ink.unionBounds(clipboard);
      const vb = viewBox();
      const inView = b.minX >= vb.minX && b.maxX <= vb.maxX && b.minY >= vb.minY && b.maxY <= vb.maxY;
      // Paste just beside the original when it is on screen, otherwise at the middle of the view.
      const dx = inView ? 24 : vb.minX + (vb.maxX - vb.minX - (b.maxX - b.minX)) / 2 - b.minX;
      const dy = inView ? 24 : vb.minY + (vb.maxY - vb.minY - (b.maxY - b.minY)) / 2 - b.minY;
      const copies = ink.cloneStrokes(clipboard, dx, dy);
      commit([...strokes, ...copies]);
      setSelection(copies.map((s) => s.id));
    }

    function selectionAction(action) {
      if (!selection.length) return;
      if (action === 'copy') copySelection();
      if (action === 'cut') { clipboard = selectedStrokes(); commit(ink.removeStrokes(strokes, selection)); selection = []; updateButtons(); draw(); }
      if (action === 'delete') { commit(ink.removeStrokes(strokes, selection)); selection = []; draw(); }
      if (action === 'duplicate') {
        const copies = ink.cloneStrokes(selectedStrokes(), 24, 24);
        commit([...strokes, ...copies]);
        setSelection(copies.map((s) => s.id));
      }
    }

    function flash(text) {
      hint.textContent = text;
      hint.classList.add('show');
      clearTimeout(flash.t);
      flash.t = setTimeout(() => hint.classList.remove('show'), 1200);
    }

    // ----- toolbar state -----

    const currentColour = () => (prefs.tool === 'highlighter' ? prefs.hlColour : prefs.penColour);

    function updateButtons() {
      body.querySelectorAll('[data-tool]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tool === prefs.tool)));
      $('[data-undo]').disabled = !history.canUndo;
      $('[data-redo]').disabled = !history.canRedo;
      $('[data-paste]').disabled = !clipboard.length;
      const finger = $('[data-finger]');
      finger.hidden = !prefs.penSeen;
      finger.setAttribute('aria-pressed', String(prefs.fingerDraws));
      const sizeKey = SIZES[prefs.tool] ? prefs.tool : null;
      $('.ink-sizes').hidden = !sizeKey || (prefs.tool === 'eraser' && prefs.eraseWhole);
      body.querySelectorAll('[data-size]').forEach((b) => b.setAttribute('aria-checked', String(sizeKey && prefs.sizes[sizeKey] === Number(b.dataset.size))));
      $('.ink-erase-mode').hidden = prefs.tool !== 'eraser';
      body.querySelectorAll('[data-erase]').forEach((b) => b.classList.toggle('on', (b.dataset.erase === 'whole') === prefs.eraseWhole));
      const colourTool = prefs.tool === 'pen' || prefs.tool === 'highlighter' || selection.length > 0;
      $('.ink-colours').hidden = !colourTool;
      const colour = currentColour();
      let matched = false;
      body.querySelectorAll('[data-colour]').forEach((b) => {
        const on = b.dataset.colour === colour;
        matched ||= on;
        b.setAttribute('aria-checked', String(on));
      });
      $('.ink-custom').classList.toggle('on', !matched);
      canvas.dataset.tool = prefs.tool;
      savePrefs(prefs);
    }

    function pickColour(colour) {
      if (selection.length) {
        commit(ink.recolorStrokes(strokes, selection, colour));
        return;
      }
      if (prefs.tool === 'highlighter') prefs.hlColour = colour;
      else prefs.penColour = colour;
      if (prefs.tool !== 'pen' && prefs.tool !== 'highlighter') prefs.tool = 'pen';
      updateButtons();
    }

    // ----- pointer input -----

    function startPan() {
      const pts = [...pointers.values()];
      const cx = pts.reduce((a, p) => a + p.x, 0) / pts.length;
      const cy = pts.reduce((a, p) => a + p.y, 0) / pts.length;
      const dist = pts.length > 1 ? Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) : 0;
      gesture = { type: 'pan', cx, cy, dist, view: { ...view } };
    }

    function updatePan() {
      const pts = [...pointers.values()];
      const r = canvas.getBoundingClientRect();
      const cx = pts.reduce((a, p) => a + p.x, 0) / pts.length;
      const cy = pts.reduce((a, p) => a + p.y, 0) / pts.length;
      const g = gesture;
      let z = g.view.z;
      if (pts.length > 1 && g.dist > 0) {
        z = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, g.view.z * (Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) / g.dist)));
      }
      // Keep the page point that started under the fingers under the fingers.
      const anchorX = g.view.x + (g.cx - r.left) / g.view.z;
      const anchorY = g.view.y + (g.cy - r.top) / g.view.z;
      view = { z, x: anchorX - (cx - r.left) / z, y: anchorY - (cy - r.top) / z };
      clampView();
      baseDirty = true;
      draw();
    }

    function zoomAt(clientX, clientY, factor) {
      const r = canvas.getBoundingClientRect();
      const z = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, view.z * factor));
      const px = view.x + (clientX - r.left) / view.z;
      const py = view.y + (clientY - r.top) / view.z;
      view = { z, x: px - (clientX - r.left) / z, y: py - (clientY - r.top) / z };
      clampView();
      baseDirty = true;
      draw();
    }

    function eraseAt(x, y) {
      const fn = gesture.whole ? ink.eraseStrokes : ink.erasePoints;
      // Fill the gap since the last sample so a quick swipe cannot skip ink.
      const [fx, fy] = gesture.at ?? [x, y];
      const steps = Math.max(1, Math.ceil(Math.hypot(x - fx, y - fy) / (gesture.radius * 0.75)));
      for (let i = 1; i <= steps; i += 1) {
        strokes = fn(strokes, fx + ((x - fx) * i) / steps, fy + ((y - fy) * i) / steps, gesture.radius);
      }
      gesture.at = [x, y];
      baseDirty = true;
      draw();
    }

    function beginTool(e) {
      const [x, y] = toPage(e);
      const barrelEraser = (e.buttons & 32) === 32;
      const tool = barrelEraser ? 'eraser' : prefs.tool;

      if (selection.length && selectionHit(x, y) && tool !== 'eraser') {
        gesture = { type: 'move', start: [x, y], dx: 0, dy: 0, id: e.pointerId };
        draw();
        return;
      }
      if (selection.length) { selection = []; updateButtons(); }

      if (tool === 'pen' || tool === 'highlighter') {
        gesture = {
          type: 'ink', id: e.pointerId,
          stroke: { id: ink.newId(), kind: tool, color: currentColour(), size: SIZES[tool][prefs.sizes[tool]], points: [[x, y, pressure(e)]] },
        };
      } else if (tool === 'eraser') {
        const whole = prefs.eraseWhole || barrelEraser;
        gesture = { type: 'erase', id: e.pointerId, whole, radius: (whole ? 8 : SIZES.eraser[prefs.sizes.eraser]) / view.z };
        eraseAt(x, y);
      } else if (tool === 'lasso') {
        gesture = { type: 'lasso', id: e.pointerId, poly: [[x, y]] };
      } else if (tool === 'rect') {
        gesture = { type: 'rect', id: e.pointerId, rect: { x1: x, y1: y, x2: x, y2: y } };
      } else if (tool === 'space') {
        gesture = { type: 'space', id: e.pointerId, y, start: y, dy: 0 };
        strokes = history.current;
      }
      draw();
    }

    function moveTool(e) {
      const events = e.getCoalescedEvents?.() ?? [];
      const list = events.length ? events : [e];
      const g = gesture;
      for (const ev of list) {
        const [x, y] = toPage(ev);
        if (g.type === 'ink') {
          const last = g.stroke.points[g.stroke.points.length - 1];
          if (Math.hypot(x - last[0], y - last[1]) * view.z >= 0.75) g.stroke.points.push([x, y, pressure(ev)]);
        } else if (g.type === 'erase') eraseAt(x, y);
        else if (g.type === 'lasso') g.poly.push([x, y]);
        else if (g.type === 'rect') { g.rect.x2 = x; g.rect.y2 = y; }
        else if (g.type === 'move') { g.dx = x - g.start[0]; g.dy = y - g.start[1]; }
        else if (g.type === 'space') {
          g.dy = ink.clampSpace(history.current, g.y, y - g.start);
          strokes = ink.insertSpace(history.current, g.y, g.dy);
          baseDirty = true;
        }
      }
      autoScroll(e);
      draw();
    }

    // Drawing near the bottom edge scrolls the page so you can keep going.
    function autoScroll(e) {
      if (!gesture || gesture.type === 'pan') return;
      const r = canvas.getBoundingClientRect();
      const edge = 28;
      let dy = 0;
      if (e.clientY > r.bottom - edge) dy = 6;
      else if (e.clientY < r.top + edge && view.y > 0) dy = -6;
      if (!dy) return;
      view.y += dy / view.z;
      clampView();
      baseDirty = true;
    }

    function endTool(cancelled) {
      const g = gesture;
      gesture = null;
      if (!g) return;
      if (cancelled) {
        strokes = history.current;
        baseDirty = true;
        draw();
        return;
      }
      if (g.type === 'ink') commit([...history.current, g.stroke]);
      else if (g.type === 'erase') commit(strokes);
      else if (g.type === 'lasso') { setSelection(ink.selectInLasso(strokes, g.poly)); updateButtons(); }
      else if (g.type === 'rect') { setSelection(ink.selectInRect(strokes, g.rect)); updateButtons(); }
      else if (g.type === 'move') commit(ink.moveStrokes(strokes, selection, g.dx, g.dy));
      else if (g.type === 'space') commit(strokes);
      if (selection.length && (g.type === 'lasso' || g.type === 'rect')) flash(`${selection.length} selected`);
      draw();
    }

    canvas.addEventListener('pointerdown', (e) => {
      if (done) return;
      if (e.pointerType === 'pen' && !prefs.penSeen) {
        prefs.penSeen = true;
        updateButtons();
        flash('Pen draws, finger scrolls');
      }
      try { canvas.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
      if (e.pointerType === 'mouse' && e.button === 1) {
        pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        startPan();
        return;
      }
      if (e.pointerType === 'touch') {
        if (gesture?.pt === 'pen') return; // palm resting while the pen writes
        pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (pointers.size > 1 || !isFingerTool()) {
          if (gesture && gesture.type !== 'pan') endTool(true); // second finger: it was a scroll, not ink
          startPan();
          return;
        }
      } else if (gesture?.type === 'pan') {
        pointers.clear(); // the pen wins over a resting hand
        gesture = null;
      }
      if (e.pointerType !== 'mouse' || e.button === 0 || e.button === 5) {
        beginTool(e);
        if (gesture) gesture.pt = e.pointerType;
      }
    });

    function isFingerTool() {
      return !prefs.penSeen || prefs.fingerDraws;
    }

    canvas.addEventListener('pointermove', (e) => {
      if (pointers.has(e.pointerId)) {
        pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (gesture?.type === 'pan') updatePan();
        return;
      }
      if (gesture && gesture.type !== 'pan' && gesture.id === e.pointerId) moveTool(e);
    });

    const lift = (e) => {
      if (pointers.has(e.pointerId)) {
        pointers.delete(e.pointerId);
        if (gesture?.type === 'pan') {
          if (pointers.size) startPan();
          else { gesture = null; draw(); }
        }
        if (gesture?.id === e.pointerId) endTool(e.type === 'pointercancel');
        return;
      }
      if (gesture?.id === e.pointerId) endTool(e.type === 'pointercancel');
    };
    canvas.addEventListener('pointerup', lift);
    canvas.addEventListener('pointercancel', lift);

    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) {
        zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * 0.01));
        return;
      }
      view.x += (e.shiftKey ? e.deltaY : e.deltaX) / view.z;
      view.y += (e.shiftKey ? 0 : e.deltaY) / view.z;
      clampView();
      baseDirty = true;
      draw();
    }, { passive: false });

    // Safari pinch on a trackpad.
    let gestureZoom = 1;
    canvas.addEventListener('gesturestart', (e) => { e.preventDefault(); gestureZoom = 1; });
    canvas.addEventListener('gesturechange', (e) => {
      e.preventDefault();
      zoomAt(e.clientX, e.clientY, e.scale / gestureZoom);
      gestureZoom = e.scale;
    });

    // ----- toolbar wiring -----

    body.querySelectorAll('[data-tool]').forEach((b) => b.addEventListener('click', () => {
      prefs.tool = b.dataset.tool;
      if (prefs.tool !== 'lasso' && prefs.tool !== 'rect') selection = [];
      updateButtons();
      draw();
      const tips = { space: 'Drag down to add space, up to remove it', lasso: 'Draw round what you want', rect: 'Drag a box round what you want' };
      if (tips[prefs.tool]) flash(tips[prefs.tool]);
    }));
    body.querySelectorAll('[data-size]').forEach((b) => b.addEventListener('click', () => {
      prefs.sizes[prefs.tool] = Number(b.dataset.size);
      updateButtons();
    }));
    body.querySelectorAll('[data-erase]').forEach((b) => b.addEventListener('click', () => {
      prefs.eraseWhole = b.dataset.erase === 'whole';
      updateButtons();
    }));
    body.querySelectorAll('[data-colour]').forEach((b) => b.addEventListener('click', () => pickColour(b.dataset.colour)));
    const customInput = $('.ink-custom input');
    customInput.addEventListener('input', () => {
      prefs.custom = customInput.value;
      $('.ink-custom').style.setProperty('--c', prefs.custom);
    });
    customInput.addEventListener('change', () => pickColour(customInput.value));
    $('[data-undo]').addEventListener('click', undo);
    $('[data-redo]').addEventListener('click', redo);
    $('[data-paste]').addEventListener('click', paste);
    $('[data-finger]').addEventListener('click', () => {
      prefs.fingerDraws = !prefs.fingerDraws;
      updateButtons();
      flash(prefs.fingerDraws ? 'Finger draws' : 'Finger scrolls');
    });
    selBar.addEventListener('click', (e) => {
      const action = e.target.closest('[data-sel]')?.dataset.sel;
      if (action) selectionAction(action);
    });
    titleInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') titleInput.blur(); });

    // ----- keyboard -----

    function onKey(e) {
      if (done) return;
      const typing = e.target === titleInput;
      const mod = e.metaKey || e.ctrlKey;
      if (e.key === 'Escape') {
        e.stopImmediatePropagation();
        e.preventDefault();
        if (selection.length) { selection = []; updateButtons(); draw(); } else cancel();
        return;
      }
      if (typing) return;
      const key = e.key.toLowerCase();
      if (mod && key === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); } else if (mod && key === 'y') { e.preventDefault(); redo(); } else if (mod && key === 'c' && selection.length) { e.preventDefault(); selectionAction('copy'); } else if (mod && key === 'x' && selection.length) { e.preventDefault(); selectionAction('cut'); } else if (mod && key === 'v' && clipboard.length) { e.preventDefault(); paste(); } else if (mod && key === 'a') { e.preventDefault(); setSelection(strokes.map((s) => s.id)); updateButtons(); } else if ((e.key === 'Delete' || e.key === 'Backspace') && selection.length) { e.preventDefault(); selectionAction('delete'); }
    }
    document.addEventListener('keydown', onKey, true);

    // ----- finish -----

    const observer = new ResizeObserver(resize);
    observer.observe(stage);

    function finish(value) {
      if (done) return;
      done = true;
      observer.disconnect();
      document.removeEventListener('keydown', onKey, true);
      cancelAnimationFrame(frame);
      resolve(value);
    }

    function cancel() {
      const hasWork = history.canUndo || titleInput.value.trim() !== startTitle;
      // eslint-disable-next-line no-alert
      if (hasWork && !window.confirm('Discard this drawing?')) return;
      sheet.close();
      finish(null);
    }

    $('[data-cancel]').addEventListener('click', cancel);
    $('[data-save]').addEventListener('click', async () => {
      const title = titleInput.value.trim();
      const finalStrokes = history.current;
      if (initial.background && !bg) { flash('The earlier picture has not loaded yet'); return; }
      const unchanged = !history.canUndo && title === startTitle;
      if (unchanged || (!finalStrokes.length && !bg && !title)) { sheet.close(); finish(null); return; }
      const blob = finalStrokes.length || bg ? await renderPng(finalStrokes, bg) : null;
      sheet.close({ silent: true });
      finish({
        title,
        blob,
        strokes: finalStrokes,
        background: bg ? { file: bg.file, x: bg.x, y: bg.y, width: bg.width, height: bg.height } : null,
      });
    });

    titleInput.value = startTitle;
    if (initial.background?.url) {
      const img = new Image();
      img.onload = () => {
        const b = initial.background;
        // Older pictures were saved at about twice screen size.
        bg = { img, file: b.file, x: b.x ?? 0, y: b.y ?? 0, width: b.width ?? img.naturalWidth / 2, height: b.height ?? img.naturalHeight / 2 };
        baseDirty = true;
        draw();
      };
      img.src = initial.background.url;
    }
    updateButtons();
    resize();
  });
}
