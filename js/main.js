import config from './config.js';
import * as model from './model.js';
import { createStore } from './store.js';
import { createIdbCache } from './idb.js';
import { createLocalBackend } from './backends/local.js';
import { dailyTheme } from './art.js';
import * as views from './views.js';
import * as capture from './capture.js';
import * as ink from './ink.js';
import { seedPages } from './inspiration-seed.js';
import { migrateItems, settingsNeedsContexts } from './migrate.js';
import { createMusicLibrary } from './music.js';
import { createPlayer, PLAYER_ICONS } from './player.js';

const SETTINGS_ID = 'settings';
const app = document.getElementById('app');
const overlay = document.getElementById('overlay');
const toastEl = document.getElementById('toast');

const state = { view: 'home', showAllNow: false, authProblem: false, googleNeeded: false, linkQuery: '' };
const cache = createIdbCache('secondbrain-cache');
let store;
let msAuth = null;
let reminders = null; // { set, clear, connect, hasToken }
let theme;
let library = null; // OneDrive music
let player = null;
// Music view state: the folder path being browsed and its listing.
const music = { path: [], listing: null, loading: false, error: null, cache: new Map() };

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
  // Settings first: they read the old tags before the items lose them. Only a
  // real settings item gains contexts; a device that never synced must not
  // create one that would beat the real settings on its first sync.
  const stored = store.get(SETTINGS_ID);
  const withContexts = stored && settingsNeedsContexts(stored, items());
  if (withContexts) save(withContexts);
  // Runs on every pass by design: it is idempotent and picks up old items synced in later.
  for (const migrated of migrateItems(items(), now)) save(migrated);
  for (const page of seedPages(store.all(), now, model.newPage)) save(page);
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
      inspire: () => views.inspire(all),
      links: () => views.links(all, state.linkQuery),
      music: () => views.music(musicViewState()),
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

// Saves the picture/recording, and for drawings the strokes beside it.
async function storeCaptureFiles(result, base) {
  const type = result.blob.type.split(';')[0];
  const media = { type: result.mediaType, file: `${base}.${EXT[type] ?? 'bin'}` };
  if (result.ink) {
    media.ink = `${base}.ink.json`;
    await store.saveMedia(media.ink, new Blob([result.ink], { type: 'application/json' }));
  }
  await store.saveMedia(media.file, result.blob);
  return media;
}

// A stored file as a Blob, from this device or from OneDrive.
async function mediaBlob(file) {
  const got = await store.mediaUrl(file, (blob) => blob);
  if (got instanceof Blob) return got;
  if (!got) throw new Error(`missing ${file}`);
  const response = await fetch(got);
  if (!response.ok) throw new Error(`could not load ${file}`);
  return response.blob();
}

async function editDrawing(id) {
  const item = store.get(id);
  if (item?.media?.type !== 'drawing') return;
  const initial = { title: item.text };
  const objectUrls = [];
  const urlFor = async (file) => {
    const url = URL.createObjectURL(await mediaBlob(file));
    objectUrls.push(url);
    return url;
  };
  try {
    if (item.media.ink) {
      const saved = ink.deserialize(await (await mediaBlob(item.media.ink)).text());
      initial.strokes = saved.strokes;
      if (saved.background) initial.background = { ...saved.background, url: await urlFor(saved.background.file) };
    } else {
      // Drawn before strokes were kept: the old picture becomes the bottom layer.
      initial.background = { file: item.media.file, url: await urlFor(item.media.file) };
    }
  } catch {
    toast('Could not open this drawing. Check the connection and try again.');
    return;
  }
  const result = await capture.captureDrawing(sheet, initial);
  objectUrls.forEach((url) => URL.revokeObjectURL(url));
  if (!result) return;
  let media = null;
  if (result.blob) {
    try {
      // New file names, so no device shows a stale copy of the old picture.
      media = await storeCaptureFiles(result, `${id}-${Date.now().toString(36)}`);
    } catch {
      toast(STORAGE_FULL);
      return;
    }
  }
  const latest = store.get(id) ?? item;
  const next = model.updateDrawing(latest, { text: result.text, media }, new Date());
  if (next.kind === 'task') saveTask(next, latest);
  else save(next);
  toast('Drawing saved');
}

// ---------- links ----------

// Opens the link form. `prefill` comes from a share or a pasted address.
function openLinkSheet(existing, prefill = {}) {
  const body = sheet.open(views.linkSheet(existing, prefill));
  const form = body.querySelector('form');
  const error = form.querySelector('[data-error]');
  (prefill.url ? form.title : form.url).focus();
  form.url.addEventListener('input', () => { error.hidden = true; });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const url = model.normalizeUrl(form.url.value);
    if (!url) { error.hidden = false; form.url.focus(); return; }
    const fields = { url, title: form.title.value, note: form.note.value };
    const now = new Date();
    const latest = existing ? store.get(existing.id) ?? existing : null;
    save(latest ? model.updateLink(latest, fields, now) : model.newLink(fields, now, crypto.randomUUID()));
    sheet.close();
    toast(existing ? 'Link saved' : 'Saved to Links');
  });
}

// Shared from another app (Android, or an installed desktop app) via the
// manifest's share_target: ?share-target&url=…&title=…&text=…
function handleShare() {
  const params = new URLSearchParams(location.search);
  if (!params.has('share-target')) return;
  history.replaceState({}, '', location.pathname);
  const url = model.normalizeUrl(params.get('url') || params.get('text') || '');
  const title = params.get('title') || '';
  if (url) { state.view = 'links'; render(); openLinkSheet(null, { url, title }); return; }
  const text = [title, params.get('text')].filter(Boolean).join(' — ');
  if (text) { save(model.newItem({ text }, new Date(), crypto.randomUUID())); toast('Saved to inbox'); }
}

async function runCapture(kind) {
  if (kind === 'link') { openLinkSheet(null); return; }
  let result;
  try {
    const now = new Date();
    if (kind === 'type') result = await capture.captureText(sheet, now);
    if (kind === 'audio') result = await capture.captureAudio(sheet);
    if (kind === 'photo') result = await capture.capturePhoto();
    if (kind === 'draw') result = await capture.captureDrawing(sheet);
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
    try {
      media = await storeCaptureFiles(result, id);
    } catch {
      toast(STORAGE_FULL);
      return;
    }
  }
  // Typed or pasted nothing but a web address: that's a link.
  if (!media && !result.remindAt && !result.asTask && model.isJustUrl(result.text)) {
    save(model.newLink({ url: model.normalizeUrl(result.text) }, now, id));
    toast('Saved to Links');
    return;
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

// ---------- music ----------

const musicFolder = () => settings().musicFolder ?? null;

function musicViewState() {
  return {
    signedIn: Boolean(msAuth?.isSignedIn()),
    folder: musicFolder(),
    path: music.path,
    listing: music.listing,
    loading: music.loading,
    error: music.error,
    nowId: player?.track?.id ?? null,
    playing: player?.playing ?? false,
    shuffle: player?.shuffle ?? false,
    repeat: player?.repeat ?? 'off',
    icons: PLAYER_ICONS,
  };
}

const musicErrorKind = (error) => (error?.code === 'scope' ? 'scope' : error?.code === 'auth' ? 'auth' : 'other');

async function showMusicFolder(path) {
  music.path = path;
  const here = path[path.length - 1];
  music.error = null;
  music.listing = music.cache.get(here.id) ?? null;
  if (music.listing) { render(); return; }
  music.loading = true;
  render();
  try {
    const listing = await library.listFolder(here);
    music.cache.set(here.id, listing);
    if (music.path[music.path.length - 1]?.id === here.id) music.listing = listing;
  } catch (error) {
    music.error = musicErrorKind(error);
  }
  music.loading = false;
  render();
}

function ensureMusic() {
  const folder = musicFolder();
  if (!library || !folder || !msAuth?.isSignedIn()) return;
  if (music.path[0]?.id !== folder.id) showMusicFolder([folder]);
  else if (!music.listing && !music.loading) showMusicFolder(music.path);
}

function openFolderPicker() {
  const picker = { path: [{ driveId: null, id: null, name: 'OneDrive' }], folders: [], songs: 0, loading: true, error: '' };
  const show = () => sheet.open(views.folderPicker(picker));
  const go = async (path) => {
    picker.path = path;
    picker.loading = true;
    picker.error = '';
    show();
    const here = path[path.length - 1];
    try {
      const { folders, tracks } = await library.listFolder(here.id ? here : null);
      picker.folders = folders;
      picker.songs = tracks.length;
    } catch (error) {
      if (musicErrorKind(error) !== 'other') { sheet.close(); music.error = musicErrorKind(error); render(); return; }
      picker.error = 'Could not reach OneDrive. Check the connection and try again.';
    }
    picker.loading = false;
    if (overlay.querySelector('.picker')) show();
  };
  openFolderPicker.go = go;
  openFolderPicker.picker = picker;
  go(picker.path);
}

async function playAll(shuffle) {
  const here = music.path[music.path.length - 1];
  if (!here) return;
  toast('Gathering songs…');
  try {
    const tracks = music.listing?.folders.length ? await library.allTracks(here) : music.listing?.tracks ?? [];
    if (!tracks.length) { toast('No songs here'); return; }
    if (shuffle !== player.shuffle) player.toggleShuffle();
    player.playTracks(tracks, { start: shuffle ? Math.floor(Math.random() * tracks.length) : 0, shuffle });
  } catch (error) {
    music.error = musicErrorKind(error);
    render();
  }
}

function setUpMusic() {
  if (!msAuth) return;
  library = createMusicLibrary({ getToken: () => msAuth.getToken() });
  player = createPlayer({
    library,
    onChange: () => { if (state.view === 'music') render(); },
    onError: (error) => {
      const kind = musicErrorKind(error);
      if (kind !== 'other') { music.error = kind; render(); toast('OneDrive needs you to sign in again to play music'); return; }
      toast(error?.message === 'This song could not be played' ? 'That song could not be played. Skipping it.' : 'Could not reach OneDrive for that song');
    },
  });
}

// ---------- inspiration pages ----------

function openPage(id) {
  const page = store.get(id);
  if (!page || page.kind !== 'inspiration') return;
  const body = sheet.open(views.pageSheet(page, items()));
  body.scrollTop = 0;
}

function editPage(id) {
  const existing = id ? store.get(id) : null;
  const body = sheet.open(views.pageEditSheet(existing));
  const form = body.querySelector('form');
  if (!existing) form.title.focus();
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const title = form.title.value.trim();
    const text = form.body.value.replace(/\s+$/, '');
    if (!title && !text && !existing?.media) { form.title.focus(); return; }
    const now = new Date();
    const page = existing
      ? model.updatePage(store.get(existing.id) ?? existing, { title, body: text }, now)
      : model.newPage({ title, body: text }, now, crypto.randomUUID());
    save(page);
    if (state.view !== 'inspire' && !existing) state.view = 'inspire';
    openPage(page.id);
    toast('Page saved');
  });
}

const actions = {
  nav(el) {
    state.view = el.dataset.view;
    state.showAllNow = false;
    window.scrollTo(0, 0);
    if (state.view === 'music') ensureMusic();
    render();
  },
  'music-choose'() { if (library) openFolderPicker(); },
  'picker-open'(el) {
    const { picker, go } = openFolderPicker;
    go([...picker.path, { driveId: el.dataset.drive, id: el.dataset.id, name: el.dataset.name }]);
  },
  'picker-crumb'(el) {
    const { picker, go } = openFolderPicker;
    go(picker.path.slice(0, Number(el.dataset.index) + 1));
  },
  'picker-use'() {
    const here = openFolderPicker.picker.path.at(-1);
    if (!here?.id) return;
    const folder = { driveId: here.driveId, id: here.id, name: here.name };
    store.save({ ...settings(), musicFolder: folder, updatedAt: new Date().toISOString() }).catch(() => toast(STORAGE_FULL));
    sheet.close();
    music.cache.clear();
    showMusicFolder([folder]);
    toast(`Music folder: ${folder.name}`);
  },
  'music-open'(el) { showMusicFolder([...music.path, { driveId: el.dataset.drive, id: el.dataset.id, name: el.dataset.name }]); },
  'music-crumb'(el) { showMusicFolder(music.path.slice(0, Number(el.dataset.index) + 1)); },
  'music-retry'() { music.cache.delete(music.path.at(-1)?.id); showMusicFolder(music.path); },
  'music-play'(el) {
    const tracks = music.listing?.tracks ?? [];
    player?.playTracks(tracks, { start: Number(el.dataset.index) });
  },
  'music-all'(el) { playAll('shuffle' in el.dataset); },
  'music-shuffle'() { player?.toggleShuffle(); },
  'music-repeat'() { player?.cycleRepeat(); },
  capture(el) { runCapture(el.dataset.kind); },
  close() { sheet.close(); },
  'now-more'() { state.showAllNow = true; render(); },
  'task-open'(el) { openTask(el.dataset.id); },
  'link-new'() { openLinkSheet(null); },
  'link-edit'(el) { const link = store.get(el.dataset.id); if (link) openLinkSheet(link); },
  'link-delete'(el) {
    const link = store.get(el.dataset.id);
    // eslint-disable-next-line no-alert
    if (!link || !window.confirm(`Delete the link to ${model.domainOf(link.url)}?`)) return;
    save(model.sortItem(link, 'discard', new Date()));
    sheet.close();
    toast('Link deleted');
  },
  'page-open'(el) { if (el.dataset.id) openPage(el.dataset.id); },
  'page-edit'(el) { editPage(el.dataset.id); },
  'page-random'(el) {
    const page = model.randomPage(items(), Math.random, el.dataset.not ?? null);
    if (page) openPage(page.id);
  },
  'page-delete'(el) {
    const page = store.get(el.dataset.id);
    // eslint-disable-next-line no-alert
    if (!page || !window.confirm(`Delete "${page.text || 'this page'}"?`)) return;
    save(model.sortItem(page, 'discard', new Date()));
    sheet.close();
    toast('Page deleted');
  },
  'drawing-edit'(el, event) { event.preventDefault(); editDrawing(el.dataset.id); },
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
    toast({ task: 'Added to Later', note: 'Kept as a note', inspiration: 'Added to Inspiration', link: 'Saved to Links', discard: 'Discarded' }[el.dataset.choice]);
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

// Searching links updates only the results, so the search box keeps focus.
app.addEventListener('input', (event) => {
  if (event.target.dataset.input !== 'link-search') return;
  state.linkQuery = event.target.value;
  const results = app.querySelector('.link-results');
  if (results) results.innerHTML = views.linkItems(items(), state.linkQuery);
});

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
  // Other open tabs or windows of the app hear about every save.
  const tabs = typeof BroadcastChannel === 'function' ? new BroadcastChannel('secondbrain-store') : null;
  store = createStore({ backend, cache, announce: () => tabs?.postMessage('changed') });
  await store.load();
  setUpMusic();
  if (tabs) tabs.onmessage = () => store.refresh?.().catch(() => {});
  await setUpReminders();
  store.onChange(render);
  render();
  handleShare();
  navigator.storage?.persist?.().catch(() => {});
  syncNow();
  setInterval(syncNow, 60_000);
  window.addEventListener('online', syncNow);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    if (dailyTheme(model.localDay(new Date())).svg !== theme.svg) applyTheme();
    Promise.resolve(store.refresh?.()).catch(() => {}).then(syncNow);
  });
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
}

boot();
