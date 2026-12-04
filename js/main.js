import config from './config.js';
import * as model from './model.js';
import { createStore } from './store.js';
import { createIdbCache } from './idb.js';
import { createLocalBackend } from './backends/local.js';
import { dailyTheme } from './art.js';
import * as views from './views.js';
import * as capture from './capture.js';

const SETTINGS_ID = 'settings';
const app = document.getElementById('app');
const overlay = document.getElementById('overlay');
const toastEl = document.getElementById('toast');

const state = { view: 'home', showAllNow: false, authProblem: false, googleNeeded: false };
const cache = createIdbCache('secondbrain-cache');
let store;
let msAuth = null;
let reminders = null; // { set, clear, connect, hasToken }
let theme;

// ---------- small UI helpers ----------

function toast(text) {
  toastEl.textContent = text;
  toastEl.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => toastEl.classList.remove('show'), 2600);
}

// A sheet's onDismiss runs only when the person dismisses it (backdrop or
// Escape), never on a programmatic close().
const sheet = {
  onDismiss: null,
  open(html, onDismiss) {
    overlay.innerHTML = `<div class="backdrop"><div class="sheet" role="dialog" aria-modal="true">${html}</div></div>`;
    sheet.onDismiss = onDismiss ?? null;
    resolveMedia(overlay);
    return overlay.querySelector('.sheet');
  },
  close() {
    overlay.innerHTML = '';
    sheet.onDismiss = null;
  },
  dismiss() {
    const fn = sheet.onDismiss;
    sheet.close();
    fn?.();
  },
};

overlay.addEventListener('click', (event) => {
  if (event.target.classList.contains('backdrop')) sheet.dismiss();
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && overlay.firstChild) sheet.dismiss();
});

function burst(x, y) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const colours = theme.palette.accents;
  for (let i = 0; i < 10; i += 1) {
    const bit = document.createElement('i');
    bit.className = 'bit';
    const angle = (Math.PI * 2 * i) / 10;
    bit.style.cssText = `left:${x}px;top:${y}px;background:${colours[i % 4]};--dx:${Math.cos(angle) * 46}px;--dy:${Math.sin(angle) * 46}px`;
    document.body.append(bit);
    setTimeout(() => bit.remove(), 700);
  }
}

const mediaUrls = new Map();
function resolveMedia(root) {
  root.querySelectorAll('[data-media]').forEach(async (el) => {
    const file = el.dataset.media;
    try {
      if (!mediaUrls.has(file)) {
        mediaUrls.set(file, await store.mediaUrl(file, (blob) => URL.createObjectURL(blob)));
      }
      if (mediaUrls.get(file)) el.src = mediaUrls.get(file);
    } catch {
      mediaUrls.delete(file);
    }
  });
}

// ---------- data helpers ----------

const items = () => store.all().filter((item) => item.kind !== 'settings');
const STORAGE_FULL = 'Could not save on this device. Its storage may be full.';
const save = (item) => {
  store.save(item).then(processReminders).catch(() => toast(STORAGE_FULL));
};

function settings() {
  return store.get(SETTINGS_ID) ?? { id: SETTINGS_ID, kind: 'settings', updatedAt: new Date(0).toISOString() };
}

function housekeeping() {
  const now = new Date();
  for (const parked of model.autoPark(items(), now)) save(parked);
  // Only the one actually shown is marked as offered, so none is parked unseen.
  const [shown] = model.missedReminders(items(), now);
  if (shown && shown.missedOfferedOn === null) save(model.markOffered(shown, now));
}

// ---------- reminders (Google Calendar) ----------

async function reminderQueue() { return (await cache.get('reminderQueue')) ?? []; }

async function queueReminder(id) {
  const queue = await reminderQueue();
  if (!queue.includes(id)) await cache.set('reminderQueue', [...queue, id]);
  processReminders();
}

// One run at a time: overlapping runs would create duplicate events.
let reminderRun = Promise.resolve();
function processReminders() {
  reminderRun = reminderRun.then(runReminders, runReminders);
  return reminderRun;
}

async function runReminders() {
  if (!reminders) return;
  const queue = await reminderQueue();
  if (!queue.length) return;
  if (!reminders.hasToken()) {
    state.googleNeeded = true;
    render();
    return;
  }
  state.googleNeeded = false;
  for (const id of queue) {
    const item = store.get(id);
    try {
      if (item) {
        const wants = item.kind === 'task' && item.state !== 'done' && item.remindAt;
        if (wants) {
          const eventId = await reminders.set(item);
          if (eventId !== item.calendarEventId) {
            await store.save(model.updateTask(store.get(id), { calendarEventId: eventId }, new Date()));
          }
        } else if (item.calendarEventId) {
          await reminders.clear(item.calendarEventId);
          await store.save(model.updateTask(store.get(id), { calendarEventId: null }, new Date()));
        }
      }
      await cache.set('reminderQueue', (await reminderQueue()).filter((q) => q !== id));
    } catch (error) {
      if (error?.code === 'auth') { state.googleNeeded = true; break; }
      // Any other failure: leave it queued for the next sync and carry on.
    }
  }
  render();
}

function saveTask(next, previous) {
  save(next);
  const changed = !previous
    || previous.remindAt !== next.remindAt
    || previous.state !== next.state
    || previous.text !== next.text
    || previous.firstStep !== next.firstStep;
  if (!changed || !(next.remindAt || next.calendarEventId)) return false;
  queueReminder(next.id);
  // Say so plainly when the alert cannot go out yet; never imply it was sent.
  if (next.remindAt && next.state !== 'done') {
    if (!reminders) { toast('Saved. Reminder alerts are not connected yet.'); return true; }
    if (!reminders.hasToken()) { toast('Saved. Tap "Connect Google Calendar" above to send the alert.'); return true; }
  }
  return false;
}

// ---------- rendering ----------

function statusLine() {
  if (state.authProblem) return `<button class="status-btn" data-action="ms-signin">Sign in to OneDrive again</button>`;
  if (msAuth && !msAuth.isSignedIn()) return `<button class="status-btn" data-action="ms-signin">Sign in to OneDrive</button>`;
  const parts = [];
  if (!msAuth) parts.push('Saved on this device only');
  else if (store.pending()) parts.push('Saving to OneDrive when online');
  if (state.googleNeeded) parts.push(`<button class="status-btn" data-action="google-connect">Connect Google Calendar for reminders</button>`);
  return parts.join(' · ');
}

let renderQueued = false;
function render() {
  if (renderQueued) return;
  renderQueued = true;
  queueMicrotask(() => {
    renderQueued = false;
    const now = new Date();
    const all = items();
    const view = {
      home: () => views.home(all, now, state),
      inbox: () => views.inbox(all),
      later: () => views.later(all, now),
      notes: () => views.notes(all),
    }[state.view]();
    app.innerHTML = `${views.header(theme, now, statusLine())}${views.captureBar()}<main>${view}</main>${views.bottomNav(state.view, all)}`;
    resolveMedia(app);
  });
}

function applyTheme() {
  theme = dailyTheme(model.localDay(new Date()));
  const root = document.documentElement.style;
  root.setProperty('--day-bg', theme.palette.bg);
  root.setProperty('--day-ink', theme.palette.ink);
  theme.palette.accents.forEach((colour, i) => root.setProperty(`--a${i + 1}`, colour));
  document.querySelector('meta[name="theme-color"]')?.remove();
  const meta = document.createElement('meta');
  meta.name = 'theme-color';
  meta.content = theme.palette.bg;
  document.head.append(meta);
}

// ---------- capture ----------

const DENIED = {
  audio: 'Microphone access is off. You can still type, add a photo or draw.',
  photo: 'Camera access is off. You can still type, speak or draw.',
};
const EXT = { 'audio/mp4': 'm4a', 'audio/webm': 'webm', 'image/png': 'png', 'image/jpeg': 'jpg', 'image/heic': 'heic', 'image/heif': 'heic', 'image/webp': 'webp', 'image/gif': 'gif' };

async function runCapture(kind) {
  let result;
  try {
    const now = new Date();
    if (kind === 'type') result = await capture.captureText(sheet, now);
    if (kind === 'audio') result = await capture.captureAudio(sheet);
    if (kind === 'photo') result = await capture.capturePhoto();
    if (kind === 'draw') result = await capture.captureDrawing(sheet, theme.palette.accents);
  } catch (error) {
    sheet.close();
    toast(error?.code === 'denied' ? DENIED[kind] ?? 'That is switched off on this device.' : 'This device cannot do that here. The other ways in still work.');
    return;
  }
  if (!result) return;
  const now = new Date();
  const id = crypto.randomUUID();
  let media = null;
  if (result.blob) {
    const type = result.blob.type.split(';')[0];
    const file = `${id}.${EXT[type] ?? 'bin'}`;
    media = { type: result.mediaType, file };
    try {
      await store.saveMedia(file, result.blob);
    } catch {
      toast(STORAGE_FULL);
      return;
    }
  }
  let item = model.newItem({ text: result.text, media, remindAt: result.remindAt }, now, id);
  if (result.asTask && item.kind !== 'task') item = model.sortItem(item, 'task', now);
  if (item.kind === 'task') {
    if (!saveTask(item, null)) toast('Task saved');
  } else {
    save(item);
    toast('Saved to inbox');
  }
}

// ---------- actions ----------

function openTask(id) {
  const item = store.get(id);
  if (!item) return;
  const body = sheet.open(views.taskSheet(item, new Date()));
  capture.wireReminderChips(body);
  body.querySelector('form').addEventListener('submit', (event) => {
    event.preventDefault();
    const form = event.target;
    const next = model.updateTask(store.get(id), {
      text: form.text.value.trim(),
      firstStep: form.firstStep.value.trim(),
      tag: form.tag.value,
      remindAt: form.remindAt.value ? new Date(form.remindAt.value).toISOString() : null,
      markedNow: form.markedNow.checked,
    }, new Date());
    saveTask({ ...next, missedOfferedOn: null }, item);
    sheet.close();
  });
}

function openNewTime(id) {
  const now = new Date();
  const body = sheet.open(`
    <form class="sheet-body" data-form="newtime">
      ${views.reminderPicker(now, null)}
      <div class="actions">
        <button class="btn btn-strong" type="submit">Set reminder</button>
        <button class="btn btn-quiet" type="button" data-action="close">Cancel</button>
      </div>
    </form>`);
  capture.wireReminderChips(body);
  body.querySelector('form').addEventListener('submit', (event) => {
    event.preventDefault();
    const value = event.target.remindAt.value;
    if (!value) return;
    const item = store.get(id);
    saveTask(model.resolveMissed(item, 'newTime', new Date(), new Date(value).toISOString()), item);
    sheet.close();
  });
}

const actions = {
  nav(el) { state.view = el.dataset.view; state.showAllNow = false; window.scrollTo(0, 0); render(); },
  capture(el) { runCapture(el.dataset.kind); },
  close() { sheet.close(); },
  'now-more'() { state.showAllNow = true; render(); },
  'task-open'(el) { openTask(el.dataset.id); },
  'task-now'(el) {
    const item = store.get(el.dataset.id);
    save(model.updateTask(item, { markedNow: true }, new Date()));
    toast('Moved to Now');
  },
  'task-done'(el, event) {
    const item = store.get(el.dataset.id);
    if (!item) return;
    burst(event.clientX, event.clientY);
    saveTask(model.updateTask(item, { state: 'done', markedNow: false }, new Date()), item);
    if ('close' in el.dataset) sheet.close();
  },
  sort(el) {
    const item = store.get(el.dataset.id);
    save(model.sortItem(item, el.dataset.choice, new Date()));
    toast({ task: 'Added to Later', note: 'Kept as a note', discard: 'Discarded' }[el.dataset.choice]);
  },
  'missed-newtime'(el) { openNewTime(el.dataset.id); },
  'missed-later'(el) {
    const item = store.get(el.dataset.id);
    saveTask(model.resolveMissed(item, 'later', new Date()), item);
  },
  'missed-done'(el, event) {
    const item = store.get(el.dataset.id);
    burst(event.clientX, event.clientY);
    saveTask(model.resolveMissed(item, 'done', new Date()), item);
  },
  pick() {
    const item = model.pickOne(items(), new Date());
    if (!item) { toast('Nothing to pick from yet'); return; }
    sheet.open(views.pickSheet(item));
  },
  'ms-signin'() { msAuth?.signIn(); },
  async 'google-connect'() {
    try {
      await reminders.connect();
      state.googleNeeded = false;
      processReminders();
    } catch {
      toast('Google Calendar was not connected');
    }
  },
};

document.addEventListener('click', (event) => {
  const el = event.target.closest('[data-action]');
  if (!el) return;
  actions[el.dataset.action]?.(el, event);
});

// ---------- sync ----------

// Photos, drawings and voice notes captured before OneDrive sign-in live
// in this browser's local database. Upload them once after signing in.
async function moveLocalMedia() {
  if (!msAuth || (await cache.get('localMediaMoved'))) return;
  const local = createIdbCache('secondbrain-local');
  for (const item of items()) {
    if (!item.media) continue;
    const blob = await local.get(`media:${item.media.file}`);
    if (blob) await store.saveMedia(item.media.file, blob);
  }
  await cache.set('localMediaMoved', true);
}

async function syncNow() {
  try {
    await store.sync();
    state.authProblem = false;
    processReminders();
    moveLocalMedia().catch(() => {});
  } catch (error) {
    if (error?.code === 'auth') state.authProblem = true;
  }
  // Housekeeping runs only after a sync attempt, so it never acts on a copy
  // that is about to be replaced by a newer one from another device.
  housekeeping();
  render();
}

// ---------- boot ----------

async function chooseBackend() {
  if (!config.msClientId) return createLocalBackend();
  const [{ createMsAuth }, { createOneDriveBackend }] = await Promise.all([
    import('./auth-ms.js'),
    import('./backends/onedrive.js'),
  ]);
  msAuth = createMsAuth({ clientId: config.msClientId });
  try {
    await msAuth.handleRedirect();
  } catch {
    setTimeout(() => toast('OneDrive sign-in did not finish. Tap "Sign in to OneDrive" to retry.'), 500);
  }
  return createOneDriveBackend({
    getToken: () => msAuth.getToken(),
    fetch: (...args) => fetch(...args),
    dataPath: config.dataPath,
  });
}

async function setUpReminders() {
  if (!config.googleClientId) return;
  const [{ createGoogleAuth }, { createReminders }] = await Promise.all([
    import('./auth-google.js'),
    import('./gcal.js'),
  ]);
  const auth = createGoogleAuth({ clientId: config.googleClientId });
  const api = createReminders({
    getToken: () => auth.getToken(),
    fetch: (...args) => fetch(...args),
    getCalendarId: () => settings().calendarId ?? null,
    setCalendarId: (calendarId) => store.save({ ...settings(), calendarId, updatedAt: new Date().toISOString() }),
  });
  reminders = { ...api, connect: () => auth.connect(), hasToken: () => auth.hasToken() };
}

async function boot() {
  applyTheme();
  const backend = await chooseBackend();
  store = createStore({ backend, cache });
  await store.load();
  await setUpReminders();
  store.onChange(render);
  render();
  navigator.storage?.persist?.().catch(() => {});
  syncNow();
  setInterval(syncNow, 60_000);
  window.addEventListener('online', syncNow);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    if (dailyTheme(model.localDay(new Date())).svg !== theme.svg) applyTheme();
    syncNow();
  });
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
}

boot();
