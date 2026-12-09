import config from './config.js';
import * as model from './model.js';
import { createStore } from './store.js';
import { createIdbCache } from './idb.js';
import { createLocalBackend } from './backends/local.js';
import { dailyTheme } from './art.js';
import { quietForSilent } from './auth-ms.js';
import * as views from './views.js';
import * as taskViews from './views/tasks.js';
import { dropTarget, moved } from './views/grid-drag.js';
import * as processViews from './views/process.js';
import * as projectViews from './views/projects.js';
import * as ideaViews from './views/ideas.js';
import * as searchViews from './views/search.js';
import * as checkinViews from './views/checkin.js';
import * as checkin from './checkin.js';
import * as bank from './bank.js';
import * as bankViews from './views/bank.js';
import * as stop from './stop.js';
import * as stopViews from './views/stop.js';
import * as menu from './menu.js';
import * as menuViews from './views/menu.js';
import * as strengthsLib from './strengths.js';
import * as strengthViews from './views/strengths.js';
import { buildIndex, search } from './search.js';
import * as tasks from './tasks.js';
import * as ideas from './ideas.js';
import { resolveFollowUp, waitOnExternal, waitOnItem, stopWaiting, waitingLabel, releasedNow } from './waiting.js';
import { answerLetGo, placeOnGrid, quadrantOf, QUADRANTS } from './grid.js';
import { newProject, editProject, activeProjects, projectJustFinished } from './projects.js';
import { createCelebrator } from './celebrate/index.js';
import celebrations from './celebrate/anims/index.js';
import { contextList, addContext } from './contexts.js';
import * as capture from './capture.js';
import * as ink from './ink.js';
import { seedPages } from './inspiration-seed.js';
import { migrateItems, settingsNeedsContexts, settingsWith, settingsView, applyPending } from './migrate.js';
import { createMusicLibrary } from './music.js';
import { createPlayer, PLAYER_ICONS } from './player.js';
import { openViewer } from './views/viewer.js';
import { withMediaFile } from './image-edit.js';
import * as meLib from './me.js';
import * as meViews from './views/me.js';
import * as composeViews from './views/compose.js';

const SETTINGS_ID = 'settings';
const app = document.getElementById('app');
const overlay = document.getElementById('overlay');
const toastEl = document.getElementById('toast');

const state = { view: 'today', context: null, tasksContext: null, tasksMode: 'list', ideasShow: 'all', ideasContext: null, searchQuery: '', searchFilters: {}, searchMore: false, searchFrom: 'today', searchFocus: false, authProblem: false, googleNeeded: false, syncing: false, firstSyncDone: false, syncedOnce: false, patternWeeks: 8, patternsToEnd: false, winsDay: null, winsDayOn: null, todayAll: false, meFilter: 'all', meDays: meLib.ME_DAYS, meQuery: '', meFiltersOpen: false, listsView: 'tasks', moreView: 'inspire' };
const cache = createIdbCache('secondbrain-cache');
let store;
let msAuth = null;
let reminders = null; // { set, clear, connect, hasToken }
let theme;
const celebrator = createCelebrator({ anims: celebrations });
let library = null; // OneDrive music
let player = null;
// Music view state: the folder path being browsed and its listing.
const music = { path: [], listing: null, loading: false, error: null, cache: new Map() };

// ---------- small UI helpers ----------

// undo: { label, run } adds a button; the toast then stays 5 s so there is time to tap it.
function toast(text, undo = null) {
  toastEl.textContent = text;
  toastEl.classList.toggle('has-undo', Boolean(undo));
  if (undo) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'toast-undo';
    btn.textContent = undo.label ?? 'Undo';
    btn.addEventListener('click', () => { toastEl.classList.remove('show'); undo.run(); }, { once: true });
    toastEl.append(' ', btn);
  }
  toastEl.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => toastEl.classList.remove('show'), undo ? 5000 : 2600);
}

// A ticked task says so, with Undo (which puts it back as it was).
function doneToast(before) {
  toast(`Done ✓ ${before.text ?? ''}`.trim(), {
    label: 'Undo',
    run: () => { const now = store.get(before.id); if (now?.state === 'done') saveTask({ ...before, updatedAt: new Date().toISOString() }, now); },
  });
}

// A sheet's onDismiss runs only when the person dismisses it (backdrop or
// Escape), never on a programmatic close(). It runs while the sheet is still
// there, so it can keep what was typed.
const sheet = {
  onDismiss: null,
  back: null, // runs after this sheet closes, to return to the sheet it was opened from
  open(html, onDismiss, back) {
    overlay.innerHTML = `<div class="backdrop"><div class="sheet" role="dialog" aria-modal="true">${html}</div></div>`;
    sheet.onDismiss = onDismiss ?? null;
    sheet.back = back ?? null;
    resolveMedia(overlay);
    return overlay.querySelector('.sheet');
  },
  close() {
    const { back } = sheet;
    overlay.innerHTML = '';
    sheet.onDismiss = null;
    sheet.back = null;
    back?.();
  },
  dismiss() {
    const fn = sheet.onDismiss;
    fn?.();
    sheet.close();
  },
};

overlay.addEventListener('click', (event) => {
  if (event.target.classList.contains('backdrop')) sheet.dismiss();
});
document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') return;
  if (overlay.firstChild) sheet.dismiss();
  else if (state.view === 'search') closeSearch();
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
// A displayable address for a stored file: a blob: URL from this device, or OneDrive's.
async function mediaSrc(file) {
  if (!mediaUrls.has(file)) {
    mediaUrls.set(file, await store.mediaUrl(file, (blob) => URL.createObjectURL(blob)));
  }
  return mediaUrls.get(file);
}
function resolveMedia(root) {
  root.querySelectorAll('[data-media]').forEach(async (el) => {
    const file = el.dataset.media;
    try {
      const src = await mediaSrc(file);
      if (src) el.src = src;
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

// Settings values that couldn't be saved yet (no settings item, OneDrive not
// synced since opening). Kept in localStorage so a sign-in redirect keeps them.
const PENDING_KEY = 'secondbrain-pending-settings';
function pendingSettings() {
  try { return JSON.parse(localStorage.getItem(PENDING_KEY) ?? 'null'); } catch { return null; }
}
function setPendingSettings(value) {
  try {
    if (value) localStorage.setItem(PENDING_KEY, JSON.stringify(value));
    else localStorage.removeItem(PENDING_KEY);
  } catch { /* kept only until the page closes */ setPendingSettings.memory = value; }
}

function settings() {
  return settingsView(store.get(SETTINGS_ID), pendingSettings() ?? setPendingSettings.memory ?? null);
}

// After a sync has listed OneDrive: kept values fill the gaps in the real settings.
function applyPendingSettings() {
  const pending = pendingSettings() ?? setPendingSettings.memory ?? null;
  if (!pending) return;
  const next = applyPending(store.get(SETTINGS_ID), pending, new Date());
  setPendingSettings(null);
  setPendingSettings.memory = null;
  if (next) save(next);
}

// A change the person made to settings. False (with a toast) when there is no
// settings item yet and OneDrive may hold one this device hasn't seen.
// keep: a value the app must not lose (a calendar id, a music folder) is kept
// aside and added after the first sync instead of being refused.
function saveSettings(patch, { keep = false } = {}) {
  const next = settingsWith(store.get(SETTINGS_ID), patch, { oneDrive: Boolean(config.msClientId), syncedOnce: state.syncedOnce }, new Date());
  if (!next && keep) {
    setPendingSettings({ ...(pendingSettings() ?? setPendingSettings.memory ?? {}), ...patch });
    render();
    return true;
  }
  if (!next) {
    toast(signedInNow() ? 'Not saved yet: still loading from OneDrive. Try again in a moment.' : 'Sign in to OneDrive first, so this doesn\'t replace your settings there.');
    return false;
  }
  store.save(next).catch(() => toast(STORAGE_FULL));
  return true;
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
  releaseWaiters();
}

// Items whose awaited item is now done come back to their lists, with a small celebration.
function releaseWaiters() {
  const now = new Date();
  const released = releasedNow(items());
  if (!released.length) return;
  for (const item of released) save(stopWaiting(item, now));
  celebrator.small();
  toast(released.length === 1 ? `Back from waiting: ${released[0].text || 'an item'}` : `${released.length} items back from waiting`);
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
        const wants = item.kind === 'task' && item.state === 'open' && item.remindAt;
        if (wants) {
          const eventId = await reminders.set(item);
          if (eventId !== item.calendarEventId) {
            await store.save(tasks.editTask(store.get(id), { calendarEventId: eventId }, new Date()));
          }
        } else if (item.calendarEventId) {
          await reminders.clear(item.calendarEventId);
          await store.save(tasks.editTask(store.get(id), { calendarEventId: null }, new Date()));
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
  // A check task ticked done, from anywhere, means its system is working.
  const working = stop.checkDone(next, previous, items(), new Date());
  if (working) save(working);
  const changed = !previous
    || previous.remindAt !== next.remindAt
    || previous.state !== next.state
    || previous.text !== next.text
    || previous.firstStep !== next.firstStep;
  if (!changed || !(next.remindAt || next.calendarEventId)) return false;
  queueReminder(next.id);
  // Say so plainly when the alert cannot go out yet; never imply it was sent.
  if (next.remindAt && next.state === 'open') {
    if (!reminders) { toast('Saved. Reminder alerts are not connected yet.'); return true; }
    if (!reminders.hasToken()) {
      // Connected before and the token ran out: this tap reconnects, without a consent screen.
      if (reminders.wasConnected()) { connectGoogle(); return false; }
      toast('Saved. Tap "Connect Google Calendar" above to send the alert.');
      return true;
    }
  }
  return false;
}

async function connectGoogle() {
  try {
    await reminders.connect();
    state.googleNeeded = false;
    processReminders();
  } catch {
    toast('Google Calendar was not connected');
  }
  if (overlay.querySelector('.accounts')) openAccounts();
  render();
}

// ---------- accounts ----------

function openAccounts() {
  sheet.open(views.accountsSheet({
    ms: { available: Boolean(msAuth), signedIn: Boolean(msAuth?.isSignedIn()), problem: state.authProblem },
    google: { available: Boolean(reminders), signedIn: Boolean(reminders?.wasConnected()), expired: Boolean(reminders && !reminders.hasToken()) },
  }));
}

// ---------- rendering ----------

// Signed out, the person button carries a dot; a line shows only while
// something is at risk: OneDrive turned the sign-in down, or entries exist that
// only this device holds.
const needsSignIn = () => Boolean(state.authProblem || (msAuth && !msAuth.isSignedIn()));
function statusLine() {
  if (state.authProblem) return `Not backed up · <button class="status-btn" data-action="ms-signin">Sign in again</button>`;
  if (msAuth && !msAuth.isSignedIn()) return items().length ? `Not backed up · <button class="status-btn" data-action="ms-signin">Sign in</button>` : '';
  const parts = [];
  if (!msAuth) parts.push('Saved on this device only');
  else if (store.pending()) parts.push('Saving to OneDrive when online');
  if (state.googleNeeded) parts.push(`<button class="status-btn" data-action="google-connect">Connect Google Calendar for reminders</button>`);
  return parts.join(' · ');
}

// While the first sync since opening runs, an empty list says "Loading from OneDrive…".
const firstLoad = () => !state.firstSyncDone && Boolean(msAuth?.isSignedIn());

// Rows for items that arrive after the screen is first drawn fade in once. The fade
// survives a re-draw part-way through (it carries on from where it was) and then stops.
const ARRIVE_MS = 600;
let knownIds = null;
const arriving = new Map();

function markArrivals(all) {
  const ids = all.map((i) => i.id);
  const t = performance.now();
  for (const id of model.newIds(knownIds, ids)) arriving.set(id, t);
  knownIds = new Set(ids);
  for (const [id, since] of arriving) {
    const elapsed = t - since;
    if (elapsed >= ARRIVE_MS) { arriving.delete(id); continue; }
    const rows = new Set([...app.querySelectorAll(`main [data-id="${CSS.escape(id)}"]`)].map((el) => el.closest('li, .gchip')).filter(Boolean));
    for (const row of rows) {
      row.classList.add('arrive');
      row.style.animationDelay = `${-Math.round(elapsed)}ms`;
    }
  }
}

// The day the Wins section shows: an earlier day picked with ‹ ›, until the day changes.
function winsDay(now) {
  const todayKey = checkin.dayKey(now);
  if (state.winsDayOn !== todayKey) { state.winsDay = null; state.winsDayOn = todayKey; }
  return state.winsDay ?? todayKey;
}

// A done task opened from Wins.
function openDoneTask(id) {
  const task = store.get(id);
  if (task?.kind !== 'task' || task.state !== 'done') return;
  taskSheetState = null;
  sheet.open(taskViews.doneTaskSheet(task, { existing: menu.winFrom(items(), 'task', task.id) }));
}

let renderQueued = false;
let navSlide = null; // views.navSlide: where the selected-tab pill is sliding from and to
// The splash stays until the first screen has its data (or 5 s, if OneDrive is
// slow), and for at least 0.6 s from page start so it never just flickers.
const SPLASH_MIN_MS = 600;
const SPLASH_MAX_MS = 5000;
function hideSplash(force = false) {
  const splash = document.getElementById('splash');
  if (!splash || splash.classList.contains('gone')) return;
  if (!force && firstLoad()) return;
  const wait = SPLASH_MIN_MS - performance.now();
  if (wait > 0) { setTimeout(() => hideSplash(true), wait); return; }
  splash.classList.add('gone');
  setTimeout(() => splash.remove(), 400);
}
setTimeout(() => hideSplash(true), SPLASH_MAX_MS);

function render() {
  if (renderQueued) return;
  renderQueued = true;
  queueMicrotask(() => {
    renderQueued = false;
    const now = new Date();
    const all = items();
    const loading = firstLoad();
    const view = {
      today: () => todayHtml(all, now, loading),
      me: () => meViews.meScreen(meRows(all, now), { ...meOpts(all, now), systemsHtml: stopViews.systemsSection(all) }),
      inbox: () => views.inbox(all, store.allExtracted(), { loading }),
      tasks: () => taskViews.tasksScreen(all, now, { context: state.tasksContext, contexts: contextList(settings()), mode: state.tasksMode, extracted: store.allExtracted(), projectsHtml: projectViews.projectStrip(all), loading }),
      ideas: () => ideaViews.ideasScreen(all, { show: state.ideasShow, context: state.ideasContext, contexts: contextList(settings()), extracted: store.allExtracted(), loading }),
      inspire: () => views.inspire(all),
      music: () => views.music(musicViewState()),
      menu: () => menuViews.menuScreen(all, now),
      atlas: () => strengthViews.atlasScreen(all, strengthOptions(), now, state.atlasWindow ?? strengthsLib.defaultWindow(all, strengthOptions(), now)),
      patterns: () => checkinViews.patternsScreen(all, checkin.dayKey(now), { weeks: state.patternWeeks, dietOptions: dietOptions() }),
      search: () => searchViews.searchScreen({
        query: state.searchQuery, filters: state.searchFilters, contexts: contextList(settings()),
        projects: all.filter((i) => i.kind === 'project' && i.status !== 'done'), moreOpen: state.searchMore,
        resultsHtml: searchResultsHtml(all),
        counts: searching() ? searchCounts : null,
      }),
    }[state.view]();
    const typing = document.activeElement?.matches?.('[data-search-input], [data-me-search]') ? document.activeElement : null;
    const patScroll = app.querySelector('.pat-scroll')?.scrollLeft ?? null;
    // The tab pill slides from the last tab; re-renders carry the slide on, not restart it.
    const nowMs = performance.now();
    navSlide = views.navSlide(navSlide, state.view, nowMs);
    app.innerHTML = `${views.header(theme, now, statusLine(), { syncing: state.syncing, signIn: needsSignIn() })}${views.subNav(state.view, all)}<main>${view}</main>${views.bottomNav(state.view, all, { slide: navSlide, nowMs, holdHint: !holdHintSeen() })}`;
    // The header animations restart with each re-draw; start them where they were.
    // On #app so the header and the loading line both inherit it.
    app.style.setProperty('--hero-t', `${(performance.now() / 1000).toFixed(2)}s`);
    markArrivals(all);
    resolveMedia(app);
    keepSearchFocus(typing);
    if (typing?.matches('[data-me-search]')) {
      const input = app.querySelector('[data-me-search]');
      input?.focus({ preventScroll: true });
      input?.setSelectionRange(typing.selectionStart, typing.selectionEnd);
    }
    keepPatternsScroll(patScroll);
    refreshProjectPage();
    hideSplash();
  });
}

// ---------- Me search ----------

const meTranscript = (id) => store.extracted(id)?.transcript ?? '';
const meRows = (all, now) => meLib.timeline(all, now, { filter: state.meFilter, days: state.meDays, query: state.meQuery, titleOf: winTitle, transcriptOf: meTranscript });
const meOpts = (all, now) => ({
  filter: state.meFilter, today: checkin.dayKey(now), titleOf: winTitle, transcriptOf: meTranscript, query: state.meQuery, filtersOpen: state.meFiltersOpen,
  earlier: meLib.hasEarlier(all, now, { filter: state.meFilter, days: state.meDays }),
});

// Typing repaints only the timeline, so the input keeps its caret.
function paintMeTimeline() {
  const box = document.getElementById('me-timeline');
  if (!box) return;
  const all = items();
  const now = new Date();
  box.innerHTML = meViews.meTimeline(meRows(all, now), meOpts(all, now));
}

// ---------- search ----------

// Built when search is first used, then rebuilt (debounced) whenever the store changes.
let searchIndex = null;

function searchContext(all) {
  return {
    extracted: store.allExtracted(),
    contexts: contextList(settings()),
    projectsById: new Map(all.filter((i) => i.kind === 'project').map((p) => [p.id, p])),
    itemsById: new Map(all.map((i) => [i.id, i])),
  };
}

function scheduleIndex() {
  if (!searchIndex) return;
  clearTimeout(scheduleIndex.timer);
  scheduleIndex.timer = setTimeout(() => {
    const all = items();
    searchIndex = buildIndex(all, searchContext(all));
    if (state.view === 'search') render();
  }, 300);
}

const searching = () => Boolean(state.searchQuery.trim()) || Object.values(state.searchFilters).some(Boolean);

// What the last results held, per group, for the counts on the kind chips. Counted
// without the kind filter, so every chip keeps its number while one is chosen.
let searchCounts = null;
function searchResultsHtml(all = items()) {
  searchIndex ??= buildIndex(all, searchContext(all));
  const results = search(searchIndex, all, state.searchQuery, state.searchFilters);
  const unkinded = state.searchFilters.kind ? search(searchIndex, all, state.searchQuery, { ...state.searchFilters, kind: null }) : results;
  searchCounts = Object.fromEntries(Object.entries(unkinded).map(([g, list]) => [g, list.length]));
  return searchViews.searchResults(results, state.searchQuery, { extracted: store.allExtracted(), items: all, searching: searching() });
}

// A re-render while typing puts the caret back where it was.
function keepSearchFocus(typing) {
  if (state.view !== 'search' || !(typing || state.searchFocus)) return;
  const input = app.querySelector('[data-search-input]');
  if (!input) return;
  input.focus({ preventScroll: true });
  if (typing) input.setSelectionRange(typing.selectionStart, typing.selectionEnd);
  state.searchFocus = false;
}

// Typing only repaints the results, so the input keeps its focus and caret.
function paintSearchResults() {
  const box = document.getElementById('search-results');
  if (box) box.innerHTML = searchResultsHtml();
  // The kind chips' counts follow the typing too.
  const row = app.querySelector('.search-screen [aria-label="Kind"]');
  const fresh = row && new DOMParser().parseFromString(searchViews.searchScreen({ filters: state.searchFilters, counts: searching() ? searchCounts : null }), 'text/html').querySelector('[aria-label="Kind"]');
  if (fresh) row.innerHTML = fresh.innerHTML;
}

function setSearchFilter(key, value) {
  state.searchFilters = { ...state.searchFilters, [key]: state.searchFilters[key] === value ? null : value };
  render();
}

function closeSearch() {
  state.view = state.searchFrom;
  window.scrollTo(0, 0);
  render();
}

// A box marked data-grow starts short and grows with what is typed.
document.addEventListener('input', (event) => {
  const box = event.target.closest?.('textarea[data-grow]');
  if (!box) return;
  box.style.height = 'auto';
  box.style.height = `${box.scrollHeight + 2}px`;
});

app.addEventListener('input', (event) => {
  if (event.target.matches('[data-me-search]')) {
    state.meQuery = event.target.value;
    paintMeTimeline();
    return;
  }
  if (!event.target.matches('[data-search-input]')) return;
  state.searchQuery = event.target.value;
  paintSearchResults();
});
app.addEventListener('change', (event) => {
  const key = event.target.dataset.searchDate;
  if (!key) return;
  state.searchFilters = { ...state.searchFilters, [key]: event.target.value || null };
  render();
});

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

// ---------- picture viewer ----------

// Full screen over whatever is open. Photos can be turned and cropped; a saved
// edit goes to a new file (like drawings) and the item points to it.
let viewerOpen = false; // one viewer at a time, even if a slow picture is tapped twice

async function viewImage(id, opener) {
  const item = store.get(id);
  const media = item?.media;
  if (!media || media.type === 'audio' || viewerOpen) return;
  viewerOpen = true;
  let url;
  try {
    url = await mediaSrc(media.file);
  } catch {
    mediaUrls.delete(media.file);
  }
  if (!url) { viewerOpen = false; toast('Could not open this picture. Check the connection and try again.'); return; }
  openViewer({
    url,
    label: media.type === 'drawing' ? 'Drawing' : 'Photo',
    editable: media.type === 'photo',
    opener,
    onError: toast,
    onClose: () => { viewerOpen = false; },
    loadBlob: () => mediaBlob(media.file),
    async onSave(blob) {
      // A newer picture synced in while editing is never replaced by an edit of the old one.
      if (!withMediaFile(store.get(id), 'check', new Date(), media.file)) throw new Error('picture changed');
      const file = `${id}-${Date.now().toString(36)}.jpg`;
      await store.saveMedia(file, blob);
      const latest = store.get(id);
      const next = withMediaFile(latest, file, new Date(), media.file);
      if (!next) throw new Error('picture changed');
      mediaUrls.set(file, URL.createObjectURL(blob));
      if (next.kind === 'task') saveTask(next, latest);
      else save(next);
      // The sheet underneath shows the new picture in place.
      overlay.querySelectorAll('[data-media]').forEach((el) => {
        if (el.dataset.media === media.file) el.dataset.media = file;
      });
      resolveMedia(overlay);
      toast('Photo saved');
    },
  });
}

// ---------- link capture ----------

// The Link button: an address (with an optional name and note) becomes an inbox idea.
function openLinkSheet() {
  const body = sheet.open(views.linkSheet());
  const form = body.querySelector('form');
  const error = form.querySelector('[data-error]');
  form.url.focus();
  form.url.addEventListener('input', () => { error.hidden = true; });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const url = model.normalizeUrl(form.url.value);
    if (!url) { error.hidden = false; form.url.focus(); return; }
    save(ideas.newIdea({ url, text: form.title.value.trim(), note: form.note.value.trim() }, new Date(), crypto.randomUUID()));
    sheet.close();
    toast('Saved to inbox');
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
  if (url) { save(ideas.newIdea({ url, text: title }, new Date(), crypto.randomUUID())); state.view = 'inbox'; render(); toast('Saved to inbox'); return; }
  const text = [title, params.get('text')].filter(Boolean).join(' — ');
  if (text) { save(ideas.newIdea({ text }, new Date(), crypto.randomUUID())); state.view = 'inbox'; render(); toast('Saved to inbox'); }
}

async function runCapture(kind) {
  if (kind === 'link') { openLinkSheet(); return; }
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
  if (result) await saveCapture(result);
}

// A finished capture: an inbox note, or (asTask) a kept idea plus its task.
async function saveCapture(result) {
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
  // A link (from Link, or typed or pasted bare): a link idea; any text is its note.
  const idea = ideas.newIdea(
    result.url ? { url: result.url, note: result.text ?? '', media }
      : !media && model.isJustUrl(result.text) ? { url: result.text } : { text: result.text, media },
    now, id,
  );
  if (!result.asTask) {
    save(idea);
    toast('Saved to inbox');
    return;
  }
  save(ideas.keepIdea(idea, now));
  const timeframe = result.remindAt ? tasks.timeframeFromReminder(result.remindAt, now) : result.timeframe ?? 'today';
  const task = tasks.newTask(
    { text: result.text, sourceIdeaId: idea.id, timeframe, remindAt: result.remindAt },
    now, crypto.randomUUID(),
  );
  if (!saveTask(task, null)) toast('Task saved');
}

// ---------- the + composer ----------

// What is being written: { kind, text, url, media, remindAt, timeframe }. Nothing is
// saved until the kind's save button; Cancel and the backdrop drop it.
// + always opens on Note; "Log a win" and the like open on their own kind.
let compose = null;

function dropComposeMedia() {
  if (compose?.media?.previewUrl) URL.revokeObjectURL(compose.media.previewUrl);
  if (compose) compose.media = null;
}

function openComposer(kind = null) {
  dropComposeMedia();
  compose = { kind: kind ?? 'note', text: '', url: null, media: null, remindAt: null, timeframe: 'today' };
  if (compose.kind === 'mood') compose.kind = 'note';
  showComposer({ focus: true });
}

function showComposer({ focus = false } = {}) {
  if (!compose) return;
  const html = composeViews.composeSheet(compose, new Date(), { canPaste: Boolean(navigator.clipboard?.readText) });
  // Repaints in place when already open, so a kind tap doesn't replay the sheet's entrance.
  const shown = overlay.querySelector('.sheet > .compose')?.parentElement;
  const body = shown ?? sheet.open(html, () => { dropComposeMedia(); compose = null; });
  if (shown) { body.innerHTML = html; resolveMedia(overlay); }
  capture.wireReminderChips(body);
  const form = body.querySelector('form');
  form.addEventListener('submit', (event) => event.preventDefault());
  const syncWhen = () => {
    if (!form.remindAt) return;
    compose.remindAt = form.remindAt.value ? new Date(form.remindAt.value).toISOString() : null;
    const tf = form.querySelector('[data-timeframes]');
    if (tf) tf.hidden = Boolean(form.remindAt.value);
  };
  form.querySelectorAll('[data-remind]').forEach((chip) => chip.addEventListener('click', syncWhen));
  form.remindAt?.addEventListener('input', syncWhen);
  if (focus) form.text.focus();
}

function readComposer() {
  const form = overlay.querySelector('form.compose');
  if (!form || !compose) return;
  compose.text = form.text.value;
  if (form.url) compose.url = form.url.value;
  if (form.remindAt) compose.remindAt = form.remindAt.value ? new Date(form.remindAt.value).toISOString() : null;
}

async function attachToCompose(tool) {
  readComposer();
  const kept = compose;
  let result = null;
  try {
    if (tool === 'photo') result = await capture.capturePhoto();
    if (tool === 'audio') result = await capture.captureAudio(sheet);
    if (tool === 'draw') result = await capture.captureDrawing(sheet);
  } catch (error) {
    toast(error?.code === 'denied' ? DENIED[tool === 'draw' ? 'draw' : tool] ?? 'That is switched off on this device.' : 'This device cannot do that here.');
  }
  compose = kept;
  if (result?.blob) {
    dropComposeMedia();
    compose.media = { blob: result.blob, mediaType: result.mediaType, ink: result.ink ?? null, previewUrl: URL.createObjectURL(result.blob) };
    if (!compose.text.trim() && result.text) compose.text = result.text;
  }
  showComposer();
}

async function saveComposer() {
  readComposer();
  const c = compose;
  if (!c) return;
  const text = c.text.trim();
  const now = new Date();
  if (c.kind === 'note' || c.kind === 'task') {
    const url = c.url != null && c.kind === 'note' ? model.normalizeUrl(c.url) : null;
    if (c.url != null && c.url.trim() && c.kind === 'note' && !url) {
      overlay.querySelector('form.compose [data-error]')?.removeAttribute('hidden');
      overlay.querySelector('form.compose input[name="url"]')?.focus();
      return;
    }
    if (!text && !c.media && !url) { overlay.querySelector('form.compose textarea')?.focus(); return; }
    compose = null;
    sheet.close();
    await saveCapture({
      text, url, blob: c.media?.blob ?? null, mediaType: c.media?.mediaType ?? null, ink: c.media?.ink ?? null,
      remindAt: c.kind === 'task' ? c.remindAt : null, asTask: c.kind === 'task', timeframe: c.remindAt ? null : c.timeframe,
    });
    if (c.media?.previewUrl) URL.revokeObjectURL(c.media.previewUrl);
    return;
  }
  compose = null;
  sheet.close();
  // A win's or bank entry's photo is stored under the entry's own id.
  const withPhoto = async (entry) => {
    if (!c.media?.blob) return entry;
    try {
      return { ...entry, media: await storeCaptureFiles({ blob: c.media.blob, mediaType: 'photo' }, entry.id) };
    } catch {
      toast(STORAGE_FULL);
      return entry;
    } finally {
      URL.revokeObjectURL(c.media.previewUrl);
    }
  };
  if (c.kind === 'win') {
    const win = await withPhoto(menu.newWin({ text, when: checkin.dayKey(now) }, now));
    if (!text) { openNewWin(win); return; }
    save(win);
    toast('Win saved 🏆');
    render();
  } else if (c.kind === 'bank') {
    const id = bank.newBank(now).id;
    const media = c.media?.blob ? (await withPhoto({ id })).media ?? null : null;
    openNewBank(null, null, { progress: text, media });
  } else if (c.kind === 'setback') {
    if (c.media?.previewUrl) URL.revokeObjectURL(c.media.previewUrl);
    openStop();
    if (text && stopState) { stopState.draft = stop.editSetback(stopState.draft, { story: text }, now); showStop({ focus: true }); }
  }
}

// Holding + for a moment records a voice note straight to the Inbox. A bubble
// says so until + is first used, on this device.
const HOLD_HINT_KEY = 'secondbrain-hold-hint-seen';
function holdHintSeen() { try { return localStorage.getItem(HOLD_HINT_KEY) === '1'; } catch { return true; } }
function markHoldHintSeen() {
  if (holdHintSeen()) return;
  try { localStorage.setItem(HOLD_HINT_KEY, '1'); } catch { /* private mode */ }
  document.querySelector('.tab-hint')?.remove();
}
let holdTimer = null;
let held = false;
document.addEventListener('pointerdown', (event) => {
  if (!event.target.closest('.tab-add')) return;
  markHoldHintSeen();
  held = false;
  clearTimeout(holdTimer);
  holdTimer = setTimeout(() => { held = true; runCapture('audio'); }, 500);
});
for (const type of ['pointerup', 'pointercancel', 'pointerleave']) {
  document.addEventListener(type, () => clearTimeout(holdTimer), true);
}

// A win or bank entry in its sheet gets (or loses) its photo. Nothing is saved
// until the sheet's Save, as with its other fields.
function setEntryMedia(winDraft, bankRead, media) {
  const patch = (entry) => {
    const { media: _old, ...rest } = entry;
    return media ? { ...rest, media, updatedAt: new Date().toISOString() } : { ...rest, updatedAt: new Date().toISOString() };
  };
  if (winDraft && winState) {
    winState = { ...winState, draft: patch(winDraft) };
    showWin();
  } else if (bankRead && bankState) {
    bankState = { ...bankState, draft: patch(bankRead.next), edited: true, unticked: bankRead.unticked };
    showBankSheet();
  }
}

// ---------- actions ----------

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

// ---------- processing the inbox ----------

// One round through the inbox: the ideas as they were when it started, from
// the one tapped. step: 'idea' | 'task' (its details) | 'end'.
// library: a task made from one idea opened from the library or grid (not an inbox round).
let processing = null; // { queue, index, step, draft, showProjects, skipped, shownId, shownAt, library, back }

function startProcessing(fromId) {
  const list = ideas.inboxIdeas(items());
  if (!list.length) { processing = null; sheet.close(); render(); return; }
  const at = Math.max(0, list.findIndex((i) => i.id === fromId));
  const queue = [...list.slice(at), ...list.slice(0, at)].map((i) => i.id);
  processing = { queue, index: 0, step: 'idea', draft: null, showProjects: false, skipped: new Set(), shownId: null, shownAt: null };
  showProcessing({ top: true });
}

const isInInbox = (id) => store.get(id)?.kind === 'idea' && store.get(id).status === 'inbox';
const isLiveIdea = (id) => store.get(id)?.kind === 'idea' && ['inbox', 'kept'].includes(store.get(id).status);

function currentIdea() {
  if (!processing) return null;
  const { queue } = processing;
  // Ideas sorted on another device since the round started are passed over.
  const usable = processing.library ? isLiveIdea : isInInbox;
  while (processing.index < queue.length && !usable(queue[processing.index])) processing.index += 1;
  return processing.index < queue.length ? store.get(queue[processing.index]) : null;
}

// Paints the full-screen sheet in place, so taps on chips don't replay its entrance.
function paintProcessing(html, top) {
  const shown = overlay.querySelector('.sheet > .process')?.parentElement;
  const body = shown ?? sheet.open(html, () => { processing = null; });
  if (shown) body.innerHTML = html;
  if (shown) resolveMedia(body);
  if (top) body.scrollTop = 0;
  if (processing?.step === 'task') {
    capture.wireReminderChips(body);
    body.querySelector('form').addEventListener('submit', (event) => event.preventDefault());
  }
}

function showProcessing({ top = false } = {}) {
  if (!processing) return;
  const idea = currentIdea();
  if (!idea && processing.library) { processing = null; sheet.close(); return; }
  if (!idea) {
    processing.step = 'end';
    const left = [...processing.skipped].filter(isInInbox).length;
    paintProcessing(processViews.inboxDone(left), true);
    return;
  }
  if (idea.id !== processing.shownId) {
    processing.shownId = idea.id;
    processing.shownAt = performance.now();
  }
  const extracted = store.extracted(idea.id);
  const shared = {
    contexts: contextList(settings()),
    projects: activeProjects(items()),
    extracted,
    showProjects: processing.showProjects,
  };
  paintProcessing(processing.step === 'task'
    ? processViews.taskDetailsSheet(idea, { ...shared, draft: processing.draft, now: new Date() })
    : processViews.processScreen(idea, {
      ...shared,
      position: processing.index + 1,
      total: processing.queue.length,
      suggested: extracted?.suggestedContexts ?? [],
      itemWaitLabel: idea.waitingOn?.type === 'item' ? waitingLabel(idea, items(), new Date()) : '',
    }), top);
}

// The task form's typed values, kept in the draft before each repaint.
function readTaskForm() {
  const form = overlay.querySelector('form.process-task');
  if (!form || !processing?.draft) return;
  processing.draft.text = form.text.value;
  processing.draft.firstStep = form.firstStep.value;
  processing.draft.remindAt = form.remindAt.value ? new Date(form.remindAt.value).toISOString() : null;
}

// A chip tap: on the task step it changes the draft; on the idea it is saved at once.
function changeProcessing(onDraft, onIdea) {
  if (!processing) return;
  if (processing.step === 'task') {
    readTaskForm();
    onDraft(processing.draft);
  } else if (onIdea) {
    const idea = currentIdea();
    if (!idea) return;
    save(onIdea(idea, new Date()));
  }
  showProcessing();
}

// Shows the next idea at once; the celebration plays over the old card's spot.
function advance(celebrate) {
  const rect = overlay.querySelector('.process-card, .process-task')?.getBoundingClientRect();
  processing.index += 1;
  processing.step = 'idea';
  processing.draft = null;
  processing.showProjects = false;
  const finished = !currentIdea();
  if (finished && !ideas.inboxIdeas(items()).length) celebrator.finale();
  else if (celebrate && rect) celebrator.small(rect);
  showProcessing({ top: true });
}

const tapTooSoon = () => !processViews.acceptsTap(processing?.shownAt, performance.now());

function decide(choice) {
  const idea = currentIdea();
  if (!idea || tapTooSoon()) return;
  const now = new Date();
  const extracted = store.extracted(idea.id);
  if (choice === 'task') {
    processing.step = 'task';
    processing.draft = processViews.taskDraft(idea, extracted);
    processing.showProjects = false;
    showProcessing({ top: true });
    return;
  }
  if (choice === 'skip') { processing.skipped.add(idea.id); advance(false); return; }
  if (choice === 'keep') save(ideas.keepIdea(idea, now));
  if (choice === 'bin') save(ideas.binIdea(idea, now));
  if (choice === 'project') {
    const project = newProject({ name: idea.text || extracted?.linkTitle || 'New project' }, now, crypto.randomUUID());
    save(project);
    save(ideas.editIdea(ideas.keepIdea(idea, now), { projectId: project.id }, now));
    sheet.back = () => openProject(project.id); // the page opens when the round ends
    toast('Project started');
  }
  if (choice === 'inspire') {
    const page = model.newPage({ title: idea.text || extracted?.linkTitle || '', body: '' }, now, crypto.randomUUID());
    save({ ...page, sourceIdeaId: idea.id, ...(idea.media ? { media: idea.media } : {}) });
    save(ideas.keepIdea(idea, now));
  }
  advance(true);
}

function saveTaskFromIdea() {
  readTaskForm();
  const idea = currentIdea();
  const draft = processing?.draft;
  if (!idea || !draft?.timeframe || tapTooSoon()) return;
  const text = draft.text.trim();
  if (!text) {
    overlay.querySelector('form.process-task input[name="text"]')?.focus();
    toast('Give the task a few words');
    return;
  }
  const now = new Date();
  let task = tasks.newTask({
    text, firstStep: draft.firstStep.trim(), timeframe: draft.timeframe, sourceIdeaId: idea.id,
    projectId: draft.projectId, contexts: draft.contexts, remindAt: draft.remindAt, lowDay: draft.lowDay,
  }, now, crypto.randomUUID());
  if (draft.important != null && draft.urgentByHand) {
    task = placeOnGrid(task, QUADRANTS.find((q) => q.important === draft.important && q.urgent === draft.urgent).id, now);
  } else if (draft.important != null) {
    task = tasks.setImportant(task, draft.important, now);
  } else if (draft.urgentByHand) {
    task = tasks.setUrgent(task, draft.urgent, now);
  }
  if (draft.waitingWhat) task = waitOnExternal(task, draft.waitingWhat, now);
  // The task carries the wait from here, so the kept idea doesn't nudge as well.
  const kept = ideas.keepIdea(idea, now);
  save(kept.waitingOn?.type === 'external' ? stopWaiting(kept, now) : kept);
  if (processing.library) {
    const rect = overlay.querySelector('.process-task')?.getBoundingClientRect();
    processing = null;
    sheet.close(); // returns to where the idea was opened from
    celebrator.small(rect);
    if (!saveTask(task, null)) toast('Task saved');
    return;
  }
  saveTask(task, null);
  advance(true);
}

// "Make a task" from the idea sheet: the same task step as processing, for this one idea.
function startIdeaTask(id, back) {
  const idea = store.get(id);
  if (!idea) return;
  processing = {
    queue: [id], index: 0, step: 'task', draft: processViews.taskDraft(idea, store.extracted(id)),
    showProjects: false, skipped: new Set(), shownId: null, shownAt: null, library: true, back,
  };
  showProcessing({ top: true });
  sheet.back = back; // Close and Save return to where the idea was opened from
}

// ---------- task sheet ----------

let taskSheetState = null; // { id, showProjects, waitPick, back }

function openTaskSheet(id, back = null) {
  taskSheetState = { id, showProjects: false, waitPick: false, back };
  showTaskSheet({ top: true });
}

// Paints in place when already open, so chip taps don't replay the entrance.
function showTaskSheet({ top = false } = {}) {
  const task = taskSheetState && store.get(taskSheetState.id);
  if (!task || task.kind !== 'task' || task.state !== 'open') { taskSheetState = null; sheet.close(); return; }
  const all = items();
  const html = taskViews.taskSheet(task, {
    items: all,
    contexts: contextList(settings()),
    projects: activeProjects(all),
    now: new Date(),
    showProjects: taskSheetState.showProjects,
    waitPick: taskSheetState.waitPick,
    extracted: task.sourceIdeaId ? store.extracted(task.sourceIdeaId) : null,
  });
  const shown = overlay.querySelector('.sheet > .task-sheet')?.parentElement;
  const body = shown ?? sheet.open(html, () => { commitTaskForm(); taskSheetState = null; }, taskSheetState.back);
  if (shown) { body.innerHTML = html; resolveMedia(body); }
  if (top) body.scrollTop = 0;
  const form = body.querySelector('form');
  form.addEventListener('submit', (event) => event.preventDefault());
  form.addEventListener('change', commitTaskForm);
  capture.wireReminderChips(body);
  body.querySelectorAll('[data-remind]').forEach((chip) => chip.addEventListener('click', commitTaskForm));
}

// Typed fields are kept as they change, and before anything else touches the task.
function commitTaskForm() {
  const form = overlay.querySelector('form.task-sheet');
  const task = taskSheetState && store.get(taskSheetState.id);
  if (!form || !task || task.state !== 'open') return;
  const text = form.text.value.trim();
  const typed = form.remindAt.value ? new Date(form.remindAt.value).toISOString() : null;
  // The picker shows minutes only; the same minute keeps the stored time.
  const sameMinute = typed && task.remindAt && Math.floor(Date.parse(typed) / 60000) === Math.floor(Date.parse(task.remindAt) / 60000);
  const patch = {
    text: text || task.text,
    firstStep: form.firstStep.value.trim(),
    remindAt: sameMinute ? task.remindAt : typed,
  };
  if (!text) { form.text.value = task.text; toast('A task needs a few words'); }
  if (Object.keys(patch).every((k) => patch[k] === (task[k] ?? (k === 'firstStep' ? '' : null)))) return;
  saveTask(tasks.editTask(task, patch, new Date()), task);
}

// A chip tap: fn(task, now) returns the changed task, or null for no change.
function changeTask(fn) {
  commitTaskForm();
  const task = taskSheetState && store.get(taskSheetState.id);
  if (!task) return;
  const next = fn(task, new Date());
  if (next) saveTask(next, task);
  showTaskSheet();
}

const WAIT_PROBLEM = {
  self: 'A task cannot wait on itself.',
  cycle: 'That task is already waiting on this one, so this one cannot wait on it.',
};

// ---------- idea sheet ----------

let ideaSheetState = null; // { id, showProjects, waitPick, back }

function openIdeaSheet(id, back = null) {
  ideaSheetState = { id, showProjects: false, waitPick: false, back };
  showIdeaSheet({ top: true });
}

const ideaIsLive = (idea) => idea?.kind === 'idea' && (idea.status === 'inbox' || idea.status === 'kept');

// Paints in place when already open, so chip taps don't replay the entrance.
function showIdeaSheet({ top = false } = {}) {
  const idea = ideaSheetState && store.get(ideaSheetState.id);
  if (!ideaIsLive(idea)) { ideaSheetState = null; sheet.close(); return; }
  const all = items();
  const html = ideaViews.ideaSheet(idea, {
    items: all,
    contexts: contextList(settings()),
    projects: activeProjects(all),
    now: new Date(),
    extracted: store.extracted(idea.id),
    showProjects: ideaSheetState.showProjects,
    waitPick: ideaSheetState.waitPick,
  });
  const shown = overlay.querySelector('.sheet > .idea-sheet')?.parentElement;
  const body = shown ?? sheet.open(html, () => { commitIdeaForm(); ideaSheetState = null; }, ideaSheetState.back);
  if (shown) { body.innerHTML = html; resolveMedia(body); }
  if (top) body.scrollTop = 0;
  const form = body.querySelector('form');
  form.addEventListener('submit', (event) => event.preventDefault());
  form.addEventListener('change', commitIdeaForm);
}

// Text and note are kept as they change, and before anything else touches the idea.
function commitIdeaForm() {
  const form = overlay.querySelector('form.idea-sheet');
  const idea = ideaSheetState && store.get(ideaSheetState.id);
  if (!form || !ideaIsLive(idea)) return;
  const patch = { text: form.text.value.trim(), note: form.note.value.trim() };
  if (patch.text === (idea.text ?? '') && patch.note === (idea.note ?? '')) return;
  save(ideas.editIdea(idea, patch, new Date()));
}

// A chip tap: fn(idea, now) returns the changed idea, or null for no change.
function changeIdea(fn) {
  commitIdeaForm();
  const idea = ideaSheetState && store.get(ideaSheetState.id);
  if (!ideaIsLive(idea)) return;
  const next = fn(idea, new Date());
  if (next) save(next);
  showIdeaSheet();
}

// ---------- projects ----------

let projectPageState = null; // { id, doneOpen }

// Paints in place when the page is already open, so a completed task updates the progress live.
function showProjectPage() {
  const project = projectPageState && store.get(projectPageState.id);
  if (!project || project.kind !== 'project') { projectPageState = null; sheet.close(); return; }
  const html = projectViews.projectPage(project, items(), new Date(), {
    contexts: contextList(settings()), extracted: store.allExtracted(), doneOpen: projectPageState.doneOpen,
  });
  const shown = overlay.querySelector('.sheet > .project-page')?.parentElement;
  const body = shown ?? sheet.open(html, () => { projectPageState = null; });
  if (shown) body.innerHTML = html;
  return body;
}

function openProject(id) {
  if (!store.get(id)) return;
  projectPageState = { id, doneOpen: false };
  showProjectPage().scrollTop = 0;
}

function refreshProjectPage() {
  if (projectPageState && overlay.querySelector('.sheet > .project-page')) showProjectPage();
}

// project: an existing one, or null to start a new one (whose page opens once it is saved).
function openProjectSheet(project) {
  const back = project && projectPageState?.id === project.id ? () => openProject(project.id) : null;
  const body = sheet.open(projectViews.projectSheet(project), null, back);
  body.querySelector('form').addEventListener('submit', (event) => {
    event.preventDefault();
    saveProjectForm(event.target, project);
  });
  if (!project) body.querySelector('[name="name"]').focus();
}

function saveProjectForm(form, project) {
  const name = form.name.value.trim();
  if (!name) { form.name.focus(); toast('Give the project a name'); return; }
  const now = new Date();
  const status = form.status.value || 'active';
  const fields = { name, emoji: form.emoji.value.trim() || '📁', goal: form.goal.value.trim() };
  if (!project) {
    let created = newProject(fields, now, crypto.randomUUID());
    if (status !== 'active') created = editProject(created, { status }, now);
    save(created);
    sheet.close();
    openProject(created.id);
    toast('Project started');
    return;
  }
  const next = editProject(project, { ...fields, status }, now);
  save(next);
  sheet.close(); // returns to the project page
  if (projectJustFinished(project, next)) {
    celebrator.finale();
    toast('Project done. Well done! Add it to your Winning Menu below.');
  }
}

let projectTaskDraft = null; // { projectId, text, firstStep, timeframe }

function readProjectTaskForm() {
  const form = overlay.querySelector('form.project-task-sheet');
  if (!form || !projectTaskDraft) return;
  projectTaskDraft.text = form.text.value;
  projectTaskDraft.firstStep = form.firstStep.value;
}

function showProjectTask() {
  const project = projectTaskDraft && store.get(projectTaskDraft.projectId);
  if (!project) { projectTaskDraft = null; sheet.close(); return; }
  const html = projectViews.projectTaskSheet(project, projectTaskDraft);
  const shown = overlay.querySelector('.sheet > .project-task-sheet')?.parentElement;
  const body = shown ?? sheet.open(html, () => { projectTaskDraft = null; }, () => { projectTaskDraft = null; openProject(project.id); });
  if (shown) body.innerHTML = html;
  body.querySelector('form').addEventListener('submit', (event) => {
    event.preventDefault();
    saveProjectTask();
  });
}

function openProjectTask(projectId) {
  projectTaskDraft = { projectId, text: '', firstStep: '', timeframe: null };
  showProjectTask();
  overlay.querySelector('form.project-task-sheet [name="text"]')?.focus();
}

function saveProjectTask() {
  readProjectTaskForm();
  const draft = projectTaskDraft;
  if (!draft?.timeframe) return;
  const text = draft.text.trim();
  if (!text) {
    overlay.querySelector('form.project-task-sheet [name="text"]')?.focus();
    toast('Give the task a few words');
    return;
  }
  save(tasks.newTask({ text, firstStep: draft.firstStep.trim(), timeframe: draft.timeframe, projectId: draft.projectId }, new Date(), crypto.randomUUID()));
  projectTaskDraft = null;
  sheet.close(); // returns to the project page
  toast('Task added');
}

// ---------- brain mood ----------

const dietOptions = () => checkin.dietList(settings());
const strengthOptions = () => strengthsLib.strengthList(settings());
const checkedStrengths = (form) => [...form.querySelectorAll('input[name="strength"]:checked')].map((el) => el.value);

// Today: question card, "Me today", then today's tasks.
function todayHtml(all, now, loading) {
  const strip = loading ? '' : meViews.meStrip(meLib.meToday(all, now));
  return taskViews.today(all, now, { context: state.context, contexts: contextList(settings()), loading, showAll: state.todayAll, strip, extracted: store.allExtracted() });
}

// The grid opens on the newest day (right); a re-draw keeps where it was scrolled.
function keepPatternsScroll(before) {
  const box = state.view === 'patterns' && app.querySelector('.pat-scroll');
  if (!box) return;
  if (state.patternsToEnd || before === null) box.scrollLeft = box.scrollWidth;
  else box.scrollLeft = before;
  state.patternsToEnd = false;
}

function openPatterns() {
  state.view = 'patterns';
  state.patternsToEnd = true;
  window.scrollTo(0, 0);
  render();
}

// The entry being edited: { id, draft, isNew, back }. A new mood is a draft
// until something is answered; after that it is read back from the store.
let checkinState = null;

function currentCheckin() {
  const saved = store.get(checkinState.id);
  return checkin.isEntry(saved) ? saved : checkinState.draft;
}

function saveCheckin(next) {
  if (!store.get(next.id) && checkin.isEmpty(next)) return;
  save(next);
}

// A fresh mood: now, or (day given) for an earlier day.
function openNewMood(day = null, back = null, { quick = true, notes = '' } = {}) {
  const now = new Date();
  if (day && day > checkin.dayKey(now)) return; // nothing for days still to come
  const blank = checkin.newMood(now, { day });
  const draft = notes ? checkin.setNotes(blank, notes, now) : blank;
  checkinState = { id: draft.id, draft, isNew: true, back, quick };
  showCheckinSheet({ top: true });
}

// An existing mood entry, or an old check-in, to edit.
function openEntry(id, back = null) {
  const entry = store.get(id);
  if (!checkin.isEntry(entry)) return;
  checkinState = { id, draft: entry, isNew: false, back };
  showCheckinSheet({ top: true });
}

// A day's entries (from Patterns): each opens to edit, and comes back here.
function openMoodDay(day) {
  const today = checkin.dayKey(new Date());
  if (day > today) return;
  const html = checkinViews.dayEntriesSheet(day, checkin.entriesFor(items(), day), { today, dietOptions: dietOptions() });
  sheet.open(html);
}

// Paints in place when already open, so dot taps don't replay the entrance.
function showCheckinSheet({ top = false, focus = null } = {}) {
  if (!checkinState) return;
  const voiced = checkin.hasVoice(currentCheckin());
  const opts = { today: checkin.dayKey(new Date()), dietOptions: dietOptions(), isNew: checkinState.isNew, transcript: voiced ? store.extracted(checkinState.id)?.transcript ?? '' : '' };
  const html = checkinState.quick
    ? checkinViews.quickMoodSheet(currentCheckin(), { ...opts, quick: checkin.topFeelings(items()) })
    : checkinViews.checkinSheet(currentCheckin(), { ...opts, quick: checkin.topFeelings(items()) });
  const shown = overlay.querySelector(checkinState.quick ? '.sheet > .quick-mood' : '.sheet > .checkin-sheet:not(.quick-mood)')?.parentElement;
  const body = shown ?? sheet.open(html, () => { commitCheckinForm(); checkinState = null; render(); }, checkinState.back);
  if (shown) {
    const scroll = body.scrollTop;
    body.innerHTML = html;
    body.scrollTop = scroll;
  }
  if (top) body.scrollTop = 0;
  if (focus) body.querySelector(focus)?.focus({ preventScroll: true });
  const form = body.querySelector('form');
  form.addEventListener('submit', (event) => event.preventDefault());
  form.addEventListener('change', commitCheckinForm);
  return body;
}

// ---------- Confidence Bank ----------

// The entry being written: { id, draft, back }. Nothing is saved until Save;
// Close, the backdrop and Escape all leave the store as it was.
let bankState = null;

const winTitle = (item) => (item.kind === 'idea' ? views.ideaText(item, store.extracted(item.id)) : '') || item.text || '';

function showBankSheet() {
  if (!bankState) return;
  const saved = store.get(bankState.id);
  const entry = bank.sheetEntry(saved, bankState);
  const wins = bank.winsForBank(items(), entry.day, { exceptId: entry.id, titleOf: winTitle });
  const body = sheet.open(bankViews.bankSheet(entry, { wins, today: bank.bankDay(new Date()), saved: bank.isBank(saved), strengths: strengthOptions(), unticked: bankState.unticked ?? [] }), null, bankState.back);
  body.querySelector('form').addEventListener('submit', (event) => event.preventDefault());
}

// A new entry: for bankDay(now), or for `day`. "+ Bank" on today's Wins
// between 00:00 and 03:59 means last night, like the evening card.
function openNewBank(day = null, back = null, { progress = '', media = null } = {}) {
  const now = new Date();
  const today = checkin.dayKey(now);
  if (day && day > today) return;
  const onDay = !day || day === today ? bank.bankDay(now) : day;
  const fresh = bank.newBank(now, { day: onDay });
  const typed = progress ? bank.editBank(fresh, { progress }, now) : fresh;
  const draft = media ? { ...typed, media } : typed;
  bankState = { id: draft.id, draft, back, edited: Boolean(media) };
  showBankSheet();
}

function openBank(id, back = null) {
  const entry = store.get(id);
  if (!bank.isBank(entry)) return;
  bankState = { id, draft: entry, back };
  showBankSheet();
}

// ---------- S.T.O.P. after a setback ----------

// The flow in progress: { draft, step, choice, checkBack, allMatches }. Nothing
// is saved until Save; Close, the backdrop and Escape all leave the store as it was.
let stopState = null;
const STOP_STEPS = ['story', 'facts', 'obstacle', 'system', 'friend'];

function openStop(taskId = null) {
  stopState = { draft: stop.newSetback(new Date(), { taskId }), step: 'story', choice: { kind: 'new', text: '' }, checkBack: false, allMatches: false };
  showStop({ focus: true });
}

function showStop({ focus = false } = {}) {
  if (!stopState) return;
  const { draft, step, choice, checkBack, allMatches } = stopState;
  const task = draft.taskId && store.get(draft.taskId);
  const html = stopViews.stopSheet(draft, {
    step, choice, checkBack, allMatches,
    matches: stop.matchingSystems(items(), draft.obstacles),
    nudge: stop.storyWords(draft.facts).length > 0,
    taskText: task?.text ?? '',
  });
  // Paints in place when already open, so taps don't replay the sheet's entrance.
  const shown = overlay.querySelector('.sheet > .stop-sheet')?.parentElement;
  const body = shown ?? sheet.open(html);
  if (shown) { body.innerHTML = html; body.scrollTop = 0; }
  const form = body.querySelector('form');
  form.addEventListener('submit', (event) => event.preventDefault());
  // The nudge follows the typing without repainting the sheet (keeps focus).
  form.facts?.addEventListener('input', () => {
    const line = form.querySelector('.stop-nudge');
    if (line) line.textContent = stop.storyWords(form.facts.value).length ? 'That sounds like the story. What actually happened?' : '';
  });
  if (focus) {
    const target = stopViews.stopFocus(step);
    if (target) form.querySelector(target)?.focus({ preventScroll: true });
  }
}

// Keeps what is typed on the current step in stopState.
function readStopForm() {
  const form = overlay.querySelector('form.stop-sheet');
  if (!form || !stopState) return;
  const now = new Date();
  const patch = {};
  for (const k of ['story', 'facts', 'obstacleNote', 'friend']) if (form[k]) patch[k] = form[k].value;
  stopState.draft = stop.editSetback(stopState.draft, patch, now);
  if (form.systemText) stopState.choice = { ...stopState.choice, text: form.systemText.value };
  if (form.learned) stopState.choice = { ...stopState.choice, learned: form.learned.value };
  if (form.checkBack) stopState.checkBack = form.checkBack.checked;
}

function stopStep(delta) {
  readStopForm();
  const i = STOP_STEPS.indexOf(stopState.step) + delta;
  stopState.step = STOP_STEPS[Math.max(0, Math.min(STOP_STEPS.length - 1, i))];
  showStop({ focus: true });
}

function saveStop() {
  readStopForm();
  const now = new Date();
  const out = stop.finishSetback(stopState.draft, { items: items(), now, choice: stopState.choice, checkBack: stopState.checkBack, taskId: crypto.randomUUID() });
  for (const item of out) item.kind === 'task' ? saveTask(item, null) : save(item);
  stopState = null;
  sheet.close();
  render();
  if (out.length) toast("Saved. That's the story set down.");
}

// A system's sheet; `adjusting` shows the v<n+1> form. `checkTaskId` closes that check task when the adjust is saved.
let systemState = null;

function openSystem(id, { adjusting = false, checkTaskId = null } = {}) {
  const sys = store.get(id);
  if (!stop.isSystem(sys)) return;
  systemState = { id, checkTaskId };
  sheet.open(stopViews.systemSheet(sys, { setbacks: stop.setbacksFor(items(), id), adjusting }));
}

function openSetback(id, { editing = false } = {}) {
  const s = store.get(id);
  if (!stop.isSetback(s)) return;
  const sys = s.systemId && store.get(s.systemId);
  const html = stopViews.setbackSheet(s, { system: stop.isSystem(sys) ? sys : null, editing });
  // Paints in place when a setback is already open, so Edit/Cancel don't replay the entrance.
  const shown = overlay.querySelector('.sheet > .setback-sheet')?.parentElement;
  const body = shown ?? sheet.open(html);
  if (shown) { body.innerHTML = html; body.scrollTop = 0; }
  const form = body.querySelector('form.setback-edit');
  form?.addEventListener('submit', (event) => event.preventDefault());
  if (editing) form?.facts.focus({ preventScroll: true });
}

// "It's working": mark it, close its open check task as a win, then offer the bank.
function systemWorking(sys, now) {
  const task = sys.checkTaskId && store.get(sys.checkTaskId);
  save({ ...stop.markWorking(sys, now), checkTaskId: null, updatedAt: now.toISOString() });
  if (task?.kind === 'task' && task.state === 'open') saveTask(tasks.completeTask(task, now), task);
  sheet.close();
  render();
  openNewBank(null, null, { progress: `System working: ${stop.currentVersion(sys).text}` });
}

// ---------- Winning Menu ----------

// The win being written: { draft, saved }. Nothing is saved until Save.
let winState = null;
let menuFrom = 'me';

let atlasFrom = 'me';

function openAtlas() {
  if (state.view !== 'atlas') atlasFrom = state.view;
  sheet.close();
  state.atlasWindow = null;
  state.view = 'atlas';
  window.scrollTo(0, 0);
  render();
}

// Read-only: what used this strength. Each row opens its own sheet, which comes back here.
function openEvidence(id) {
  const strength = strengthOptions().find((s) => s.id === id);
  if (!strength) return;
  sheet.open(strengthViews.evidenceSheet(strength, strengthsLib.evidence(items(), id)));
}

function openMenu() {
  if (state.view !== 'menu') menuFrom = state.view;
  sheet.close();
  state.view = 'menu';
  window.scrollTo(0, 0);
  render();
}

function showWin() {
  if (!winState) return;
  const linked = winState.draft.projectId ? store.get(winState.draft.projectId) : null;
  const body = sheet.open(menuViews.winSheet(winState.draft, { projects: activeProjects(items()), linked: linked?.kind === 'project' ? linked : null, saved: winState.saved, strengths: strengthOptions() }), null, winState.back);
  body.querySelector('form').addEventListener('submit', (event) => event.preventDefault());
}

// The open win sheet as a win (not saved), or null.
function winFromForm() {
  const form = overlay.querySelector('form.win-sheet');
  if (!form || !winState) return null;
  return menu.editWin(winState.draft, {
    text: form.text.value, when: form.when.value, biggest: form.biggest.checked, projectId: form.projectId.value, note: form.note.value,
    strengths: strengthsLib.readStrengths(checkedStrengths(form), winState.draft.strengths, strengthOptions()),
  }, new Date());
}

function openWin(id, back = null) {
  const w = store.get(id);
  if (!menu.isWin(w)) return;
  winState = { draft: w, saved: true, back };
  showWin();
}

function openNewWin(draft, back = null) {
  winState = { draft, saved: false, back };
  showWin();
}

// Rereading: { shown: ids already shown this time, back: returns to the task it was opened from }.
let rereadState = null;

function showReread() {
  if (!rereadState) return;
  const first = !rereadState.shown.length;
  const picked = bank.pickReread(items(), { shown: rereadState.shown });
  rereadState.shown.push(...picked.map((e) => e.id));
  const more = items().some((i) => bank.isBank(i) && !bank.isEmptyBank(i) && !rereadState.shown.includes(i.id));
  // Biggest wins lead the first page only; More pages through bank entries.
  const biggest = first ? menu.pickBiggest(items()) : [];
  const body = sheet.open(bankViews.rereadSheet(picked, { more, biggest }), null, rereadState.back);
  body.scrollTop = 0;
}

// From a task sheet, closing the reread goes back to that task.
function openReread(el) {
  let back = null;
  const taskForm = el.closest('form.task-sheet');
  if (taskForm) {
    commitTaskForm();
    const { id } = taskForm.dataset;
    const taskBack = taskSheetState?.back ?? null;
    taskSheetState = null;
    back = () => { if (store.get(id)?.state === 'open') openTaskSheet(id, taskBack); };
  }
  rereadState = { shown: [], back };
  showReread();
}

function openBankDay(day) {
  sheet.open(bankViews.bankDaySheet(day, bank.bankFor(items(), day), { today: bank.bankDay(new Date()) }));
}

// Reads the form into the entry. Returns the entry, or null when there was nothing to keep.
// The open bank sheet as an entry (not saved): { next, saved } or null.
function bankFromForm() {
  const form = overlay.querySelector('form.bank-sheet');
  if (!form || !bankState || form.dataset.id !== bankState.id) return null;
  const saved = store.get(bankState.id);
  const base = bank.sheetEntry(saved, bankState);
  const unticked = [...form.querySelectorAll('input[name="win"]:not(:checked)')].map((el) => el.dataset.fromId).filter(Boolean);
  const ticked = [...form.querySelectorAll('input[name="win"]:checked')]
    .map((el) => ({ text: el.dataset.text, ...(el.dataset.fromId ? { fromId: el.dataset.fromId } : {}) }));
  const own = form.successOwn.value.split('\n').map((text) => ({ text }));
  const strengths = strengthsLib.readStrengths(checkedStrengths(form), base.strengths, strengthOptions());
  const next = bank.editBank(base, { effort: form.effort.value, progress: form.progress.value, success: [...ticked, ...own], strengths }, new Date());
  return { next, saved: bank.isBank(saved), unticked };
}

function commitBankForm() {
  const read = bankFromForm();
  if (!read) return null;
  const { next } = read;
  if (bank.isEmptyBank(next) && !read.saved) return null;
  save(next);
  return next;
}

// Typed fields are kept as they change, and before anything else touches the check-in.
function commitCheckinForm() {
  const form = overlay.querySelector('form.checkin-sheet');
  if (!form || !checkinState || form.dataset.id !== checkinState.id) return;
  const c = currentCheckin();
  const now = new Date();
  let next = c;
  const notes = form.notes.value.trim();
  if (notes !== String(c.notes ?? '').trim()) next = checkin.setNotes(next, notes, now);
  if (form.dietNote) {
    const dietNote = form.dietNote.value.trim();
    if (dietNote !== String(c.dietNote ?? '').trim()) next = checkin.setDietNote(next, dietNote, now);
  }
  if (form.comedownAt) {
    const typed = form.comedownAt.value.slice(0, 5);
    const at = /^([01]\d|2[0-3]):[0-5]\d$/.test(typed) ? typed : null;
    if (at !== (c.comedownAt ?? null)) next = checkin.setComedown(next, next.comedown ?? null, at, now);
  }
  if (next !== c) saveCheckin(next);
}

// A dot or chip tap: fn(checkin, now) returns the changed check-in.
function changeCheckin(fn, el) {
  if (!checkinState) return;
  commitCheckinForm();
  saveCheckin(fn(currentCheckin(), new Date()));
  const same = ['action', 'feeling', 'value', 'id'].filter((k) => el.dataset[k] != null)
    .map((k) => `[data-${k}="${CSS.escape(el.dataset[k])}"]`).join('');
  showCheckinSheet({ focus: same });
}

// ---------- diet editor (like contexts) ----------

let dietRows = null; // [{ id|null, emoji, name }]

function readDietRows() {
  const form = overlay.querySelector('form.diet-sheet');
  if (!form || !dietRows) return;
  form.querySelectorAll('.ctx-row').forEach((row, i) => {
    dietRows[i] = { ...dietRows[i], emoji: row.querySelector('[name="emoji"]').value.trim(), name: row.querySelector('[name="name"]').value.trim() };
  });
}

// Back to the check-in sheet it was opened from, at the diet chips.
function backToCheckin() {
  if (!checkinState) return;
  showCheckinSheet()?.querySelector('.ck-edit-diet')?.scrollIntoView({ block: 'center' });
}

function showDietSheet() {
  const body = sheet.open(checkinViews.dietSheet(dietRows), () => { dietRows = null; }, backToCheckin);
  body.querySelector('form').addEventListener('submit', (event) => {
    event.preventDefault();
    saveDiet();
  });
  return body;
}

function saveDiet() {
  readDietRows();
  const before = dietOptions();
  let list = dietRows.filter((d) => d.id).map(({ id, emoji, name }) => ({
    id, emoji: emoji || '🍽️', name: name || before.find((d) => d.id === id)?.name || id,
  }));
  for (const d of dietRows.filter((r) => !r.id && r.name)) list = addContext(list, { emoji: d.emoji || '🍽️', name: d.name });
  if (!saveSettings({ dietOptions: list })) return;
  dietRows = null;
  sheet.close();
  render();
  toast('Diet list saved');
}

// ---------- strengths editor (like diet) ----------

let strengthRows = null; // [{ id|null, name, hidden? }]
let strengthsBack = null; // reopens the win or bank sheet it came from

function readStrengthRows() {
  const form = overlay.querySelector('form.strengths-sheet');
  if (!form || !strengthRows) return;
  form.querySelectorAll('.ctx-row').forEach((row, i) => {
    strengthRows[i] = { ...strengthRows[i], name: row.querySelector('[name="name"]').value.trim() };
  });
}

function showStrengthsSheet() {
  const body = sheet.open(strengthViews.strengthsSheet(strengthRows), () => { strengthRows = null; }, strengthsBack);
  body.querySelector('form').addEventListener('submit', (event) => {
    event.preventDefault();
    saveStrengths();
  });
  return body;
}

function saveStrengths() {
  readStrengthRows();
  const before = strengthOptions();
  let list = strengthRows.filter((r) => r.id).map(({ id, name, hidden }) => ({
    id, name: name || before.find((s) => s.id === id)?.name || id, ...(hidden ? { hidden: true } : {}),
  }));
  for (const r of strengthRows.filter((x) => !x.id && x.name)) {
    list = strengthsLib.addStrength(list, r.name);
    if (r.hidden) list = strengthsLib.setHidden(list, list.at(-1).id, true);
  }
  if (!saveSettings({ strengths: list })) return;
  strengthRows = null;
  sheet.close();
  toast('Strengths saved');
}

// ---------- contexts editor ----------

let contextRows = null; // [{ id|null, emoji, name }]

function readContextRows() {
  const form = overlay.querySelector('form.contexts-sheet');
  if (!form || !contextRows) return;
  form.querySelectorAll('.ctx-row').forEach((row, i) => {
    contextRows[i] = { ...contextRows[i], emoji: row.querySelector('[name="emoji"]').value.trim(), name: row.querySelector('[name="name"]').value.trim() };
  });
}

function showContextsSheet() {
  const body = sheet.open(taskViews.contextsSheet(contextRows), () => { contextRows = null; });
  body.querySelector('form').addEventListener('submit', (event) => {
    event.preventDefault();
    saveContexts();
  });
  return body;
}

function saveContexts() {
  readContextRows();
  // Existing contexts keep their ids, and their old name if it was blanked
  // (removing is only by ✕); new rows get an id from their name, blank ones are skipped.
  const before = contextList(settings());
  let list = contextRows.filter((c) => c.id).map(({ id, emoji, name }) => ({
    id, emoji: emoji || '🏷️', name: name || before.find((c) => c.id === id)?.name || id,
  }));
  for (const c of contextRows.filter((r) => !r.id && r.name)) list = addContext(list, { emoji: c.emoji || '🏷️', name: c.name });
  if (!saveSettings({ contexts: list })) return;
  if (state.tasksContext && !list.some((c) => c.id === state.tasksContext)) state.tasksContext = null;
  if (state.searchFilters.context && !list.some((c) => c.id === state.searchFilters.context)) state.searchFilters = { ...state.searchFilters, context: null };
  contextRows = null;
  sheet.close();
  render();
  toast('Contexts saved');
}

const actions = {
  nav(el) {
    const want = el.dataset.view;
    state.view = want === 'lists' ? state.listsView : want === 'more' ? state.moreView : want;
    if (['inbox', 'tasks', 'ideas'].includes(state.view)) state.listsView = state.view;
    if (['inspire', 'music'].includes(state.view)) state.moreView = state.view;
    if (state.view === 'me') { state.meDays = meLib.ME_DAYS; }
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
    saveSettings({ musicFolder: folder }, { keep: true });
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
  'compose-open'(el) {
    if (held) { held = false; return; } // the long press already started a recording
    markHoldHintSeen();
    if (el.dataset.kind === 'mood') { openNewMood(); return; }
    openComposer(el.dataset.kind ?? null);
  },
  'compose-kind'(el) {
    readComposer();
    if (el.dataset.kind === 'mood') {
      const notes = compose?.text.trim() ?? '';
      dropComposeMedia(); compose = null; sheet.close();
      rememberKind('mood');
      openNewMood(null, null, { notes });
      return;
    }
    compose.kind = el.dataset.kind;
    if (compose.media && !composeViews.mediaFits(compose.kind, compose.media.mediaType)) dropComposeMedia();
    showComposer({ focus: true });
  },
  'compose-tool'(el) {
    if (el.dataset.tool === 'link') {
      readComposer();
      compose.url ??= '';
      showComposer();
      overlay.querySelector('form.compose input[name="url"]')?.focus();
      return;
    }
    attachToCompose(el.dataset.tool);
  },
  'compose-unlink'() { readComposer(); compose.url = null; showComposer(); },
  async 'compose-paste'() {
    readComposer();
    const text = await navigator.clipboard.readText().catch(() => '');
    const url = model.normalizeUrl(text.trim());
    if (!url) { toast('No web address to paste'); return; }
    compose.url = url;
    showComposer();
  },
  'compose-unattach'() { readComposer(); dropComposeMedia(); showComposer(); },
  'compose-when'(el) { readComposer(); compose.timeframe = el.dataset.timeframe; showComposer(); },
  'compose-save'() { saveComposer(); },
  async 'entry-photo-add'() {
    const winForm = overlay.querySelector('form.win-sheet');
    const bankForm = overlay.querySelector('form.bank-sheet');
    if (!winForm && !bankForm) return;
    // Keep what is typed before the picker takes over.
    const winDraft = winForm ? winFromForm() : null;
    const bankRead = bankForm ? bankFromForm() : null;
    const result = await capture.capturePhoto(); // straight from the tap, so the picker may open
    if (!result) return;
    const id = winDraft?.id ?? bankRead?.next.id;
    let media;
    try {
      media = await storeCaptureFiles({ ...result, mediaType: 'photo' }, `${id}-${Date.now().toString(36)}`);
    } catch {
      toast(STORAGE_FULL);
      return;
    }
    setEntryMedia(winDraft, bankRead, media);
  },
  'entry-photo-remove'() {
    const winForm = overlay.querySelector('form.win-sheet');
    const bankForm = overlay.querySelector('form.bank-sheet');
    setEntryMedia(winForm ? winFromForm() : null, bankForm ? bankFromForm() : null, null);
  },
  'today-more'() { state.todayAll = !state.todayAll; render(); },
  'me-filter'(el) {
    state.meFilter = el.dataset.filter || 'all';
    state.meDays = meLib.ME_DAYS;
    if (state.view !== 'me') { state.view = 'me'; window.scrollTo(0, 0); }
    render();
  },
  'me-filters'() { state.meFiltersOpen = !state.meFiltersOpen; render(); },
  'me-earlier'() { state.meDays += meLib.ME_DAYS; render(); },
  close() { sheet.close(); },
  'search-open'() {
    if (state.view !== 'search') state.searchFrom = state.view;
    state.view = 'search';
    state.searchFocus = true;
    window.scrollTo(0, 0);
    render();
  },
  'search-close'() { closeSearch(); },
  'search-kind'(el) { state.searchFilters = { ...state.searchFilters, kind: el.dataset.kind || null }; render(); },
  'search-context'(el) { state.searchFilters = { ...state.searchFilters, context: el.dataset.context || null }; render(); },
  'search-more'() { state.searchMore = !state.searchMore; render(); },
  'search-quadrant'(el) { setSearchFilter('quadrant', el.dataset.quadrant); },
  'search-timeframe'(el) { setSearchFilter('timeframe', el.dataset.timeframe); },
  'search-waiting'() { setSearchFilter('waiting', true); },
  'search-project'(el) { setSearchFilter('projectId', el.dataset.id); },
  'search-clear'() { state.searchFilters = {}; render(); },
  'search-pick'(el) {
    const item = store.get(el.dataset.id);
    if (checkin.isEntry(item)) openEntry(item.id);
    else if (bank.isBank(item)) openBank(item.id);
    else if (stop.isSetback(item)) openSetback(item.id);
    else if (menu.isWin(item)) openWin(item.id);
    else if (stop.isSystem(item)) openSystem(item.id);
    else if (item?.kind === 'idea') openIdeaSheet(item.id);
    else if (item?.kind === 'project') openProject(item.id);
    else if (item?.kind === 'inspiration') openPage(item.id);
    else if (item?.kind === 'task') {
      // A done task has no sheet: show where it lives instead.
      if (item.state === 'open') openTaskSheet(item.id);
      else if (item.projectId && store.get(item.projectId)) openProject(item.projectId);
      else if (ideaIsLive(store.get(item.sourceIdeaId))) openIdeaSheet(item.sourceIdeaId);
      else toast('That task is done');
    }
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
    save(ideas.binPage(page, new Date()));
    sheet.close();
    toast('Page deleted');
  },
  'image-view'(el, event) {
    event.preventDefault();
    viewImage(el.dataset.id, el);
  },
  async 'drawing-edit'(el, event) {
    event.preventDefault();
    // From the idea sheet, the sheet comes back once the editor closes.
    const from = ideaSheetState?.id === el.dataset.id ? ideaSheetState : null;
    if (from) commitIdeaForm();
    await editDrawing(el.dataset.id);
    if (from && ideaSheetState === from) openIdeaSheet(from.id, from.back);
  },
  'task-done'(el, event) {
    const item = store.get(el.dataset.id);
    if (!item) return;
    burst(event.clientX, event.clientY);
    saveTask(tasks.completeTask(item, new Date()), item);
    if ('close' in el.dataset) sheet.close();
    releaseWaiters();
    doneToast(item);
  },
  'task-open'(el) {
    const page = el.closest('.project-page');
    openTaskSheet(el.dataset.id, page ? () => openProject(page.dataset.id) : null);
  },
  'project-open'(el) { openProject(el.dataset.id); },
  'project-new'() { openProjectSheet(null); },
  'project-edit'(el) { openProjectSheet(store.get(el.dataset.id)); },
  'project-done-toggle'() { if (projectPageState) { projectPageState.doneOpen = !projectPageState.doneOpen; refreshProjectPage(); } },
  'project-add-task'(el) { openProjectTask(el.dataset.id); },
  'project-sheet-cancel'() { sheet.close(); },
  'ptask-when'(el) {
    if (!projectTaskDraft) return;
    readProjectTaskForm();
    projectTaskDraft.timeframe = el.dataset.timeframe;
    showProjectTask();
  },
  'tasks-context'(el) { state.tasksContext = el.dataset.context || null; render(); },
  'tasks-mode'(el) { state.tasksMode = el.dataset.mode; render(); },
  'idea-open'(el) {
    const page = el.closest('.project-page');
    openIdeaSheet(el.dataset.id, page ? () => openProject(page.dataset.id) : null);
  },
  'ideas-show'(el) { state.ideasShow = el.dataset.show; render(); },
  'ideas-context'(el) { state.ideasContext = el.dataset.context || null; render(); },
  'idea-ctx'(el) {
    const id = el.dataset.id;
    changeIdea((idea, now) => {
      const list = idea.contexts ?? [];
      return ideas.editIdea(idea, { contexts: list.includes(id) ? list.filter((c) => c !== id) : [...list, id] }, now);
    });
  },
  'idea-grid'(el) {
    const q = el.dataset.quadrant;
    changeIdea((idea, now) => placeOnGrid(idea, quadrantOf(idea) === q ? null : q, now));
  },
  'idea-projects'() { if (!ideaSheetState) return; commitIdeaForm(); ideaSheetState.showProjects = !ideaSheetState.showProjects; showIdeaSheet(); },
  'idea-project'(el) {
    if (ideaSheetState) ideaSheetState.showProjects = false;
    changeIdea((idea, now) => ideas.editIdea(idea, { projectId: idea.projectId === el.dataset.id ? null : el.dataset.id }, now));
  },
  'idea-wait'() {
    const idea = ideaSheetState && store.get(ideaSheetState.id);
    if (!idea) return;
    if (idea.waitingOn) { changeIdea((i, now) => stopWaiting(i, now)); return; }
    // eslint-disable-next-line no-alert
    const answer = window.prompt('Waiting on what?', '')?.trim();
    if (answer) changeIdea((i, now) => waitOnExternal(i, answer, now));
  },
  'idea-wait-pick'() { if (!ideaSheetState) return; commitIdeaForm(); ideaSheetState.waitPick = !ideaSheetState.waitPick; showIdeaSheet(); },
  'idea-wait-task'(el) {
    if (ideaSheetState) ideaSheetState.waitPick = false;
    changeIdea((idea, now) => {
      try {
        return waitOnItem(idea, el.dataset.id, items(), now);
      } catch (error) {
        toast(WAIT_PROBLEM[error.message] ?? 'Could not set that wait.');
        return null;
      }
    });
  },
  // Toggles; tapping again (or ✓ Done in the sheet later) undoes it.
  'idea-done'() {
    let marked = null;
    changeIdea((idea, now) => {
      if (idea.status !== 'kept') return null;
      marked = !ideas.isDoneIdea(idea);
      return marked ? ideas.markIdeaDone(idea, now) : ideas.markIdeaNotDone(idea, now);
    });
    if (marked !== null) toast(marked ? 'Idea done. Tap ✓ Done again to undo.' : 'Idea back in play');
    if (marked) releaseWaiters();
  },
  'idea-task'() {
    if (!ideaSheetState) return;
    commitIdeaForm();
    const { id, back } = ideaSheetState;
    ideaSheetState = null;
    startIdeaTask(id, back);
  },
  'idea-bin'() {
    commitIdeaForm();
    const idea = ideaSheetState && store.get(ideaSheetState.id);
    // eslint-disable-next-line no-alert
    if (!ideaIsLive(idea) || !window.confirm(`Bin "${views.ideaText(idea, store.extracted(idea.id)) || 'this idea'}"?`)) return;
    save(ideas.binIdea(idea, new Date()));
    ideaSheetState = null;
    sheet.close();
    toast('Binned');
  },
  'idea-close'() { commitIdeaForm(); ideaSheetState = null; sheet.close(); },
  'grid-move'(el) {
    const item = store.get(el.dataset.id);
    if (!item) return;
    gridMoving = item.id;
    sheet.open(taskViews.gridPicker(item), () => { gridMoving = null; });
  },
  'grid-pick'(el) {
    const id = gridMoving;
    sheet.close();
    gridMoving = null;
    if (id) placeFromGrid(id, el.dataset.quadrant || null);
  },
  'sheet-when'(el) { changeTask((task, now) => tasks.setTimeframe(task, el.dataset.timeframe, now)); },
  'sheet-lowday'() { changeTask((task, now) => tasks.editTask(task, { lowDay: !task.lowDay }, now)); },
  'sheet-urgent'() { changeTask((task, now) => tasks.setUrgent(task, !task.urgent, now)); },
  'sheet-grid'(el) {
    const q = el.dataset.quadrant;
    changeTask((task, now) => placeOnGrid(task, task.important != null && quadrantOf(task) === q ? null : q, now));
  },
  'sheet-ctx'(el) {
    const id = el.dataset.id;
    changeTask((task, now) => {
      const list = task.contexts ?? [];
      return tasks.editTask(task, { contexts: list.includes(id) ? list.filter((c) => c !== id) : [...list, id] }, now);
    });
  },
  'sheet-projects'() { if (!taskSheetState) return; commitTaskForm(); taskSheetState.showProjects = !taskSheetState.showProjects; showTaskSheet(); },
  'sheet-project'(el) {
    if (taskSheetState) taskSheetState.showProjects = false;
    changeTask((task, now) => tasks.editTask(task, { projectId: task.projectId === el.dataset.id ? null : el.dataset.id }, now));
  },
  'sheet-wait'() {
    const task = taskSheetState && store.get(taskSheetState.id);
    if (!task) return;
    if (task.waitingOn) { changeTask((t, now) => stopWaiting(t, now)); return; }
    // eslint-disable-next-line no-alert
    const answer = window.prompt('Waiting on what?', '')?.trim();
    if (answer) changeTask((t, now) => waitOnExternal(t, answer, now));
  },
  'sheet-wait-pick'() { if (!taskSheetState) return; commitTaskForm(); taskSheetState.waitPick = !taskSheetState.waitPick; showTaskSheet(); },
  'sheet-wait-task'(el) {
    if (taskSheetState) taskSheetState.waitPick = false;
    changeTask((task, now) => {
      try {
        return waitOnItem(task, el.dataset.id, items(), now);
      } catch (error) {
        toast(WAIT_PROBLEM[error.message] ?? 'Could not set that wait.');
        return null;
      }
    });
  },
  'sheet-done'(el, event) {
    commitTaskForm();
    const task = taskSheetState && store.get(taskSheetState.id);
    if (!task) return;
    burst(event.clientX, event.clientY);
    saveTask(tasks.completeTask(task, new Date()), task);
    taskSheetState = null;
    sheet.close();
    releaseWaiters();
  },
  'sheet-drop'() {
    commitTaskForm();
    const task = taskSheetState && store.get(taskSheetState.id);
    // eslint-disable-next-line no-alert
    if (!task || !window.confirm(`Drop "${task.text || 'this task'}"?`)) return;
    saveTask(tasks.dropTask(task, new Date()), task);
    taskSheetState = null;
    sheet.close();
    toast('Dropped');
    releaseWaiters();
  },
  'sheet-close'() { commitTaskForm(); taskSheetState = null; sheet.close(); },
  'wins-day'(el) {
    const now = new Date();
    const todayKey = checkin.dayKey(now);
    const next = checkin.shiftDay(winsDay(now), Number(el.dataset.step));
    state.winsDay = next >= todayKey ? null : next;
    render();
  },
  'win-open'(el) {
    const item = store.get(el.dataset.id);
    if (item?.kind === 'idea') openIdeaSheet(item.id);
    else if (item?.kind === 'task' && item.state === 'done') openDoneTask(item.id);
    else if (item?.kind === 'task' && item.state === 'open') openTaskSheet(item.id);
  },
  'task-reopen'(el) {
    const task = store.get(el.dataset.id);
    if (task?.kind !== 'task' || task.state !== 'done') return;
    saveTask(tasks.reopenTask(task, new Date()), task);
    sheet.close();
    toast('Back on your list');
  },
  'bank-open'(el) {
    const { day } = el.dataset;
    openNewBank(day ?? null, day && el.closest('.bank-day') ? () => openBankDay(day) : null);
  },
  'bank-edit'(el) {
    const entry = store.get(el.dataset.id);
    if (bank.isBank(entry)) openBank(entry.id, el.closest('.bank-day') ? () => openBankDay(entry.day) : null);
  },
  'bank-day'() { openBankDay(bank.bankDay(new Date())); },
  'bank-reread'(el) { openReread(el); },
  'menu-open'() { openMenu(); },
  'atlas-open'() { openAtlas(); },
  'atlas-close'() { state.view = atlasFrom === 'atlas' ? 'me' : atlasFrom; window.scrollTo(0, 0); render(); },
  'atlas-window'(el) { state.atlasWindow = el.dataset.window === 'lately' ? 'lately' : 'all'; render(); },
  'atlas-strength'(el) { openEvidence(el.dataset.id); },
  'atlas-win'(el) {
    const strength = el.closest('.atlas-evidence')?.dataset.strength;
    openWin(el.dataset.id, strength ? () => openEvidence(strength) : null);
  },
  'atlas-bank'(el) {
    const strength = el.closest('.atlas-evidence')?.dataset.strength;
    openBank(el.dataset.id, strength ? () => openEvidence(strength) : null);
  },
  'menu-close'() { state.view = menuFrom === 'menu' ? 'me' : menuFrom; window.scrollTo(0, 0); render(); },
  'win-add'() { openNewWin(menu.newWin({}, new Date())); },
  'menu-win-open'(el) {
    const page = el.closest('.project-page');
    openWin(el.dataset.id, page ? () => openProject(page.dataset.id) : null);
  },
  'win-promote'(el) {
    const source = store.get(el.dataset.id);
    if (!source) return;
    const existing = menu.winFrom(items(), el.dataset.kind, source.id);
    // From a project page, closing the win goes back to that project.
    const back = el.closest('.project-page') ? () => openProject(source.id) : null;
    if (existing) openWin(existing.id, back);
    else openNewWin(menu.promoteDraft(source, new Date()), back);
  },
  'win-save'() {
    const next = winFromForm();
    if (!next) return;
    if (menu.isWin(next) || winState.saved) save(next);
    winState = null;
    sheet.close();
    render();
  },
  'win-bin'() {
    const w = winState && store.get(winState.draft.id);
    if (!menu.isWin(w) || !window.confirm('Take this off your Winning Menu?')) return;
    save(menu.binWin(w, new Date()));
    winState = null;
    sheet.close();
    render();
  },
  'win-start'() {
    const body = sheet.open(menuViews.startSheet());
    body.querySelector('form').addEventListener('submit', (event) => event.preventDefault());
  },
  'win-start-save'() {
    const now = new Date();
    for (const input of overlay.querySelectorAll('form.win-start input[name="start"]')) {
      if (input.value.trim()) save(menu.newWin({ text: input.value }, now));
    }
    sheet.close();
    render();
  },
  'win-read'(el) {
    const project = store.get(el.dataset.id);
    if (project?.kind !== 'project') return;
    const all = items();
    sheet.open(menuViews.readWinsSheet({ project, wins: menu.projectWins(all, project.id), biggest: menu.menuSections(all, new Date()).biggest }), null, () => openProject(project.id));
  },
  'stop-open'(el) { openStop(el.dataset.task ?? null); },
  'stop-next'() { stopStep(1); },
  'stop-skip'() { stopStep(1); },
  'stop-back'() { stopStep(-1); },
  'stop-obstacle'(el) {
    readStopForm();
    const list = stopState.draft.obstacles;
    const { id } = el.dataset;
    stopState.draft = stop.editSetback(stopState.draft, { obstacles: list.includes(id) ? list.filter((o) => o !== id) : [...list, id] }, new Date());
    showStop();
  },
  'stop-choice'(el) {
    readStopForm();
    if (el.dataset.choice === 'adjust') {
      const sys = store.get(el.dataset.id);
      if (stop.isSystem(sys)) stopState.choice = { kind: 'adjust', systemId: sys.id, text: stop.currentVersion(sys).text, learned: '' };
    } else stopState.choice = { kind: 'new', text: '' };
    showStop();
  },
  'stop-more-systems'() { readStopForm(); stopState.allMatches = true; showStop(); },
  'stop-example'(el) {
    readStopForm();
    stopState.choice = { kind: 'new', text: el.textContent.trim() };
    showStop();
  },
  'stop-save'() { saveStop(); },
  'system-open'(el) { openSystem(el.dataset.id); },
  'system-adjust'(el) { openSystem(el.dataset.id, { adjusting: true }); },
  'system-adjust-save'(el) {
    const sys = store.get(el.dataset.id);
    const form = overlay.querySelector('form.system-adjust');
    if (!stop.isSystem(sys) || !form) return;
    const now = new Date();
    if (!form.systemText.value.trim()) return;
    let next = stop.adjustSystem(sys, form.systemText.value, form.learned.value, now);
    const checkId = systemState?.checkTaskId;
    const check = checkId && store.get(checkId);
    if (check?.kind === 'task' && check.state === 'open') {
      next = { ...next, checkTaskId: null };
      save(tasks.completeTask(check, now));
    }
    const stillOpen = stop.openCheckTasks(items(), next.id).filter((t) => t.id !== check?.id);
    if (form.checkBack.checked && !stillOpen.length) {
      const task = stop.newCheckTask(next, now, crypto.randomUUID());
      next = { ...next, checkTaskId: task.id };
      saveTask(task, null);
    }
    save(next);
    systemState = null;
    sheet.close();
    render();
  },
  'system-working'(el) {
    const sys = store.get(el.dataset.id);
    if (stop.isSystem(sys)) systemWorking(sys, new Date());
  },
  'system-rest'(el) {
    const sys = store.get(el.dataset.id);
    if (!stop.isSystem(sys)) return;
    for (const item of stop.systemChange(sys, 'rest', items(), new Date())) save(item);
    sheet.close();
    render();
  },
  'system-wake'(el) {
    const sys = store.get(el.dataset.id);
    if (!stop.isSystem(sys)) return;
    save(stop.wakeSystem(sys, new Date()));
    sheet.close();
    render();
  },
  'system-bin'(el) {
    const sys = store.get(el.dataset.id);
    if (!stop.isSystem(sys) || !window.confirm('Delete this system and its history?')) return;
    for (const item of stop.systemChange(sys, 'bin', items(), new Date())) save(item);
    sheet.close();
    render();
  },
  'setback-open'(el) { openSetback(el.dataset.id); },
  'setback-edit'(el) { openSetback(el.dataset.id, { editing: true }); },
  'setback-obstacle'(el) {
    const on = el.getAttribute('aria-pressed') !== 'true';
    el.setAttribute('aria-pressed', String(on));
    el.classList.toggle('on', on);
  },
  'setback-edit-save'(el) {
    const s = store.get(el.dataset.id);
    const form = overlay.querySelector('form.setback-edit');
    if (!stop.isSetback(s) || !form) return;
    const obstacles = [...form.querySelectorAll('[data-action="setback-obstacle"][aria-pressed="true"]')].map((b) => b.dataset.id);
    save(stop.editSetback(s, {
      facts: form.facts.value, obstacleNote: form.obstacleNote.value, friend: form.friend.value, story: form.story.value, obstacles,
    }, new Date()));
    render();
    openSetback(s.id);
  },
  'setback-bin'(el) {
    const s = store.get(el.dataset.id);
    if (!stop.isSetback(s) || !window.confirm('Delete this setback?')) return;
    save(stop.binSetback(s, new Date()));
    sheet.close();
    render();
  },
  check(el) {
    const task = store.get(el.dataset.id);
    const sys = task?.checkSystemId && store.get(task.checkSystemId);
    if (!task || !stop.isSystem(sys)) return;
    const now = new Date();
    const { choice } = el.dataset;
    if (choice === 'working') systemWorking({ ...sys, checkTaskId: task.id }, now);
    else if (choice === 'adjust') openSystem(sys.id, { adjusting: true, checkTaskId: task.id });
    else if (choice === 'rest') { for (const item of stop.systemChange({ ...sys, checkTaskId: task.id }, 'rest', items(), now)) save(item); render(); }
    else if (choice === 'week') { saveTask(tasks.answerStillWant(task, 'week', now), task); }
  },
  'bank-more'() { showReread(); },
  'bank-save'() { commitBankForm(); bankState = null; sheet.close(); render(); },
  'bank-bin'() {
    const entry = bankState && store.get(bankState.id);
    if (!bank.isBank(entry) || !window.confirm('Remove this entry from the bank?')) return;
    save(bank.binBank(entry, new Date()));
    bankState = null;
    sheet.close();
    render();
  },
  'checkin-open'() { openNewMood(); },
  'checkin-full'() {
    if (!checkinState) return;
    commitCheckinForm();
    checkinState.quick = false;
    sheet.close();
    showCheckinSheet({ top: true });
  },
  async 'ck-voice'() {
    if (!checkinState) return;
    commitCheckinForm();
    const kept = checkinState;
    let result = null;
    try {
      result = await capture.captureAudio(sheet);
    } catch (error) {
      toast(error?.code === 'denied' ? 'Microphone access is off. You can still type a note.' : 'This device cannot record here. You can still type a note.');
    }
    checkinState = kept;
    if (result?.blob) {
      try {
        const media = await storeCaptureFiles(result, `${kept.id}-${Date.now().toString(36)}`);
        saveCheckin(checkin.setVoice(currentCheckin(), media, new Date()));
      } catch {
        toast(STORAGE_FULL);
      }
    }
    sheet.close(); // the recording sheet, if the phone left it open
    checkinState = kept;
    showCheckinSheet();
  },
  'ck-voice-remove'(el) { changeCheckin((c, now) => checkin.setVoice(c, null, now), el); },
  'ck-overall'(el) {
    const v = Number(el.dataset.value);
    changeCheckin((c, now) => checkin.setOverall(c, c.overall === v ? null : v, now), el);
  },
  'ck-quick'(el) {
    const id = el.dataset.feeling;
    changeCheckin((c, now) => checkin.setMood(c, id, checkin.nextQuickLevel(checkin.levelOf(c.moods?.[id])), now), el);
  },
  'checkin-day'(el) { openMoodDay(el.dataset.day); },
  'mood-edit'(el) {
    const day = store.get(el.dataset.id)?.day;
    openEntry(el.dataset.id, day && !el.closest('.me-timeline') ? () => openMoodDay(day) : null);
  },
  'mood-add-day'(el) { const { day } = el.dataset; openNewMood(day, () => openMoodDay(day)); },
  'checkin-done'() { commitCheckinForm(); checkinState = null; sheet.close(); render(); },
  'checkin-patterns'() {
    if (checkinState) { commitCheckinForm(); checkinState = null; sheet.back = null; sheet.close(); }
    openPatterns();
  },
  'patterns-close'() { state.view = 'me'; window.scrollTo(0, 0); render(); },
  'patterns-weeks'(el) { state.patternWeeks = Number(el.dataset.weeks) || 8; state.patternsToEnd = true; render(); },
  'ck-mood'(el) {
    const v = Number(el.dataset.value);
    changeCheckin((c, now) => checkin.setMood(c, el.dataset.feeling, c.moods?.[el.dataset.feeling] === v ? null : v, now), el);
  },
  'ck-comedown'(el) {
    const v = Number(el.dataset.value);
    changeCheckin((c, now) => checkin.setComedown(c, c.comedown === v ? null : v, c.comedownAt ?? null, now), el);
  },
  'ck-diet'(el) { changeCheckin((c, now) => checkin.toggleDiet(c, el.dataset.id, now), el); },
  'diet-edit'() {
    commitCheckinForm();
    dietRows = dietOptions().map(({ id, emoji, name }) => ({ id, emoji, name }));
    showDietSheet();
  },
  'diet-add'() {
    readDietRows();
    dietRows.push({ id: null, emoji: '', name: '' });
    const body = showDietSheet();
    body.querySelectorAll('.ctx-row [name="emoji"]')[dietRows.length - 1]?.focus();
  },
  'diet-remove'(el) {
    readDietRows();
    const i = Number(el.dataset.index);
    const row = dietRows[i];
    // eslint-disable-next-line no-alert
    if (!row || !window.confirm(`Remove ${[row.emoji, row.name].filter(Boolean).join(' ') || 'this one'}? Past check-ins keep it.`)) return;
    dietRows.splice(i, 1);
    showDietSheet();
  },
  'strengths-edit'() {
    // Keep what was typed and ticked; the sheet comes back after the editor.
    if (overlay.querySelector('form.win-sheet')) {
      const next = winFromForm();
      if (!next) return;
      winState.draft = next;
      strengthsBack = () => showWin();
    } else {
      const read = bankFromForm();
      if (!read) return;
      // Kept aside, not saved: Close still leaves the store as it was.
      bankState = { ...bankState, draft: read.next, edited: true, unticked: read.unticked };
      strengthsBack = () => showBankSheet();
    }
    strengthRows = strengthOptions().map(({ id, name, hidden }) => ({ id, name, hidden: Boolean(hidden) }));
    showStrengthsSheet();
  },
  'strength-add'() {
    readStrengthRows();
    strengthRows.push({ id: null, name: '', hidden: false });
    const body = showStrengthsSheet();
    body.querySelectorAll('.ctx-row [name="name"]')[strengthRows.length - 1]?.focus();
  },
  'strength-hide'(el) {
    readStrengthRows();
    const row = strengthRows[Number(el.dataset.index)];
    if (!row) return;
    row.hidden = !row.hidden;
    showStrengthsSheet();
  },
  'contexts-edit'() {
    contextRows = contextList(settings()).map(({ id, emoji, name }) => ({ id, emoji, name }));
    showContextsSheet();
  },
  'ctx-add'() {
    readContextRows();
    contextRows.push({ id: null, emoji: '', name: '' });
    const body = showContextsSheet();
    body.querySelectorAll('.ctx-row [name="emoji"]')[contextRows.length - 1]?.focus();
  },
  'ctx-remove'(el) {
    readContextRows();
    const i = Number(el.dataset.index);
    const row = contextRows[i];
    // eslint-disable-next-line no-alert
    if (!row || !window.confirm(`Remove ${[row.emoji, row.name].filter(Boolean).join(' ') || 'this context'}? Tasks keep working without it.`)) return;
    contextRows.splice(i, 1);
    showContextsSheet();
  },
  'process-start'(el) { startProcessing(el.dataset.id); },
  'process-close'() { processing = null; sheet.close(); },
  'process-choice'(el) { decide(el.dataset.choice); },
  'process-back'() {
    if (!processing) return;
    if (processing.library) {
      const { queue, back } = processing;
      processing = null;
      openIdeaSheet(queue[0], back);
      return;
    }
    processing.step = 'idea'; processing.draft = null; processing.showProjects = false;
    showProcessing({ top: true });
  },
  'process-ctx'(el) {
    const toggle = (list) => (list.includes(el.dataset.id) ? list.filter((c) => c !== el.dataset.id) : [...list, el.dataset.id]);
    changeProcessing(
      (draft) => { draft.contexts = toggle(draft.contexts); },
      (idea, now) => ideas.editIdea(idea, { contexts: toggle(idea.contexts ?? []) }, now),
    );
  },
  'process-grid'(el) {
    const q = el.dataset.quadrant;
    changeProcessing(
      (draft) => {
        const square = QUADRANTS.find((x) => x.id === q);
        const same = draft.important === square.important && processViews.draftUrgent(draft) === square.urgent;
        Object.assign(draft, same
          ? { important: null, urgent: null, urgentByHand: false }
          : { important: square.important, urgent: square.urgent, urgentByHand: true });
      },
      (idea, now) => placeOnGrid(idea, quadrantOf(idea) === q ? null : q, now),
    );
  },
  'process-lowday'() { changeProcessing((draft) => { draft.lowDay = !draft.lowDay; }); },
  'process-urgent'() {
    changeProcessing((draft) => { draft.urgent = !processViews.draftUrgent(draft); draft.urgentByHand = true; });
  },
  'process-when'(el) { changeProcessing((draft) => { draft.timeframe = el.dataset.timeframe; }); },
  'process-projects'() { if (!processing) return; processing.showProjects = !processing.showProjects; showProcessing(); },
  'process-project'(el) {
    const pick = (current) => (current === el.dataset.id ? null : el.dataset.id);
    if (processing) processing.showProjects = false;
    changeProcessing(
      (draft) => { draft.projectId = pick(draft.projectId); },
      (idea, now) => ideas.editIdea(idea, { projectId: pick(idea.projectId) }, now),
    );
  },
  'process-wait'() {
    if (!processing || (processing.step !== 'task' && currentIdea()?.waitingOn?.type === 'item')) return;
    const what = processing.step === 'task' ? processing.draft.waitingWhat : currentIdea()?.waitingOn?.what;
    // eslint-disable-next-line no-alert
    const answer = what ? '' : window.prompt('Waiting on what?', '')?.trim();
    if (!what && !answer) return;
    changeProcessing(
      (draft) => { draft.waitingWhat = answer; },
      (idea, now) => (answer ? waitOnExternal(idea, answer, now) : stopWaiting(idea, now)),
    );
  },
  'task-save'() { saveTaskFromIdea(); },
  'still-want'(el, event) {
    const item = store.get(el.dataset.id);
    if (!item) return;
    if (el.dataset.choice === 'done') burst(event.clientX, event.clientY);
    saveTask(tasks.answerStillWant(item, el.dataset.choice, new Date()), item);
    if (el.closest('.sheet')) sheet.close();
    if (el.dataset.choice === 'done') { releaseWaiters(); doneToast(item); }
  },
  // "Later…" on a carried-over row: the full Still want this? choices, in a sheet.
  'carry-later'(el) {
    const task = store.get(el.dataset.id);
    if (task?.state !== 'open') return;
    const all = items();
    sheet.open(`<div class="sheet-body carry-sheet">${taskViews.stillWantCard(task, new Date(), { hasBank: bank.hasBank(all) || menu.hasBiggest(all), system: all.find((i) => i.id === task.checkSystemId) })}</div>`);
  },
  'follow-up'(el) {
    const item = store.get(el.dataset.id);
    if (!item?.waitingOn) return;
    const now = new Date();
    const { item: next, chase } = resolveFollowUp(item, el.dataset.choice, now);
    save(next);
    if (chase) {
      save(tasks.newTask({ ...chase }, now, crypto.randomUUID()));
      toast('Follow-up added to Today');
    }
  },
  'let-go'(el) {
    const item = store.get(el.dataset.id);
    if (!item) return;
    const next = answerLetGo(item, el.dataset.choice, new Date());
    if (next.kind === 'task') saveTask(next, item);
    else save(next);
    if (el.dataset.choice === 'drop') {
      toast('Let go');
      releaseWaiters();
    }
  },
  async 'ms-signin'() {
    if (!msAuth) return;
    await store.settled(); // every save is in the local cache before the page leaves
    await msAuth.signIn().catch(() => toast('Could not open the OneDrive sign-in. Please try again.'));
  },
  'google-connect'() { connectGoogle(); },
  'accounts-open'() { openAccounts(); },
  // Forgets the sign-in on this device only. The local cache and outbox stay,
  // so signing back in uploads anything still waiting.
  'ms-signout'() {
    if (!msAuth || !window.confirm('Sign out of OneDrive on this device? Your notes stay here, and changes not yet saved to OneDrive upload when you sign in again.')) return;
    msAuth.signOut();
    state.authProblem = false;
    openAccounts();
    render();
    toast('Signed out of OneDrive');
  },
  'google-signout'() {
    if (!reminders || !window.confirm('Sign out of Google Calendar on this device? Reminders already in your calendar stay there.')) return;
    reminders.signOut();
    state.googleNeeded = false;
    openAccounts();
    render();
    toast('Signed out of Google Calendar');
  },
};

// ---------- grid: placing and dragging ----------

let gridMoving = null;

// quadrantId null takes the item off the grid (the tray).
function placeFromGrid(id, quadrantId) {
  const item = store.get(id);
  if (!item) return;
  const next = placeOnGrid(item, quadrantId, new Date());
  if (next.kind === 'task') saveTask(next, item);
  else save(next);
}

// Pointer Events: mouse, touch and pen. Chips carry touch-action: none so the
// page does not scroll under a drag. A press that never moves is a plain tap.
let drag = null;
let swallowClick = false;

function dragRects() {
  const rects = {};
  app.querySelectorAll('.gsquare, .gtray').forEach((el) => { rects[el.dataset.quadrant] = el.getBoundingClientRect(); });
  return rects;
}

function endDrag() {
  drag?.ghost?.remove();
  app.querySelectorAll('.drop-over').forEach((el) => el.classList.remove('drop-over'));
  drag = null;
}

app.addEventListener('pointerdown', (event) => {
  const chip = event.target.closest('.gchip-main');
  if (!chip || drag || (event.pointerType === 'mouse' && event.button !== 0)) return;
  drag = { id: chip.dataset.chip, pointerId: event.pointerId, from: { x: event.clientX, y: event.clientY }, ghost: null, chip };
});

document.addEventListener('pointermove', (event) => {
  if (!drag || event.pointerId !== drag.pointerId) return;
  const point = { x: event.clientX, y: event.clientY };
  if (!drag.ghost) {
    if (!moved(drag.from, point)) return;
    drag.ghost = document.createElement('div');
    drag.ghost.className = 'gchip-ghost';
    drag.ghost.textContent = drag.chip.textContent;
    document.body.append(drag.ghost);
    drag.chip.closest('.gchip').classList.add('dragging');
  }
  event.preventDefault();
  drag.ghost.style.transform = `translate(${point.x}px, ${point.y}px) translate(-50%, -50%)`;
  const over = dropTarget(point, dragRects());
  app.querySelectorAll('.gsquare, .gtray').forEach((el) => el.classList.toggle('drop-over', el.dataset.quadrant === over));
});

document.addEventListener('pointerup', (event) => {
  if (!drag || event.pointerId !== drag.pointerId) return;
  const { id, ghost } = drag;
  const over = ghost ? dropTarget({ x: event.clientX, y: event.clientY }, dragRects()) : null;
  endDrag();
  if (!ghost) return;
  swallowClick = true;
  setTimeout(() => { swallowClick = false; }, 60);
  if (over) placeFromGrid(id, over === 'tray' ? null : over);
  else render();
});

document.addEventListener('pointercancel', (event) => {
  if (drag && event.pointerId === drag.pointerId) { endDrag(); render(); }
});

document.addEventListener('click', (event) => {
  if (!swallowClick) return;
  event.stopPropagation();
  event.preventDefault();
}, true);

document.addEventListener('click', (event) => {
  const el = event.target.closest('[data-action]');
  if (el) { actions[el.dataset.action]?.(el, event); return; }
  // A tap anywhere in a day's column on the Patterns grid opens that day (the day header is the button).
  const cell = event.target.closest('.pat td[data-cell-day]');
  if (cell) openMoodDay(cell.dataset.cellDay);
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

// The loading line shows only for a sync that takes a moment (quick background
// syncs every minute don't flicker it), and for at most 20 s per sync: nothing
// times a sync out, so a hung one must not keep the line or "Loading from
// OneDrive…" up for ever. Each running sync is known by its start time.
const syncStarts = new Set();
let syncLineTimer = null;

function signedInNow() {
  try { return Boolean(msAuth?.isSignedIn()); } catch { return false; }
}

function updateSyncLine() {
  clearTimeout(syncLineTimer);
  syncLineTimer = null;
  const { line, overdue, next } = model.syncDisplay(syncStarts, performance.now());
  let changed = false;
  if (overdue.length) {
    // Past the cap: stop counting it (if it ever finishes, syncEnded is a no-op).
    for (const start of overdue) syncStarts.delete(start);
    if (!state.firstSyncDone) { state.firstSyncDone = true; changed = true; }
  }
  const show = line && signedInNow();
  if (show !== state.syncing) { state.syncing = show; changed = true; }
  if (next !== null) syncLineTimer = setTimeout(updateSyncLine, next);
  if (changed) render();
}

function syncStarted() {
  let start = performance.now();
  while (syncStarts.has(start)) start += 0.001;
  syncStarts.add(start);
  updateSyncLine();
  return start;
}

function syncEnded(start) {
  syncStarts.delete(start);
  state.firstSyncDone = true;
  updateSyncLine();
}

// OneDrive turned the sign-in down (its refresh tokens last 24 hours). Try
// once, quietly, to renew it with a redirect that shows nothing; otherwise
// ask with "Sign in to OneDrive again". Never loops: msAuth allows one silent
// try per 10 minutes and none after one fails. Never while something is open
// or being typed, and only once every save is in the local cache (outbox too).
let lastInputAt = -Infinity;
for (const type of ['pointerdown', 'keydown']) {
  document.addEventListener(type, () => { lastInputAt = performance.now(); }, { capture: true, passive: true });
}

const quietNow = () => quietForSilent({
  sheetOpen: Boolean(overlay.firstChild),
  viewerOpen: Boolean(document.querySelector('.viewer')),
  typing: Boolean(document.activeElement?.matches?.('input, textarea, [contenteditable]')),
  hidden: document.visibilityState !== 'visible',
  playing: Boolean(player?.playing),
  lastInputAt,
  now: performance.now(),
});

// Covers the page while it leaves for Microsoft, so nothing typed in the
// last moment before the redirect can be lost.
function showRenewingCover() {
  const cover = document.createElement('div');
  cover.className = 'renewing';
  cover.setAttribute('role', 'alertdialog');
  cover.setAttribute('aria-modal', 'true');
  cover.setAttribute('aria-label', 'Renewing your OneDrive sign-in');
  cover.tabIndex = -1;
  cover.innerHTML = '<p>Renewing your OneDrive sign-in…</p>';
  const swallow = (event) => { event.preventDefault(); event.stopPropagation(); };
  document.addEventListener('keydown', swallow, true);
  document.body.append(cover);
  document.activeElement?.blur?.();
  cover.focus();
  return () => { document.removeEventListener('keydown', swallow, true); cover.remove(); };
}

let renewal = null; // { uncover, timer } while the page should be leaving for Microsoft

function endRenewal() {
  if (!renewal) return;
  clearTimeout(renewal.timer);
  renewal.uncover();
  renewal = null;
  state.authProblem = true;
  render();
}

window.addEventListener('pageshow', (event) => { if (event.persisted) endRenewal(); });

async function onAuthError() {
  if (!msAuth?.isSignedIn()) { state.authProblem = false; return; } // signed out: the status line offers sign-in
  if (quietNow() && msAuth.canTrySilent()) {
    await store.settled();
    // Checked again after the wait, and the cover goes up in the same step,
    // so no tap or typing can slip in before the page leaves.
    if (quietNow() && msAuth.canTrySilent()) {
      const uncover = showRenewingCover();
      if (await msAuth.signIn({ silent: true }).catch(() => false)) {
        // Leaving for Microsoft. If the page is still here after 10 s (the
        // redirect was blocked or stalled), or comes back from the back/forward
        // cache, take the cover down and ask in the usual way.
        renewal = { uncover, timer: setTimeout(endRenewal, 10_000) };
        return;
      }
      uncover();
    }
  }
  state.authProblem = true;
}

async function syncNow() {
  let started;
  try {
    started = syncStarted();
    await store.sync();
    state.syncedOnce = true;
    applyPendingSettings();
    state.authProblem = false;
    processReminders();
    moveLocalMedia().catch(() => {});
  } catch (error) {
    if (error?.code === 'auth') await onAuthError().catch(() => { state.authProblem = true; });
  } finally {
    try { syncEnded(started); } catch { /* the render below still runs */ }
  }
  // Housekeeping runs only after a sync attempt, so it never acts on a copy
  // that is about to be replaced by a newer one from another device.
  try { housekeeping(); } finally { render(); }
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
    // A silent renewal that came back needing the person: ask in the usual way.
    if ((await msAuth.handleRedirect())?.silentFailed) state.authProblem = true;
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
    setCalendarId: async (calendarId) => { saveSettings({ calendarId }, { keep: true }); },
  });
  reminders = {
    ...api,
    connect: () => auth.connect(),
    hasToken: () => auth.hasToken(),
    wasConnected: () => auth.wasConnected(),
    signOut: () => auth.signOut(),
  };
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
  store.onChange(scheduleIndex);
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
