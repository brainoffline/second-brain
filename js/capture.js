// The four ways in: type, speak, photo, draw. Each resolves to
// { text, blob, mediaType, remindAt, asTask } or null when cancelled, and
// rejects with { code: 'denied' | 'unsupported' } when the device says no.

import { reminderPicker } from './views.js';

const toIso = (local) => (local ? new Date(local).toISOString() : null);

export function wireReminderChips(root) {
  root.querySelectorAll('[data-remind]').forEach((chip) => {
    chip.addEventListener('click', () => {
      root.querySelector('input[name="remindAt"]').value = chip.dataset.remind;
      root.querySelectorAll('[data-remind]').forEach((c) => c.classList.toggle('on', c === chip));
    });
  });
}

export function captureText(sheet, now) {
  return new Promise((resolve) => {
    const body = sheet.open(`
      <form class="sheet-body" data-form="capture-text">
        <label class="field"><span class="field-label">What's on your mind?</span>
          <input name="text" autocomplete="off" enterkeyhint="done" placeholder="Book car service"></label>
        ${reminderPicker(now, null)}
        <div class="actions">
          <button class="btn btn-strong" type="submit" name="as" value="inbox">Save</button>
          <button class="btn" type="submit" name="as" value="task">Save as task</button>
          <button class="btn btn-quiet" type="button" data-cancel>Cancel</button>
        </div>
      </form>`, () => resolve(null));
    wireReminderChips(body);
    const form = body.querySelector('form');
    form.querySelector('input[name="text"]').focus();
    form.querySelector('[data-cancel]').addEventListener('click', () => { sheet.close(); resolve(null); });
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const text = form.text.value.trim();
      if (!text) { form.text.focus(); return; }
      const remindAt = toIso(form.remindAt.value);
      const asTask = event.submitter?.value === 'task' || Boolean(remindAt);
      sheet.close();
      resolve({ text, blob: null, mediaType: null, remindAt, asTask });
    });
  });
}

function pickAudioType() {
  if (typeof MediaRecorder === 'undefined') return null;
  return ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'].find((t) => MediaRecorder.isTypeSupported(t)) ?? '';
}

export async function captureAudio(sheet) {
  const type = pickAudioType();
  if (type === null || !navigator.mediaDevices?.getUserMedia) throw { code: 'unsupported' };
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch {
    throw { code: 'denied' };
  }
  return new Promise((resolve) => {
    const recorder = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
    const chunks = [];
    let cancelled = false;
    const started = Date.now();
    const stopTracks = () => stream.getTracks().forEach((t) => t.stop());
    const body = sheet.open(`
      <div class="sheet-body record-body">
        <div class="pulse" aria-hidden="true"></div>
        <div class="record-time" aria-live="off">0:00</div>
        <div class="actions">
          <button class="btn btn-strong" data-stop>Stop and save</button>
          <button class="btn btn-quiet" data-cancel>Cancel</button>
        </div>
      </div>`, () => { cancelled = true; if (recorder.state !== 'inactive') recorder.stop(); else resolve(null); });
    const clock = body.querySelector('.record-time');
    const timer = setInterval(() => {
      const s = Math.floor((Date.now() - started) / 1000);
      clock.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    }, 500);
    recorder.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
    recorder.onstop = () => {
      clearInterval(timer);
      stopTracks();
      if (body.isConnected) sheet.close(); // the phone ended the recording itself
      if (cancelled || !chunks.length) { resolve(null); return; }
      const blob = new Blob(chunks, { type: recorder.mimeType || type || 'audio/webm' });
      resolve({ text: '', blob, mediaType: 'audio', remindAt: null, asTask: false });
    };
    const stop = () => { if (recorder.state !== 'inactive') recorder.stop(); };
    body.querySelector('[data-stop]').addEventListener('click', () => { stop(); sheet.close(); });
    body.querySelector('[data-cancel]').addEventListener('click', () => {
      cancelled = true;
      stop();
      sheet.close();
    });
    recorder.start(1000);
  });
}

// Must be called directly from a tap so the file picker is allowed to open.
export function capturePhoto() {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.hidden = true;
    document.body.append(input); // some iPhones ignore a detached input
    const done = (value) => { input.remove(); resolve(value); };
    input.addEventListener('change', () => {
      const file = input.files?.[0];
      done(file ? { text: '', blob: file, mediaType: 'photo', remindAt: null, asTask: false } : null);
    });
    input.addEventListener('cancel', () => done(null));
    input.click();
  });
}

export function captureDrawing(sheet, colours) {
  return new Promise((resolve) => {
    const body = sheet.open(`
      <div class="sheet-body draw-body">
        <canvas class="pad" aria-label="Drawing area"></canvas>
        <div class="swatches">
          ${['#1c1b22', ...colours].map((c, i) => `<button class="swatch${i === 0 ? ' on' : ''}" data-colour="${c}" style="background:${c}" aria-label="Colour ${i + 1}"></button>`).join('')}
        </div>
        <div class="actions">
          <button class="btn btn-strong" data-save>Save</button>
          <button class="btn" data-clear>Clear</button>
          <button class="btn btn-quiet" data-cancel>Cancel</button>
        </div>
      </div>`, () => resolve(null));
    const canvas = body.querySelector('canvas');
    const ratio = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    canvas.width = Math.round(rect.width * ratio);
    canvas.height = Math.round(rect.height * ratio);
    const ctx = canvas.getContext('2d');
    ctx.scale(ratio, ratio);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const wipe = () => { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, rect.width, rect.height); };
    wipe();
    let colour = '#1c1b22';
    let last = null;
    let dirty = false;
    const point = (event) => {
      const box = canvas.getBoundingClientRect();
      return { x: event.clientX - box.left, y: event.clientY - box.top, p: event.pressure || 0.5 };
    };
    canvas.addEventListener('pointerdown', (event) => {
      canvas.setPointerCapture(event.pointerId);
      last = point(event);
    });
    canvas.addEventListener('pointermove', (event) => {
      if (!last) return;
      const events = event.getCoalescedEvents?.() ?? [event];
      for (const e of events.length ? events : [event]) {
        const next = point(e);
        ctx.strokeStyle = colour;
        ctx.lineWidth = 1.5 + next.p * 5;
        ctx.beginPath();
        ctx.moveTo(last.x, last.y);
        ctx.lineTo(next.x, next.y);
        ctx.stroke();
        last = next;
        dirty = true;
      }
    });
    const lift = () => { last = null; };
    canvas.addEventListener('pointerup', lift);
    canvas.addEventListener('pointercancel', lift);
    body.querySelectorAll('.swatch').forEach((swatch) => swatch.addEventListener('click', () => {
      colour = swatch.dataset.colour;
      body.querySelectorAll('.swatch').forEach((s) => s.classList.toggle('on', s === swatch));
    }));
    body.querySelector('[data-clear]').addEventListener('click', () => { wipe(); dirty = false; });
    body.querySelector('[data-cancel]').addEventListener('click', () => { sheet.close(); resolve(null); });
    body.querySelector('[data-save]').addEventListener('click', () => {
      if (!dirty) { sheet.close(); resolve(null); return; }
      canvas.toBlob((blob) => {
        sheet.close({ silent: true });
        resolve({ text: '', blob, mediaType: 'drawing', remindAt: null, asTask: false });
      }, 'image/png');
    });
  });
}
