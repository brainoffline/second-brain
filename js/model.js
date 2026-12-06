// Pure item logic. No I/O, no globals: every function takes `now`.

export function localDay(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function stamp(item, patch, now) {
  return { ...item, ...patch, updatedAt: now.toISOString() };
}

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

// ---------- links ----------
// Links are ideas with a `url` (old items of kind 'link' are migrated to them).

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

// The ids in `ids` that were not in `prevIds`. A first look (no prevIds) finds nothing new,
// so only rows that arrive after the screen is first drawn count as new.
export function newIds(prevIds, ids) {
  if (!prevIds) return new Set();
  const before = prevIds instanceof Set ? prevIds : new Set(prevIds);
  return new Set([...ids].filter((id) => !before.has(id)));
}

// What the loading line should do, given when each running sync started.
// The line shows for a sync that has run at least `delay` ms (so quick syncs
// don't flicker it) and less than `cap` ms (so a sync that hangs can't keep it,
// or "Loading from OneDrive…", up for ever). Returns { line, overdue, next }:
// overdue lists the starts past the cap; next is ms until the answer can
// change, or null.
export function syncDisplay(starts, now, { delay = 250, cap = 20_000 } = {}) {
  const list = [...starts];
  const ages = list.map((t) => now - t);
  const waits = ages.map((a) => (a < delay ? delay - a : a < cap ? cap - a : Infinity));
  const next = Math.min(Infinity, ...waits);
  return {
    line: ages.some((a) => a >= delay && a < cap),
    overdue: list.filter((_, i) => ages[i] >= cap),
    next: next === Infinity ? null : next,
  };
}
