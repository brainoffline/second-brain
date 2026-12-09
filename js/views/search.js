// The Search screen: the input, filter chips and grouped results with highlights.
// Pure: state in, markup out. Events are wired in main.js through data-action.

import { esc, ICONS, ideaText } from '../views.js';
import { domainOf } from '../model.js';
import { ideaKindLabel } from '../ideas.js';
import { QUADRANTS } from '../grid.js';
import { TIMEFRAMES, TIMEFRAME_LABEL } from '../tasks.js';
import { fold, highlight } from '../search.js';
import { contextFilter } from './tasks.js';
import { dayLabel, entryTime } from '../checkin.js';
import { whenLabel } from './menu.js';

const KINDS = [['', 'All'], ['idea', 'Ideas'], ['link', 'Links'], ['task', 'Tasks'], ['project', 'Projects'], ['inspiration', 'Inspiration'], ['checkin', 'Moods'], ['bank', 'Bank'], ['system', 'Systems'], ['win', 'Winning Menu']];
const ORDER = [['task', 'Tasks'], ['project', 'Projects'], ['idea', 'Ideas'], ['link', 'Links'], ['inspiration', 'Inspiration'], ['checkin', 'Mood'], ['bank', 'Bank'], ['system', 'Systems'], ['setback', 'Setbacks'], ['win', 'Winning Menu']];
const KIND_EMOJI = { Link: '🔗', Photo: '📷', 'Voice note': '🎙️', Drawing: '🎨', Idea: '💡' };
const PER_GROUP = 30;

const chip = (action, attrs, on, label) =>
  `<button type="button" class="chip${on ? ' on' : ''}" data-action="${action}" ${attrs} aria-pressed="${on}">${label}</button>`;

const extraCount = (f) => ['context', 'projectId', 'quadrant', 'timeframe', 'waiting', 'from', 'to'].filter((k) => f[k]).length;

function moreFilters(f, projects, contexts) {
  const projectChips = projects.map((p) => chip('search-project', `data-id="${esc(p.id)}"`, f.projectId === p.id, `${esc(p.emoji)} ${esc(p.name)}`)).join('');
  return `
  <div class="search-more">
    ${contexts.length ? contextFilter(f.context, contexts, 'search-context', { edit: false }) : ''}
    <div class="chips" role="group" aria-label="Square">${QUADRANTS.map((q) => chip('search-quadrant', `data-quadrant="${q.id}"`, f.quadrant === q.id, `${q.emoji} ${esc(q.label)}`)).join('')}</div>
    <div class="chips" role="group" aria-label="When">${TIMEFRAMES.map((t) => chip('search-timeframe', `data-timeframe="${t}"`, f.timeframe === t, TIMEFRAME_LABEL[t])).join('')}
      ${chip('search-waiting', '', Boolean(f.waiting), '⏳ Waiting')}</div>
    ${projectChips ? `<div class="chips" role="group" aria-label="Project">${projectChips}</div>` : ''}
    <div class="search-dates">
      <label class="field"><span class="field-label">From</span><input type="date" data-search-date="from" value="${esc(f.from ?? '')}"></label>
      <label class="field"><span class="field-label">To</span><input type="date" data-search-date="to" value="${esc(f.to ?? '')}"></label>
    </div>
    <button type="button" class="link" data-action="search-clear">Clear filters</button>
  </div>`;
}

// opts: { query, filters, contexts, projects, moreOpen, resultsHtml, counts }.
// counts: group -> number found, shown on the kind chips while searching.
export function searchScreen({ query = '', filters = {}, contexts = [], projects = [], moreOpen = false, resultsHtml = '', counts = null } = {}) {
  const n = extraCount(filters);
  const countOf = (id) => {
    if (!counts) return '';
    const v = id ? (id === 'win' || id === 'setback' ? null : counts[id] ?? 0) : Object.entries(counts).filter(([g]) => g !== 'win' && g !== 'setback').reduce((a, [, x]) => a + x, 0);
    return v ? ` <b class="chip-count">${v}</b>` : '';
  };
  return `
  <section class="search-screen">
    <div class="search-bar">
      <button type="button" class="search-back" data-action="search-close" aria-label="Close search">←</button>
      <label class="search">${ICONS.search}<input type="search" data-search-input value="${esc(query)}" placeholder="Search everything" aria-label="Search everything" enterkeyhint="search" autocomplete="off" spellcheck="false"></label>
    </div>
    <div class="chips-row" role="group" aria-label="Kind">${KINDS.map(([id, label]) => chip('search-kind', `data-kind="${id}"`, (filters.kind ?? '') === id, `${label}${countOf(id)}`)).join('')}</div>
    <button type="button" class="link" data-action="search-more" aria-expanded="${moreOpen}">Filters${n ? ` (${n})` : ''} ${moreOpen ? '▾' : '▸'}</button>
    ${moreOpen ? moreFilters(filters, projects, contexts) : ''}
    <div id="search-results">${resultsHtml}</div>
  </section>`;
}

// ---------- results ----------

// A short piece of text around the first place a query word appears.
function excerpt(text, query, n = 110) {
  const want = fold(query).split(/\s+/).filter(Boolean);
  const folded = fold(text);
  const at = Math.min(...want.map((w) => folded.indexOf(w)).filter((i) => i >= 0));
  if (!Number.isFinite(at)) return null;
  const start = Math.max(0, at - 30);
  const piece = text.slice(start, start + n).replace(/\s+/g, ' ').trim();
  return `${start > 0 ? '…' : ''}${piece}${start + n < text.length ? '…' : ''}`;
}

// The first field other than the title that holds a query word, for the row's second line.
function matchLine(item, title, query, { extracted, itemsById }) {
  const ex = item.kind === 'mood' && !item.media ? null : extracted?.get(item.id);
  const sourceEx = item.sourceIdeaId ? extracted?.get(item.sourceIdeaId) : null;
  const source = item.sourceIdeaId ? itemsById.get(item.sourceIdeaId) : null;
  const w = item.waitingOn;
  const waitText = w?.type === 'external' ? w.what : w?.type === 'item' ? itemsById.get(w.id)?.text : null;
  const fields = [
    item.note, item.notes, item.dietNote && `Diet: ${item.dietNote}`, item.effort, item.progress, ...(item.success ?? []).map((s) => s.text), item.facts, item.friend, ...(item.versions ?? []).flatMap((v) => [v.text, v.learned]), item.firstStep, item.goal, item.body?.replace(/[*_#>`]+/g, ''), waitText && `Waiting on ${waitText}`,
    ex?.linkSummary, ex?.transcript, ex?.description, ex?.textInImage, ex?.linkTitle,
    source?.text, sourceEx?.transcript, sourceEx?.description, sourceEx?.textInImage, sourceEx?.linkTitle, sourceEx?.linkSummary,
  ];
  for (const text of fields) {
    if (!text || text === title) continue;
    const piece = excerpt(String(text), query);
    if (piece) return highlight(piece, query);
  }
  return '';
}

function rowParts(item, extracted) {
  switch (item.kind) {
    case 'idea': {
      const ex = extracted?.get(item.id);
      const kind = ideaKindLabel(item);
      const title = item.url ? ex?.linkTitle || item.text || domainOf(item.url) || item.url : ideaText(item, ex);
      return { badge: KIND_EMOJI[kind], title: title || kind, sub: item.url ? domainOf(item.url) : kind };
    }
    case 'task': {
      const sub = item.state === 'done' ? 'Done' : TIMEFRAME_LABEL[item.timeframe] ?? '';
      return { badge: item.state === 'done' ? '✅' : '☑️', title: item.text || 'Untitled task', sub };
    }
    case 'project':
      return { badge: item.emoji || '📁', title: item.name || 'Untitled project', sub: 'Project' };
    case 'checkin':
      return { badge: '🧠', title: dayLabel(item.day), sub: 'Check-in' };
    case 'mood': {
      const t = entryTime(item);
      return { badge: '🧠', title: `${dayLabel(item.day)}${t ? ` · ${t}` : ''}`, sub: 'Mood' };
    }
    case 'bank':
      return { badge: '🏦', title: dayLabel(item.day), sub: 'Confidence Bank' };
    case 'setback':
      return { badge: '🛑', title: dayLabel(item.day), sub: 'Setback' };
    case 'win':
      return { badge: '🏆', title: item.text, sub: whenLabel(item.when) || 'Winning Menu' };
    case 'system': {
      const v = item.versions[item.versions.length - 1];
      return { badge: '🛠', title: v.text, sub: `v${v.n}` };
    }
    default:
      return { badge: '✨', title: item.text || 'Untitled page', sub: 'Inspiration' };
  }
}

function hitRow(item, query, ctx) {
  const { badge, title, sub } = rowParts(item, ctx.extracted);
  const line = matchLine(item, title, query, ctx);
  return `
  <li><button type="button" class="row search-hit" data-action="search-pick" data-id="${esc(item.id)}">
    <span class="kind-badge" aria-hidden="true">${esc(badge)}</span>
    <span class="row-main">
      <span class="row-title">${highlight(title, query)}</span>
      ${line ? `<span class="row-sub hit-line">${line}</span>` : ''}
      ${sub ? `<span class="row-sub">${esc(sub)}</span>` : ''}
    </span>
  </button></li>`;
}

// results: from search(); ctx: { extracted: Map, items, searching } — searching: a query or a filter is set.
export function searchResults(results, query, { extracted = null, items = [], searching = false } = {}) {
  if (!searching) {
    return '<p class="empty">Search ideas, tasks, projects, pages and mood notes, including what was said in voice notes, seen in photos and written on linked pages.</p>';
  }
  const total = ORDER.reduce((n, [g]) => n + (results[g] ?? []).length, 0);
  // Wins and setbacks are never counted, so a total that includes them shows no number.
  const uncounted = ['win', 'setback'].some((g) => results[g]?.length);
  const count = `<p class="search-count" role="status">${total ? (uncounted ? 'Found' : `${total} found`) : 'Nothing found'}</p>`;
  if (!total) return `${count}<p class="empty">Nothing matches${query.trim() ? ` “${esc(query.trim())}”` : ''} with these filters. Try fewer words or filters.</p>`;
  const ctx = { extracted, itemsById: new Map(items.map((i) => [i.id, i])) };
  return count + ORDER.filter(([g]) => results[g]?.length).map(([g, label]) => {
    const list = results[g];
    const more = list.length - PER_GROUP;
    return `
    <section class="tf-group search-group">
      <h2>${label}${g === 'setback' || g === 'win' ? '' : ` <span class="count">${list.length}</span>`}</h2>
      <ul class="list">${list.slice(0, PER_GROUP).map((i) => hitRow(i, query, ctx)).join('')}</ul>
      ${more > 0 ? `<p class="search-count">${more} more. Add a word or a filter to narrow it down.</p>` : ''}
    </section>`;
  }).join('');
}
