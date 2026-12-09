// HTML builders. Pure: state in, markup out. Events are wired in main.js
// through data-action attributes.

import { localDay, inspirationPages } from './model.js';
import { inboxIdeas, ideaKindLabel } from './ideas.js';
import { renderPage, renderRoutine } from './page.js';
import { pageArt, artFor } from './page-art.js';

export const esc = (value) =>
  String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const icon = (paths) =>
  `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;

export const ICONS = {
  type: icon('<path d="M4 20h4L19 9l-4-4L4 16v4z"/><path d="M13.5 6.5l4 4"/>'),
  audio: icon('<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>'),
  photo: icon('<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>'),
  draw: icon('<path d="M3 21c3 0 5-1 5-4a2.5 2.5 0 0 0-5 0c0 2-1 3-1 4z" transform="translate(1 0)"/><path d="M9 15L20 4a2 2 0 0 1 2 2L11 17"/>'),
  dice: icon('<rect x="4" y="4" width="16" height="16" rx="4"/><circle cx="9" cy="9" r="1" fill="currentColor"/><circle cx="15" cy="15" r="1" fill="currentColor"/><circle cx="12" cy="12" r="1" fill="currentColor"/>'),
  bell: icon('<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4z"/><path d="M10 21h4"/>'),
  today: icon('<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/>'),
  tasks: icon('<path d="M4 6.5l1.5 1.5L8 5.5M4 12.5l1.5 1.5L8 11.5M4 18.5l1.5 1.5L8 17.5M11 7h9M11 13h9M11 19h9"/>'),
  ideas: icon('<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-3.5 10.9c.6.4 1 1.1 1 1.8V16h5v-.3c0-.7.4-1.4 1-1.8A6 6 0 0 0 12 3z"/>'),
  inbox: icon('<path d="M4 13l3-8h10l3 8v6H4z"/><path d="M4 13h5l1 2h4l1-2h5"/>'),
  check: icon('<path d="M5 12.5l4.5 4.5L19 7.5"/>'),
  inspire: icon('<circle cx="12" cy="12" r="4"/><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8"/>'),
  music: icon('<path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>'),
  folder: icon('<path d="M3 6.5A1.5 1.5 0 0 1 4.5 5H10l2 2h7.5A1.5 1.5 0 0 1 21 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5z"/>'),
  link: icon('<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>'),
  search: icon('<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>'),
  user: icon('<circle cx="12" cy="8.5" r="3.5"/><path d="M5 20a7 7 0 0 1 14 0"/>'),
  plus: icon('<path d="M12 5v14M5 12h14"/>'),
  star: icon('<path d="M12 4l2.5 5 5.5.8-4 3.9.9 5.5-4.9-2.6-4.9 2.6.9-5.5-4-3.9 5.5-.8z"/>'),
};

export function whenLabel(iso, now) {
  const date = new Date(iso);
  const time = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const day = localDay(date);
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  if (day === localDay(now)) return `today ${time}`;
  if (day === localDay(tomorrow)) return `tomorrow ${time}`;
  return `${date.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })} ${time}`;
}

export function mediaHtml(item) {
  if (!item.media) return '';
  const file = esc(item.media.file);
  if (item.media.type === 'audio') return `<audio class="media" controls preload="none" data-media="${file}"></audio>`;
  const id = esc(item.id);
  if (item.media.type === 'drawing') {
    return `<div class="media-wrap"><button type="button" class="media-edit" data-action="drawing-edit" data-id="${id}" aria-label="Edit drawing">
      <img class="media" alt="Drawing" data-media="${file}"><span class="media-edit-tag">Edit</span></button>${viewButton(id)}</div>`;
  }
  return `<button type="button" class="media-view" data-action="image-view" data-id="${id}" aria-label="View photo full screen">
    <img class="media" alt="Photo" data-media="${file}"></button>`;
}

// A win's or bank entry's photo, with Remove; or a button to add one.
// saved: the entry is in the store, so the photo can open full screen.
export function photoField(item, { saved = false } = {}) {
  const photo = item.media && item.media.type !== 'audio';
  if (!photo) return `<div class="field photo-field"><button type="button" class="btn photo-add" data-action="entry-photo-add">${ICONS.photo}<span>Add a photo</span></button></div>`;
  const img = saved ? mediaHtml(item) : `<img class="media" alt="Photo" data-media="${esc(item.media.file)}">`;
  return `<div class="field photo-field">${img}
    <button type="button" class="link photo-remove" data-action="entry-photo-remove">Remove photo</button></div>`;
}

// The ⤢ corner button that opens a drawing in the full-screen viewer.
export const viewButton = (id) =>
  `<button type="button" class="media-zoom" data-action="image-view" data-id="${id}" aria-label="View full screen" title="View full screen">⤢</button>`;

export const itemTitle = (item) =>
  esc(item.text) || `<span class="muted">${{ audio: 'Voice note', photo: 'Photo', drawing: 'Drawing' }[item.media?.type] ?? 'Untitled'}</span>`;

// Shown in place of an empty list while the first OneDrive sync since opening the app runs.
export const LOADING_NOTE = '<p class="empty loading-note">Loading from OneDrive…</p>';

// A thin line with a few twinkling sparkles along the header's bottom edge while a sync runs.
function syncLine() {
  const sparks = [1, 2, 3, 4].map((n) => `<span class="spark spark-${n}" aria-hidden="true">✦</span>`).join('');
  return `<div class="sync-line" role="status"><span class="sr-only">Syncing with OneDrive</span><i class="sync-bar" aria-hidden="true"></i>${sparks}</div>`;
}

// opts: { syncing } — true while a sync is running.
// signIn: OneDrive wants signing in; the person button carries a small dot.
export function header(theme, now, status, { syncing = false, signIn = false } = {}) {
  return `
  <header class="hero">
    <div class="hero-art">${theme.svg}</div>
    <div class="hero-text">
      <div class="hero-weekday">${esc(now.toLocaleDateString([], { weekday: 'long' }))}</div>
      <div class="hero-date">${esc(now.toLocaleDateString([], { day: 'numeric', month: 'long' }))}</div>
    </div>
    <button class="hero-accounts" data-action="accounts-open" aria-label="${signIn ? 'Accounts: sign in to OneDrive' : 'Accounts'}">${ICONS.user}${signIn ? '<span class="hero-dot" aria-hidden="true"></span>' : ''}</button>
    <button class="hero-search" data-action="search-open" aria-label="Search">${ICONS.search}</button>
    ${syncing ? syncLine() : ''}
  </header>
  ${status ? `<div class="status">${status}</div>` : ''}`;
}

// The Accounts sheet. Each service: { available, signedIn, problem, expired } — available is
// false when the app is not set up to use it, problem when OneDrive needs a fresh sign-in,
// expired when Google was connected but its token has run out.
export function accountsSheet({ ms = {}, google = {} }) {
  const row = (name, status, buttons) => `
    <li class="account-row">
      <span class="row-main"><span class="row-title">${name}</span><span class="row-sub">${status}</span></span>
      <span class="account-actions">${buttons}</span>
    </li>`;
  const btn = (action, label, strong = false) => `<button type="button" class="btn${strong ? ' btn-strong' : ''}" data-action="${action}">${label}</button>`;
  const rows = [];
  if (ms.available) {
    const status = !ms.signedIn ? 'Not signed in' : ms.problem ? 'Needs signing in again' : 'Signed in';
    rows.push(row('OneDrive', status, [
      !ms.signedIn || ms.problem ? btn('ms-signin', 'Sign in', true) : '',
      ms.signedIn ? btn('ms-signout', 'Sign out') : '',
    ].join('')));
  }
  if (google.available) {
    const status = !google.signedIn ? 'Not connected'
      : google.expired ? 'Expired — reconnects on your next calendar action' : 'Connected';
    rows.push(row('Google Calendar', status,
      google.signedIn ? btn('google-signout', 'Sign out') : btn('google-connect', 'Connect', true)));
  }
  return `
  <div class="sheet-body accounts">
    <h2>Accounts</h2>
    ${rows.length
      ? `<ul class="list">${rows.join('')}</ul>
    <p class="muted account-note">Signing out forgets the sign-in on this device only. Your notes stay on this device, and changes not yet saved to OneDrive upload when you sign in again.</p>`
      : '<p class="empty">Saved on this device only. No accounts are set up.</p>'}
    <div class="actions"><button type="button" class="btn btn-quiet" data-action="close">Close</button></div>
  </div>`;
}

export function captureBar() {
  const button = (kind, label) =>
    `<button class="cap cap-${kind}" data-action="capture" data-kind="${kind}">${ICONS[kind]}<span>${label}</span></button>`;
  return `<nav class="capture" aria-label="Capture">
    ${button('type', 'Type')}${button('audio', 'Speak')}${button('photo', 'Photo')}${button('draw', 'Draw')}${button('link', 'Link')}
  </nav>`;
}

// The words to show for an idea: its own text, else what the Mac job read from it.
export const ideaText = (idea, extracted) =>
  idea.text || extracted?.transcript || extracted?.linkTitle || extracted?.description || idea.url || '';

const KIND_EMOJI = { Link: '🔗', Photo: '📷', 'Voice note': '🎙️', Drawing: '🎨', Idea: '💡' };

// extracted: Map id -> extracted record (store.allExtracted()).
// opts: { loading } — true while the first sync runs, so an empty list says so.
export function inbox(items, extracted, { loading = false } = {}) {
  const list = inboxIdeas(items);
  if (!list.length) {
    if (loading) return `<section class="inbox-zero-note"><h2>Inbox</h2>${LOADING_NOTE}</section>`;
    return `<section class="inbox-zero-note"><h2>Inbox</h2><p class="empty"><b>Inbox zero 🎉</b> Nothing waiting. New captures land here.</p></section>`;
  }
  const n = list.length;
  return `<section class="inbox-head">
    <h2>Inbox</h2>
    <p class="inbox-count">${n} idea${n === 1 ? '' : 's'} to process</p>
    <button class="start" data-action="process-start">Start <span aria-hidden="true">→</span></button>
  </section>
  <ul class="list inbox-list">${list.map((idea) => {
    const kind = ideaKindLabel(idea);
    const words = ideaText(idea, extracted?.get(idea.id));
    return `
    <li><button class="row inbox-idea" data-action="process-start" data-id="${esc(idea.id)}">
      <span class="kind-badge" aria-hidden="true">${KIND_EMOJI[kind]}</span>
      <span class="row-main"><span class="row-title">${esc(words) || `<span class="muted">${kind}</span>`}</span>
      <span class="row-sub">${kind}</span></span>
    </button></li>`;
  }).join('')}</ul>`;
}

// Four tabs and the + in the middle. Each view belongs to one tab.
export const TABS = Object.freeze(['today', 'lists', 'me', 'more']);
const TAB_LABELS = { today: 'Today', lists: 'Lists', me: 'Me', more: 'Inspire' };
const TAB_ICON = { today: 'today', lists: 'tasks', me: 'user', more: 'inspire' };
export const TAB_OF = Object.freeze({
  today: 'today', inbox: 'lists', tasks: 'lists', ideas: 'lists',
  me: 'me', menu: 'me', atlas: 'me', patterns: 'me', inspire: 'more', music: 'more',
});
// Grid columns: Today, Lists, (+), Me, More.
const COLUMN = { today: 0, lists: 1, me: 3, more: 4 };
const SLIDE_MS = 1000; // longer than the pill's slide and the icon's bounce

const columnOf = (view) => COLUMN[TAB_OF[view]] ?? -1;

// Where the selected-tab pill is sliding: { from, to, at } — grid columns (-1: no tab,
// as on Search) and when the switch happened (ms). A re-render on the same tab gives
// back the same object, so the slide carries on instead of restarting.
export function navSlide(prev, view, nowMs) {
  const to = columnOf(view);
  if (prev && prev.to === to) return prev;
  if (!prev) return { from: to, to, at: -Infinity };
  return { from: prev.to === -1 ? to : prev.to, to, at: nowMs };
}

export const inboxCountOf = (items) => items.filter((i) => i.kind === 'inbox' || (i.kind === 'idea' && i.status === 'inbox')).length;

// opts: { slide, nowMs } — from navSlide; the pill starts `nowMs - slide.at` into its slide.
// holdHint: show the one-time "Tap to write · hold to record" bubble over +.
export function bottomNav(view, items, { slide = null, nowMs = 0, holdHint = false } = {}) {
  const inboxCount = inboxCountOf(items);
  const current = TAB_OF[view] ?? null;
  const index = columnOf(view);
  const s = slide && slide.to === index ? slide : { from: index, to: index, at: -Infinity };
  const elapsed = Math.round(Math.min(SLIDE_MS, Math.max(0, nowMs - s.at)));
  const pill = index === -1 ? '' : '<span class="tab-pill" aria-hidden="true"></span>';
  const tab = (id) => `
    <button class="tab${current === id ? ' active' : ''}" data-action="nav" data-view="${id}" ${current === id ? 'aria-current="page"' : ''}>
      ${ICONS[TAB_ICON[id]]}<span>${TAB_LABELS[id]}</span>${id === 'lists' && inboxCount ? `<b class="tab-badge" aria-hidden="true">${inboxCount > 99 ? '99+' : inboxCount}</b><span class="sr-only">, ${inboxCount} in Inbox</span>` : ''}
    </button>`;
  const plus = `<button class="tab-add" data-action="compose-open" aria-label="Add something (hold to record a voice note)">${ICONS.plus}</button>${holdHint ? '<span class="tab-hint" role="note">Tap to write · hold to record</span>' : ''}`;
  return `<nav class="tabs" aria-label="Sections" style="--from:${s.from};--to:${s.to};--nav-t:${elapsed}ms">${pill}${tab('today')}${tab('lists')}${plus}${tab('me')}${tab('more')}</nav>`;
}

// The switch at the top of Lists (Inbox, Tasks, Ideas) and More (Inspire, Music).
export function subNav(view, items) {
  const group = TAB_OF[view];
  const parts = group === 'lists' ? [['inbox', 'Inbox'], ['tasks', 'Tasks'], ['ideas', 'Ideas']]
    : group === 'more' ? [['inspire', 'Inspire'], ['music', 'Music']] : null;
  if (!parts) return '';
  const n = inboxCountOf(items);
  return `<div class="seg seg${parts.length} subnav" role="group" aria-label="${group === 'lists' ? 'Lists' : 'Inspire'}">${parts.map(([id, label]) => `<button type="button" class="seg-btn${view === id ? ' on' : ''}" data-action="nav" data-view="${id}" aria-pressed="${view === id}">${label}${id === 'inbox' && n ? ` <b class="seg-count">${n}</b>` : ''}</button>`).join('')}</div>`;
}

// ---------- link capture ----------

// The Link button's form: the address becomes a new idea in the Inbox.
export function linkSheet() {
  return `
  <form class="sheet-body" data-form="link" novalidate>
    <label class="field"><span class="field-label">${ICONS.link} Web address</span>
      <input name="url" type="url" inputmode="url" autocomplete="off" autocapitalize="off" spellcheck="false"
        placeholder="example.com/useful-page"></label>
    <p class="field-error" data-error hidden>That doesn't look like a web address.</p>
    <label class="field"><span class="field-label">Name (optional)</span>
      <input name="title" autocomplete="off" placeholder="What is it?"></label>
    <label class="field"><span class="field-label">Why it's useful (optional)</span>
      <input name="note" autocomplete="off"></label>
    <div class="actions">
      <button class="btn btn-strong" type="submit">Save</button>
      <button class="btn btn-quiet" type="button" data-action="close">Cancel</button>
    </div>
  </form>`;
}

// ---------- inspiration cards ----------

function artBlock(page) {
  const photo = page.media && page.media.type !== 'audio'
    ? `<img class="art art-photo-img" alt="" data-media="${esc(page.media.file)}">` : '';
  return pageArt(page, photo);
}

export function inspire(items) {
  const pages = inspirationPages(items);
  if (!pages.length) {
    return `<section><h2>Inspiration</h2><p class="empty">One-page things worth coming back to. Send a capture here from the Inbox with "Inspire".</p></section>`;
  }
  return `<section><h2>Inspiration</h2><div class="ins-grid">${pages.map((page) => {
    const art = artBlock(page);
    return `
    <button class="ins-card art-${art.kind}" data-action="page-open" data-id="${esc(page.id)}">
      <span class="art-box">${art.html}</span>
      <span class="ins-title">${esc(page.text) || 'Untitled page'}</span>
    </button>`;
  }).join('')}</div></section>`;
}

export function pageSheet(page, items) {
  const pages = inspirationPages(items);
  const at = pages.findIndex((p) => p.id === page.id);
  const prev = pages[at - 1];
  const next = pages[at + 1];
  return `
  <div class="sheet-body page-sheet">
    <article class="page">
      ${(() => {
        const art = artBlock(page);
        const title = esc(page.text) || 'Untitled page';
        const inner = `<div class="art-box">${art.html}<div class="ins-words${title.length > 18 ? ' long' : ''}">${title}</div></div>`;
        // A page's own photo opens full screen; the drawn art is decoration.
        if (art.kind === 'photo' && page.media) {
          return `<button type="button" class="ins-banner art-photo" data-action="image-view" data-id="${esc(page.id)}" aria-label="View photo full screen">
          <span aria-hidden="true">${inner}</span></button>`;
        }
        return `<div class="ins-banner art-${art.kind}" aria-hidden="true">
          ${inner}
        </div>`;
      })()}
      <h1 class="sr-only">${esc(page.text) || 'Untitled page'}</h1>
      ${artFor(page) === 'photo' ? '' : mediaHtml(page)}
      ${artFor(page) === 'routine' ? renderRoutine(page.body) : renderPage(page.body)}
    </article>
    <div class="page-nav">
      <button class="btn" data-action="page-open" data-id="${esc(prev?.id ?? '')}" ${prev ? '' : 'disabled'} aria-label="Previous page">‹</button>
      <span class="muted">${at + 1} of ${pages.length}</span>
      <button class="btn" data-action="page-open" data-id="${esc(next?.id ?? '')}" ${next ? '' : 'disabled'} aria-label="Next page">›</button>
    </div>
    <div class="actions">
      <button class="btn btn-strong" data-action="close">Close</button>
      <button class="btn" data-action="page-edit" data-id="${esc(page.id)}">Edit</button>
      ${pages.length > 1 ? `<button class="btn btn-quiet" data-action="page-random" data-not="${esc(page.id)}">Another one</button>` : ''}
    </div>
  </div>`;
}

export function pageEditSheet(page) {
  return `
  <form class="sheet-body" data-form="page" data-id="${esc(page?.id ?? '')}">
    <label class="field"><span class="field-label">Title</span>
      <input name="title" value="${esc(page?.text ?? '')}" autocomplete="off" placeholder="What is this page?"></label>
    ${page ? mediaHtml(page) : ''}
    <label class="field"><span class="field-label">Page</span>
      <textarea name="body" rows="14" placeholder="Write it in your own words.">${esc(page?.body ?? '')}</textarea></label>
    <details class="hint">
      <summary>Formatting</summary>
      <p><code># Heading</code> · <code>- bullet</code> · <code>1. numbered</code> · <code>**bold**</code> · <code>*italic*</code> · <code>&gt; quote</code> · <code>---</code> line. A blank line starts a new paragraph.</p>
    </details>
    <div class="actions">
      <button class="btn btn-strong" type="submit">Save</button>
      <button class="btn btn-quiet" type="button" data-action="close">Cancel</button>
      ${page ? `<button class="btn btn-quiet btn-danger" type="button" data-action="page-delete" data-id="${esc(page.id)}">Delete page</button>` : ''}
    </div>
  </form>`;
}

// ---------- music ----------

const mmss = (s) => (s ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : '');

function crumbs(path, action) {
  if (path.length < 2) return '';
  return `<nav class="crumbs" aria-label="Folder path">${path.map((f, i) => (i === path.length - 1
    ? `<span aria-current="location">${esc(f.name)}</span>`
    : `<button class="link" data-action="${action}" data-index="${i}">${esc(f.name)}</button><span class="muted">›</span>`)).join('')}</nav>`;
}

// m: { signedIn, folder, path, listing, loading, error, nowId, playing, shuffle, repeat, icons }
export function music(m) {
  const head = '<h2>Music</h2>';
  if (!m.signedIn) {
    return `<section>${head}<p class="empty">Sign in to OneDrive to play the music you keep there.</p>
      <div class="actions"><button class="btn btn-strong" data-action="ms-signin">Sign in to OneDrive</button></div></section>`;
  }
  if (m.error === 'scope' || m.error === 'auth') {
    return `<section>${head}<p class="empty">To play your music, Second Brain needs to read your OneDrive files. It can only read them — it can't change or delete anything outside its own folder.</p>
      <div class="actions"><button class="btn btn-strong" data-action="ms-signin">Allow and sign in again</button></div></section>`;
  }
  if (!m.folder) {
    return `<section>${head}<p class="empty">Choose the OneDrive folder that holds your music. Songs play straight from OneDrive — nothing is downloaded to this device.</p>
      <div class="actions"><button class="btn btn-strong" data-action="music-choose">${ICONS.folder}<span>Choose music folder</span></button></div></section>`;
  }
  const here = m.path[m.path.length - 1] ?? m.folder;
  const list = m.listing;
  const songs = list?.tracks ?? [];
  const sub = list?.folders ?? [];
  const toggles = `
    <button class="chip${m.shuffle ? ' on' : ''}" data-action="music-shuffle" aria-pressed="${m.shuffle}">${m.icons.shuffle}<span>Shuffle</span></button>
    <button class="chip${m.repeat !== 'off' ? ' on' : ''}" data-action="music-repeat" aria-label="Repeat: ${m.repeat}">${m.icons.repeat}<span>${{ off: 'Repeat', all: 'Repeat all', one: 'Repeat one' }[m.repeat]}</span></button>`;
  return `
  <section class="music">
    <div class="music-head">
      <h2>Music</h2>
      <button class="link" data-action="music-choose">Change folder</button>
    </div>
    <div class="music-folder">${ICONS.folder}<span>${esc(here.name)}</span></div>
    ${crumbs(m.path, 'music-crumb')}
    <div class="music-play">
      <button class="pick" data-action="music-all" ${list && (songs.length || sub.length) ? '' : 'disabled'}>${m.icons.play}<span>Play all</span></button>
      <button class="btn" data-action="music-all" data-shuffle ${list && (songs.length || sub.length) ? '' : 'disabled'}>${m.icons.shuffle}<span>Shuffle all</span></button>
    </div>
    <div class="chips">${toggles}</div>
    ${m.loading ? '<p class="empty">Loading from OneDrive…</p>' : ''}
    ${m.error === 'other' ? `<p class="empty">Could not reach OneDrive. <button class="link" data-action="music-retry">Try again</button></p>` : ''}
    ${sub.length ? `<ul class="list music-folders">${sub.map((f) => `
      <li><button class="row music-sub" data-action="music-open" data-id="${esc(f.id)}" data-drive="${esc(f.driveId)}" data-name="${esc(f.name)}">
        ${ICONS.folder}<span class="row-title">${esc(f.name)}</span><span class="row-sub">${f.count}</span></button></li>`).join('')}</ul>` : ''}
    ${songs.length ? `<ol class="list tracks">${songs.map((t, i) => `
      <li><button class="track${t.id === m.nowId ? ' now' : ''}" data-action="music-play" data-index="${i}" ${t.id === m.nowId ? 'aria-current="true"' : ''}>
        <span class="track-no">${t.id === m.nowId && m.playing ? m.icons.play : i + 1}</span>
        <span class="track-text"><span class="track-title">${esc(t.title)}</span>${t.artist ? `<span class="row-sub">${esc(t.artist)}</span>` : ''}</span>
        <span class="track-time">${mmss(t.duration)}</span>
      </button></li>`).join('')}</ol>` : ''}
    ${list && !songs.length && !sub.length && !m.loading ? '<p class="empty">No songs in this folder.</p>' : ''}
  </section>`;
}

// p: { path, folders, songs, loading, error }
export function folderPicker(p) {
  const here = p.path[p.path.length - 1];
  return `
  <div class="sheet-body picker">
    <div class="card-label">Choose your music folder</div>
    ${p.path.length > 1 ? crumbs(p.path, 'picker-crumb') : '<div class="music-folder">' + ICONS.folder + '<span>OneDrive</span></div>'}
    ${p.loading ? '<p class="empty">Loading…</p>' : ''}
    ${p.error ? `<p class="empty">${esc(p.error)}</p>` : ''}
    ${!p.loading && !p.error ? `<ul class="list">${p.folders.map((f) => `
      <li><button class="row music-sub" data-action="picker-open" data-id="${esc(f.id)}" data-drive="${esc(f.driveId)}" data-name="${esc(f.name)}">
        ${ICONS.folder}<span class="row-title">${esc(f.name)}</span><span class="row-sub">${f.count}</span></button></li>`).join('') || '<li class="empty">No folders inside.</li>'}</ul>` : ''}
    <p class="muted picker-count">${p.loading ? '' : `${p.songs} song${p.songs === 1 ? '' : 's'} directly in ${esc(here.name)}`}</p>
    <div class="actions">
      <button class="btn btn-strong" data-action="picker-use" ${p.path.length > 1 && !p.loading ? '' : 'disabled'}>Use this folder</button>
      <button class="btn btn-quiet" data-action="close">Cancel</button>
    </div>
  </div>`;
}

export function reminderPicker(now, current) {
  const fmt = (d) => `${localDay(d)}T${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  const inHour = new Date(now.getTime() + 60 * 60 * 1000);
  const tonight = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 19, 0);
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 9, 0);
  const quick = [
    ['In 1 hour', inHour],
    ...(tonight > now ? [['Tonight 19:00', tonight]] : []),
    ['Tomorrow 09:00', tomorrow],
  ];
  return `
  <div class="field">
    <span class="field-label">${ICONS.bell} Remind me</span>
    <div class="chips">
      ${quick.map(([label, date]) => `<button type="button" class="chip" data-remind="${fmt(date)}">${label}</button>`).join('')}
      <button type="button" class="chip" data-remind="">None</button>
    </div>
    <input type="datetime-local" name="remindAt" value="${current ? fmt(new Date(current)) : ''}" aria-label="Reminder time">
  </div>`;
}
