// Pure item and task logic. No I/O, no globals: every function takes `now`.

export const NOW_LIMIT = 5;

const TASK_FIELDS = ['text', 'firstStep', 'tag', 'remindAt', 'markedNow', 'state', 'calendarEventId'];

export function localDay(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function startOfDay(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function stamp(item, patch, now) {
  return { ...item, ...patch, updatedAt: now.toISOString() };
}

const isOpenTask = (item) => item.kind === 'task' && item.state !== 'done';

export function newItem({ text = '', media = null, remindAt = null } = {}, now, id) {
  const iso = now.toISOString();
  return {
    id,
    kind: remindAt ? 'task' : 'inbox',
    createdAt: iso,
    updatedAt: iso,
    text,
    media,
    state: 'later',
    markedNow: false,
    firstStep: '',
    tag: '',
    remindAt,
    calendarEventId: null,
    missedOfferedOn: null,
  };
}

export function sortItem(item, choice, now) {
  if (choice === 'task') return stamp(item, { kind: 'task', state: 'later' }, now);
  if (choice === 'note') return stamp(item, { kind: 'note' }, now);
  if (choice === 'inspiration') return stamp(item, { kind: 'inspiration', body: item.body ?? '' }, now);
  if (choice === 'link') return stamp(item, { kind: 'link', url: normalizeUrl(item.text), text: '', note: '' }, now);
  if (choice === 'discard') return stamp(item, { kind: 'discarded' }, now);
  throw new Error(`Unknown sort choice: ${choice}`);
}

// ---------- inspiration pages ----------
// A page is an item of kind 'inspiration': `text` is its title, `body` its
// lightly formatted page. Captures sorted here keep their photo or drawing.

export function newPage({ title = '', body = '' }, now, id) {
  return { ...newItem({ text: title }, now, id), kind: 'inspiration', body };
}

export function updatePage(item, { title, body }, now) {
  return stamp(item, { text: title, body }, now);
}

// Oldest first, so the pages read like a book in the order they were added.
export function inspirationPages(items) {
  return items
    .filter((i) => i.kind === 'inspiration')
    .sort((a, b) => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : a.id.localeCompare(b.id)));
}

export function randomPage(items, rng = Math.random, notId = null) {
  const pages = inspirationPages(items);
  const choices = pages.length > 1 ? pages.filter((p) => p.id !== notId) : pages;
  return choices.length ? choices[Math.floor(rng() * choices.length)] : null;
}

// A drawing edited again: new title and new picture files.
export function updateDrawing(item, { text, media }, now) {
  return stamp(item, { text, media }, now);
}

export function updateTask(item, patch, now) {
  const allowed = {};
  for (const key of TASK_FIELDS) if (key in patch) allowed[key] = patch[key];
  return stamp(item, allowed, now);
}

function isDueToday(item, now) {
  return Boolean(item.remindAt) && localDay(new Date(item.remindAt)) === localDay(now);
}

function isMissed(item, now) {
  return isOpenTask(item) && Boolean(item.remindAt) && new Date(item.remindAt) < startOfDay(now);
}

export function nowList(items, now) {
  const open = items.filter((item) => isOpenTask(item) && !isMissed(item, now));
  const due = open
    .filter((item) => isDueToday(item, now))
    .sort((a, b) => new Date(a.remindAt) - new Date(b.remindAt));
  const marked = open
    .filter((item) => item.markedNow && !isDueToday(item, now))
    .sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
  const all = [...due, ...marked];
  return { shown: all.slice(0, NOW_LIMIT), more: Math.max(0, all.length - NOW_LIMIT) };
}

export function missedReminders(items, now) {
  const today = localDay(now);
  return items.filter(
    (item) => isMissed(item, now) && (item.missedOfferedOn === null || item.missedOfferedOn === today),
  );
}

// markOffered and autoPark are housekeeping each device derives for itself.
// They keep `updatedAt`, so a device holding a stale copy can never beat a
// real edit (such as "done") made elsewhere.
export function markOffered(item, now) {
  return { ...item, missedOfferedOn: localDay(now) };
}

const PARKED = { state: 'later', remindAt: null, missedOfferedOn: null, markedNow: false, calendarEventId: null };

function park(item, now) {
  return stamp(item, PARKED, now);
}

export function autoPark(items, now) {
  const today = localDay(now);
  return items
    .filter((item) => isOpenTask(item) && item.missedOfferedOn !== null && item.missedOfferedOn < today)
    .map((item) => ({ ...item, ...PARKED }));
}

export function resolveMissed(item, choice, now, newTime = null) {
  if (choice === 'newTime') {
    return stamp(item, { remindAt: newTime, missedOfferedOn: null, state: 'later' }, now);
  }
  if (choice === 'later') return park(item, now);
  if (choice === 'done') return stamp(item, { state: 'done', remindAt: null, missedOfferedOn: null }, now);
  throw new Error(`Unknown choice: ${choice}`);
}

export function laterList(items, now) {
  const shownIds = new Set(nowList(items, now).shown.map((item) => item.id));
  return items
    .filter((item) => isOpenTask(item) && !shownIds.has(item.id) && !isMissed(item, now))
    .sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
}

export function pickOne(items, now, rng = Math.random) {
  const { shown } = nowList(items, now);
  const candidates = shown.length ? shown : laterList(items, now);
  if (!candidates.length) return null;
  return candidates[Math.min(candidates.length - 1, Math.floor(rng() * candidates.length))];
}

// ---------- links ----------
// A link is an item of kind 'link': `url`, `text` (its title, optional) and
// `note` (why it's useful, optional).

// Accepts what people paste: "example.com/x", "https://…", text with a link
// in it. Returns a full http(s) address, or null.
export function normalizeUrl(input) {
  const raw = String(input ?? '').trim();
  if (!raw) return null;
  const found = raw.match(/https?:\/\/[^\s<>"']+/i)?.[0] ?? raw;
  const candidate = /^[a-z][a-z0-9+.-]*:/i.test(found) ? found : `https://${found}`;
  try {
    const url = new URL(candidate);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    const host = url.hostname;
    const named = /\.[a-z][a-z0-9-]*[a-z0-9]$/i.test(host); // ends in a real-looking domain
    const ip = /^\d{1,3}(\.\d{1,3}){3}$/.test(host);
    if (!named && !ip && host !== 'localhost') return null;
    if (/\s/.test(found)) return null;
    return url.href.replace(/[.,;:!?)\]]+$/, '');
  } catch {
    return null;
  }
}

// True when the whole text is just a web address (so Type can save it as a link).
export function isJustUrl(text) {
  const t = String(text ?? '').trim();
  return Boolean(t) && !/\s/.test(t) && normalizeUrl(t) !== null && /[./]/.test(t);
}

export function domainOf(url) {
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; }
}

export function newLink({ url, title = '', note = '' }, now, id) {
  return { ...newItem({ text: title.trim() }, now, id), kind: 'link', url, note: note.trim() };
}

export function updateLink(item, { url, title, note }, now) {
  return stamp(item, { url, text: title.trim(), note: note.trim() }, now);
}

// Newest first; the search matches title, address and note.
export function linkList(items, query = '') {
  const words = String(query).toLowerCase().split(/\s+/).filter(Boolean);
  return items
    .filter((i) => i.kind === 'link')
    .filter((i) => {
      const hay = `${i.text} ${i.url} ${i.note}`.toLowerCase();
      return words.every((w) => hay.includes(w));
    })
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
}
