// The four ways in: type, speak, photo, draw. Each resolves to
// { text, blob, mediaType, remindAt, asTask, timeframe } or null when cancelled, and
// rejects with { code: 'denied' | 'unsupported' } when the device says no.

import { reminderPicker } from './views.js';
import { openInkEditor } from './ink-editor.js';
import { serialize } from './ink.js';
import { TIMEFRAMES, TIMEFRAME_LABEL } from './tasks.js';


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
        <div class="field" data-timeframes hidden>
          <span class="field-label">When?</span>
          <div class="chips">
            ${TIMEFRAMES.map((t) => `<button type="button" class="chip${t === 'today' ? ' on' : ''}" data-timeframe="${t}" aria-pressed="${t === 'today'}">${TIMEFRAME_LABEL[t]}</button>`).join('')}
          </div>
        </div>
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
    // "Save as task" without a reminder first asks "When?", then saves.
    const timeframes = form.querySelector('[data-timeframes]');
    let timeframe = 'today';
    let taskMode = false;
    const syncTimeframes = () => { timeframes.hidden = !taskMode || Boolean(form.remindAt.value); };
    form.querySelectorAll('[data-timeframe]').forEach((chip) => {
      chip.addEventListener('click', () => {
        timeframe = chip.dataset.timeframe;
        form.querySelectorAll('[data-timeframe]').forEach((c) => {
          c.classList.toggle('on', c === chip);
          c.setAttribute('aria-pressed', String(c === chip));
        });
      });
    });
    form.querySelectorAll('[data-remind]').forEach((chip) => chip.addEventListener('click', syncTimeframes));
    form.remindAt.addEventListener('input', syncTimeframes);
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const text = form.text.value.trim();
      if (!text) { form.text.focus(); return; }
      const remindAt = toIso(form.remindAt.value);
      const wantsTask = event.submitter?.value === 'task';
      if (wantsTask && !remindAt && !taskMode) { taskMode = true; syncTimeframes(); return; }
      sheet.close();
      resolve({
        text, blob: null, mediaType: null, remindAt,
        asTask: wantsTask || Boolean(remindAt),
        timeframe: remindAt ? null : timeframe,
      });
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

// Full-screen ink page; the optional title becomes the note's text. `ink`
// carries the strokes so the drawing can be opened and edited again.
export async function captureDrawing(sheet, initial) {
  const result = await openInkEditor(sheet, initial);
  if (!result) return null;
  return {
    text: result.title,
    blob: result.blob,
    mediaType: result.blob ? 'drawing' : null,
    ink: result.blob ? serialize(result.strokes, result.background) : null,
    remindAt: null,
    asTask: false,
  };
}
