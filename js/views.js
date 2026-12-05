// HTML builders. Pure: state in, markup out. Events are wired in main.js
// through data-action attributes.

import { nowList, laterList, missedReminders, localDay, inspirationPages } from './model.js';
import { renderPage, pageSnippet } from './page.js';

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
  home: icon('<path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z"/>'),
  inbox: icon('<path d="M4 13l3-8h10l3 8v6H4z"/><path d="M4 13h5l1 2h4l1-2h5"/>'),
  later: icon('<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3 2"/>'),
  notes: icon('<path d="M6 3h9l4 4v14H6z"/><path d="M9 11h7M9 15h7"/>'),
  check: icon('<path d="M5 12.5l4.5 4.5L19 7.5"/>'),
  inspire: icon('<circle cx="12" cy="12" r="4"/><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8"/>'),
  music: icon('<path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>'),
  folder: icon('<path d="M3 6.5A1.5 1.5 0 0 1 4.5 5H10l2 2h7.5A1.5 1.5 0 0 1 21 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5z"/>'),
  plus: icon('<path d="M12 5v14M5 12h14"/>'),
  star: icon('<path d="M12 4l2.5 5 5.5.8-4 3.9.9 5.5-4.9-2.6-4.9 2.6.9-5.5-4-3.9 5.5-.8z"/>'),
};

const TAGS = ['home', 'work', 'money', 'people', 'health'];
export const tagList = () => TAGS;
const tagClass = (tag) => `tag tag-${Math.max(0, TAGS.indexOf(tag)) % 4}`;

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
  if (item.media.type === 'drawing') {
    return `<button type="button" class="media-edit" data-action="drawing-edit" data-id="${esc(item.id)}" aria-label="Edit drawing">
      <img class="media" alt="Drawing" data-media="${file}"><span class="media-edit-tag">Edit</span></button>`;
  }
  return `<img class="media" alt="Photo" data-media="${file}">`;
}

const itemTitle = (item) =>
  esc(item.text) || `<span class="muted">${{ audio: 'Voice note', photo: 'Photo', drawing: 'Drawing' }[item.media?.type] ?? 'Untitled'}</span>`;

function taskRow(item, now, { inNow }) {
  return `
  <li class="row task" data-id="${esc(item.id)}">
    <button class="circle" data-action="task-done" data-id="${esc(item.id)}" aria-label="Mark done"></button>
    <button class="row-main" data-action="task-open" data-id="${esc(item.id)}">
      <span class="row-title">${itemTitle(item)}</span>
      ${item.firstStep ? `<span class="row-sub">First: ${esc(item.firstStep)}</span>` : ''}
      <span class="row-meta">
        ${item.tag ? `<span class="${tagClass(item.tag)}">${esc(item.tag)}</span>` : ''}
        ${item.remindAt ? `<span class="when">${ICONS.bell}${esc(whenLabel(item.remindAt, now))}</span>` : ''}
      </span>
    </button>
    ${inNow ? '' : `<button class="pill" data-action="task-now" data-id="${esc(item.id)}">Do now</button>`}
  </li>`;
}

export function header(theme, now, status) {
  return `
  <header class="hero">
    <div class="hero-art">${theme.svg}</div>
    <div class="hero-text">
      <div class="hero-weekday">${esc(now.toLocaleDateString([], { weekday: 'long' }))}</div>
      <div class="hero-date">${esc(now.toLocaleDateString([], { day: 'numeric', month: 'long' }))}</div>
    </div>
  </header>
  ${status ? `<div class="status">${status}</div>` : ''}`;
}

export function captureBar() {
  const button = (kind, label) =>
    `<button class="cap cap-${kind}" data-action="capture" data-kind="${kind}">${ICONS[kind]}<span>${label}</span></button>`;
  return `<nav class="capture" aria-label="Capture">
    ${button('type', 'Type')}${button('audio', 'Speak')}${button('photo', 'Photo')}${button('draw', 'Draw')}
  </nav>`;
}

export function missedCard(item, now) {
  return `
  <section class="card missed" data-id="${esc(item.id)}">
    <div class="card-label">Still want this?</div>
    <div class="card-title">${itemTitle(item)}</div>
    <div class="actions">
      <button class="btn" data-action="missed-newtime" data-id="${esc(item.id)}">New time</button>
      <button class="btn" data-action="missed-later" data-id="${esc(item.id)}">Later</button>
      <button class="btn" data-action="missed-done" data-id="${esc(item.id)}">Done</button>
    </div>
  </section>`;
}

export function home(items, now, { showAllNow }) {
  const missed = missedReminders(items, now);
  const { shown, more } = nowList(items, now);
  const all = showAllNow ? nowListAll(items, now) : shown;
  const later = laterList(items, now).length + (showAllNow ? 0 : more);
  const inbox = items.filter((i) => i.kind === 'inbox').length;
  const notes = items.filter((i) => i.kind === 'note').length;
  const hasTasks = all.length > 0 || later > 0;

  return `
  ${missed.length ? missedCard(missed[0], now) : ''}
  <section>
    <h2>Now</h2>
    ${all.length
      ? `<ul class="list">${all.map((item) => taskRow(item, now, { inNow: true })).join('')}</ul>`
      : `<p class="empty">Nothing lined up for now. Capture something above, or pick from Later.</p>`}
    ${more && !showAllNow ? `<button class="link" data-action="now-more">${more} more</button>` : ''}
  </section>
  ${hasTasks ? `<button class="pick" data-action="pick">${ICONS.dice}<span>Pick one for me</span></button>` : ''}
  <section class="tiles">
    <button class="tile tile-0" data-action="nav" data-view="later"><span>Later</span><b>${later}</b></button>
    <button class="tile tile-1" data-action="nav" data-view="inbox"><span>Inbox</span><b>${inbox}</b></button>
    <button class="tile tile-2" data-action="nav" data-view="notes"><span>Notes</span><b>${notes}</b></button>
  </section>`;
}

function nowListAll(items, now) {
  const { shown } = nowList(items, now);
  const ids = new Set(shown.map((i) => i.id));
  const rest = items.filter(
    (i) => i.kind === 'task' && i.state !== 'done' && !ids.has(i.id)
      && (i.markedNow || (i.remindAt && localDay(new Date(i.remindAt)) === localDay(now))),
  );
  return [...shown, ...rest];
}

export function inbox(items) {
  const list = items.filter((i) => i.kind === 'inbox').sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  if (!list.length) return `<section><h2>Inbox</h2><p class="empty">All sorted. New captures land here.</p></section>`;
  return `<section><h2>Inbox</h2><ul class="list">${list.map((item) => `
    <li class="row inbox-row" data-id="${esc(item.id)}">
      <div class="row-main static">
        ${item.text ? `<span class="row-title">${esc(item.text)}</span>` : ''}
        ${mediaHtml(item)}
      </div>
      <div class="actions">
        <button class="btn btn-strong" data-action="sort" data-choice="task" data-id="${esc(item.id)}">Task</button>
        <button class="btn" data-action="sort" data-choice="note" data-id="${esc(item.id)}">Note</button>
        <button class="btn" data-action="sort" data-choice="inspiration" data-id="${esc(item.id)}">Inspire</button>
        <button class="btn btn-quiet" data-action="sort" data-choice="discard" data-id="${esc(item.id)}">Discard</button>
      </div>
    </li>`).join('')}</ul></section>`;
}

export function later(items, now) {
  const list = laterList(items, now);
  if (!list.length) return `<section><h2>Later</h2><p class="empty">Nothing waiting here.</p></section>`;
  return `<section><h2>Later</h2><ul class="list">${list.map((item) => taskRow(item, now, { inNow: false })).join('')}</ul></section>`;
}

export function notes(items) {
  const list = items.filter((i) => i.kind === 'note').sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  if (!list.length) return `<section><h2>Notes</h2><p class="empty">Keep a capture as a note and it shows up here.</p></section>`;
  return `<section><h2>Notes</h2><ul class="list">${list.map((item) => `
    <li class="row note-row">
      <div class="row-main static">
        <span class="row-sub">${esc(new Date(item.createdAt).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' }))}</span>
        ${item.text ? `<span class="row-title">${esc(item.text)}</span>` : ''}
        ${mediaHtml(item)}
      </div>
    </li>`).join('')}</ul></section>`;
}

export function bottomNav(view, items) {
  const inboxCount = items.filter((i) => i.kind === 'inbox').length;
  const tab = (id, label) => `
    <button class="tab${view === id ? ' active' : ''}" data-action="nav" data-view="${id}" ${view === id ? 'aria-current="page"' : ''}>
      ${ICONS[id]}<span>${label}</span>${id === 'inbox' && inboxCount ? '<i class="dot"></i>' : ''}
    </button>`;
  return `<nav class="tabs" aria-label="Sections">${tab('home', 'Home')}${tab('inbox', 'Inbox')}${tab('later', 'Later')}${tab('notes', 'Notes')}${tab('inspire', 'Inspire')}${tab('music', 'Music')}</nav>`;
}

// ---------- animated cards ----------

const HEART = 'M50 86C20 64 4 48 4 28 4 13 16 4 29 4c9 0 17 5 21 13 4-8 12-13 21-13 13 0 25 9 25 24 0 20-16 36-46 58z';
const heart = (cls) => `<svg class="${cls}" viewBox="0 0 100 90" aria-hidden="true"><path d="${HEART}"/></svg>`;

// Little hearts drifting up: left position, size, delay and time differ so
// they never fall into step.
const FLOATS = [
  [12, 16, 0, 11], [26, 11, 3.5, 13], [41, 14, 7, 12], [58, 10, 1.8, 14],
  [70, 17, 5.2, 11.5], [83, 12, 8.6, 13.5], [92, 9, 2.6, 12.5],
];
const SPARKS = [[18, 22, 0], [80, 18, 1.4], [30, 70, 2.6], [74, 64, 0.8], [52, 12, 3.2]];

export function animatedCard(page) {
  if (page.card !== 'kind') return '';
  return `
  <div class="kind-card" role="img" aria-label="${esc(page.text || 'Be kind')}: a softly glowing heart with small hearts floating up">
    ${SPARKS.map(([x, y, d]) => `<i class="kind-spark" style="--x:${x}%;--y:${y}%;--d:${d}s"></i>`).join('')}
    <span class="kind-ripple"></span><span class="kind-ripple kind-ripple-2"></span>
    ${heart('kind-heart')}
    ${FLOATS.map(([x, s, d, t]) => `<span class="kind-float" style="--x:${x}%;--s:${s}px;--d:${d}s;--t:${t}s">${heart('')}</span>`).join('')}
    <div class="kind-words">${esc(page.text || 'Be kind')}</div>
  </div>`;
}

export function inspire(items) {
  const pages = inspirationPages(items);
  const top = `
    <div class="inspire-actions">
      ${pages.length ? `<button class="pick" data-action="page-random">${ICONS.inspire}<span>Inspire me</span></button>` : ''}
      <button class="btn" data-action="page-new">${ICONS.plus}<span>New page</span></button>
    </div>`;
  if (!pages.length) {
    return `<section><h2>Inspiration</h2>${top}<p class="empty">One-page things worth coming back to. Add a page, or send a capture here from the Inbox.</p></section>`;
  }
  return `<section><h2>Inspiration</h2>${top}<ul class="list page-list">${pages.map((page, i) => `
    <li class="row page-row page-${i % 4}${page.card ? ` card-${esc(page.card)}` : ''}">
      <button class="row-main" data-action="page-open" data-id="${esc(page.id)}">
        <span class="row-title">${page.card === 'kind' ? heart('mini-heart') : ''}${esc(page.text) || '<span class="muted">Untitled page</span>'}</span>
        ${page.body ? `<span class="row-sub">${esc(pageSnippet(page.body))}</span>` : ''}
        ${page.media ? `<span class="row-sub">${{ audio: 'Voice note', photo: 'Photo', drawing: 'Drawing' }[page.media.type] ?? ''}</span>` : ''}
      </button>
    </li>`).join('')}</ul></section>`;
}

export function pageSheet(page, items) {
  const pages = inspirationPages(items);
  const at = pages.findIndex((p) => p.id === page.id);
  const prev = pages[at - 1];
  const next = pages[at + 1];
  return `
  <div class="sheet-body page-sheet">
    <article class="page">
      ${animatedCard(page)}
      <h1${page.card ? ' class="sr-only"' : ''}>${esc(page.text) || 'Untitled page'}</h1>
      ${mediaHtml(page)}
      ${renderPage(page.body)}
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

export function taskSheet(item, now) {
  return `
  <form class="sheet-body" data-form="task" data-id="${esc(item.id)}">
    <label class="field"><span class="field-label">Task</span>
      <input name="text" value="${esc(item.text)}" autocomplete="off"></label>
    ${mediaHtml(item)}
    <label class="field"><span class="field-label">Smallest first step</span>
      <input name="firstStep" value="${esc(item.firstStep)}" placeholder="Open the letter" autocomplete="off"></label>
    <div class="field"><span class="field-label">Colour tag</span>
      <div class="chips">
        ${TAGS.map((tag) => `<label class="chip-radio"><input type="radio" name="tag" value="${tag}" ${item.tag === tag ? 'checked' : ''}><span class="${tagClass(tag)}">${tag}</span></label>`).join('')}
        <label class="chip-radio"><input type="radio" name="tag" value="" ${item.tag ? '' : 'checked'}><span class="tag tag-none">none</span></label>
      </div>
    </div>
    ${reminderPicker(now, item.remindAt)}
    <label class="check"><input type="checkbox" name="markedNow" ${item.markedNow ? 'checked' : ''}> Keep this in Now</label>
    <div class="actions">
      <button class="btn btn-strong" type="submit">Save</button>
      <button class="btn" type="button" data-action="task-done" data-id="${esc(item.id)}" data-close>Done</button>
      <button class="btn btn-quiet" type="button" data-action="close">Cancel</button>
    </div>
  </form>`;
}

export function pickSheet(item) {
  return `
  <div class="sheet-body pick-body">
    <div class="card-label">Only this one</div>
    <div class="pick-title">${itemTitle(item)}</div>
    ${item.firstStep ? `<div class="pick-step">Start with: ${esc(item.firstStep)}</div>` : ''}
    ${mediaHtml(item)}
    <div class="actions">
      <button class="btn btn-strong" data-action="task-done" data-id="${esc(item.id)}" data-close>Done</button>
      <button class="btn" data-action="pick">Another one</button>
      <button class="btn btn-quiet" data-action="close">Not now</button>
    </div>
  </div>`;
}
