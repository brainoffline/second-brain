// The Ideas library: kept ideas with filters, and the idea sheet.
// Pure: state in, markup out. Events are wired in main.js through data-action.

import { esc, mediaHtml, itemTitle, ideaText, LOADING_NOTE } from '../views.js';
import { domainOf } from '../model.js';
import { keptIdeas, ideaKindLabel, isDoneIdea, ideaReadyToBeDone } from '../ideas.js';
import { quadrantOf } from '../grid.js';
import { openTasks } from '../tasks.js';
import { waitingLabel } from '../waiting.js';
import { contextFilter } from './tasks.js';
import { extractedHtml } from './process.js';
import { contextChips, gridHtml, projectChips, waitChip } from './task-fields.js';
import { winFrom } from '../menu.js';
import { promoteButton } from './menu.js';

const SHOWS = [['all', 'All'], ['links', 'Links'], ['photos', 'Photos'], ['voice', 'Voice'], ['drawings', 'Drawings'], ['done', 'Done']];

// An address synced from a file could say anything: only http(s) becomes a link.
export function safeHref(url) {
  return /^https?:\/\//i.test(String(url ?? '')) ? String(url) : '';
}

const truncate = (text, n) => (text.length > n ? `${text.slice(0, n - 1)}…` : text);

// A coloured letter for each site, worked out from its name: no request
// goes to the site just to show the list.
function siteBadge(url) {
  const domain = domainOf(url) || '?';
  let h = 0;
  for (const c of domain) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return `<span class="site-badge" style="--hue:${h % 360}" aria-hidden="true">${esc(domain[0].toUpperCase())}</span>`;
}

const muted = (text) => `<span class="muted">${esc(text)}</span>`;

// The row's picture and words, by kind. Returns { lead, body, label }.
function rowParts(idea, ex) {
  const kind = ideaKindLabel(idea);
  if (idea.url) {
    const domain = domainOf(idea.url);
    const title = ex?.linkTitle || idea.text || domain || idea.url;
    const href = safeHref(idea.url);
    const titleHtml = href
      ? `<a class="row-title idea-link" href="${esc(href)}" target="_blank" rel="noopener noreferrer">${esc(title)}</a>`
      : `<span class="row-title">${esc(title)}</span>`;
    return {
      lead: siteBadge(idea.url),
      label: title,
      body: `${titleHtml}${domain ? `<span class="row-sub link-domain">${esc(domain)}</span>` : ''}${ex?.linkSummary ? `<span class="row-sub idea-summary">${esc(ex.linkSummary)}</span>` : ''}`,
    };
  }
  const type = idea.media?.type;
  if (type === 'photo' || type === 'drawing') {
    const words = idea.text || ex?.description || '';
    return {
      lead: `<img class="idea-thumb" alt="" data-media="${esc(idea.media.file)}">`,
      label: words || kind,
      body: `<span class="row-title">${words ? esc(words) : muted(kind)}</span>`,
    };
  }
  if (type === 'audio') {
    const words = idea.text || truncate(ex?.transcript ?? '', 90);
    return {
      lead: '<span class="kind-badge" aria-hidden="true">🎙</span>',
      label: words || kind,
      body: `<span class="row-title">${words ? esc(words) : muted(kind)}</span>`,
    };
  }
  const words = ideaText(idea, ex);
  return { lead: '', label: words || kind, body: `<span class="row-title">${words ? esc(words) : muted(kind)}</span>` };
}

// The whole row opens the sheet (a button laid over it); a link's title sits above it and opens the page.
function ideaRow(idea, ex) {
  const { lead, body, label } = rowParts(idea, ex);
  return `
  <li class="row idea-row${isDoneIdea(idea) ? ' done' : ''}">
    <button type="button" class="idea-open" data-action="idea-open" data-id="${esc(idea.id)}" aria-label="Open ${esc(truncate(label, 60))}${isDoneIdea(idea) ? ' (done)' : ''}"></button>
    ${lead}
    <span class="row-main static">${body}</span>
    ${isDoneIdea(idea) ? '<span class="idea-done-mark" aria-hidden="true">✓</span>' : ''}
  </li>`;
}

function showFilter(show) {
  return `<div class="chips idea-shows" role="group" aria-label="Show">${SHOWS.map(([id, label]) => {
    const on = show === id;
    return `<button type="button" class="chip${on ? ' on' : ''}" data-action="ideas-show" data-show="${id}" aria-pressed="${on}">${label}</button>`;
  }).join('')}</div>`;
}

// opts: { show, context, contexts, extracted, loading } — extracted: Map id -> extracted record;
// loading is true while the first sync runs.
export function ideasScreen(items, { show = 'all', context = null, contexts = [], extracted = null, loading = false } = {}) {
  const list = keptIdeas(items, { show, context });
  const filtered = show !== 'all' || context;
  const empty = loading ? LOADING_NOTE : filtered
    ? '<p class="empty">Nothing here with this filter.</p>'
    : '<p class="empty">Keep an idea from the Inbox and it shows up here.</p>';
  return `
  <section class="ideas">
    <h2>Ideas</h2>
    ${showFilter(show)}
    ${contextFilter(context, contexts, 'ideas-context')}
    ${list.length ? `<ul class="list idea-list">${list.map((i) => ideaRow(i, extracted?.get(i.id))).join('')}</ul>` : empty}
  </section>`;
}

// ---------- idea sheet ----------

function linkHtml(idea, ex) {
  if (!idea.url) return '';
  const domain = domainOf(idea.url);
  const title = ex?.linkTitle || domain || idea.url;
  const href = safeHref(idea.url);
  const inner = `${siteBadge(idea.url)}<span class="link-text"><span class="row-title">${esc(title)}</span><span class="row-sub link-domain">${esc(domain)}</span></span>`;
  return href
    ? `<a class="link-main idea-sheet-link" href="${esc(href)}" target="_blank" rel="noopener noreferrer">${inner}</a>`
    : `<div class="link-main idea-sheet-link">${inner}</div>`;
}

function fromMacHtml(idea, ex) {
  const inner = extractedHtml(idea, ex);
  return inner ? `<div class="from-mac"><div class="card-label">From the Mac</div>${inner}</div>` : '';
}

function waitingHtml(idea, items, now, waitPick) {
  if (idea.waitingOn) {
    const label = waitingLabel(idea, items, now);
    return `<button type="button" class="chip on" data-action="idea-wait" aria-label="Waiting on ${esc(label)}. Tap to stop waiting">⏳ ${esc(label)} <span aria-hidden="true">✕</span></button>`;
  }
  const tasks = waitPick ? openTasks(items) : [];
  return `${waitChip('', 'idea')}<button type="button" class="chip" data-action="idea-wait-pick" aria-expanded="${waitPick}">🔗 Waiting on a task…</button>
    ${waitPick ? `<div class="chips project-list">${tasks.length
      ? tasks.map((t) => `<button type="button" class="chip" data-action="idea-wait-task" data-id="${esc(t.id)}">${itemTitle(t)}</button>`).join('')
      : '<span class="muted">No open tasks</span>'}</div>` : ''}`;
}

// ctx: { items, contexts, projects, now, extracted, showProjects, waitPick } — extracted: this idea's record or null.
export function ideaSheet(idea, ctx) {
  const { items, contexts, projects = [], now, extracted = null, showProjects = false, waitPick = false } = ctx;
  return `
  <form class="sheet-body idea-sheet" data-form="idea-sheet" data-id="${esc(idea.id)}" novalidate>
    <div class="idea-sheet-top">
      <div class="card-label">${esc(ideaKindLabel(idea))}</div>
      ${idea.status === 'kept' ? `<button type="button" class="chip${isDoneIdea(idea) ? ' on' : ''}" data-action="idea-done" aria-pressed="${isDoneIdea(idea)}">✓ Done</button>` : ''}
    </div>
    ${isDoneIdea(idea) ? `<div class="actions">${promoteButton(winFrom(items ?? [], 'idea', idea.id), { kind: 'idea', id: idea.id })}</div>` : ''}
    ${idea.status === 'kept' && ideaReadyToBeDone(idea, items) ? '<button type="button" class="suggest-done" data-action="idea-done">Mark this idea done?</button>' : ''}
    ${linkHtml(idea, extracted)}
    ${mediaHtml(idea)}
    <label class="field"><span class="field-label">Idea</span>
      <textarea name="text" rows="3" placeholder="What is it?">${esc(idea.text)}</textarea></label>
    <label class="field"><span class="field-label">Note (optional)</span>
      <textarea name="note" rows="2" placeholder="Anything to remember about it">${esc(idea.note ?? '')}</textarea></label>
    ${fromMacHtml(idea, extracted)}
    <div class="process-extras">
      <div class="chips">${contextChips(idea.contexts ?? [], extracted?.suggestedContexts ?? [], contexts, 'idea')}</div>
      ${isDoneIdea(idea) ? '' : gridHtml(quadrantOf(idea), null, 'idea')}
      <div class="chips">${projectChips(idea.projectId, projects, showProjects, 'idea')}</div>
      <div class="chips">${waitingHtml(idea, items, now, waitPick)}</div>
    </div>
    <div class="actions">
      <button type="button" class="btn btn-strong" data-action="idea-task">Make a task</button>
      <button type="button" class="btn" data-action="idea-close">Close</button>
      <button type="button" class="btn btn-quiet btn-danger" data-action="idea-bin">Bin</button>
    </div>
  </form>`;
}
