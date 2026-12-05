// Processing the Inbox: one idea at a time, full screen, then its task details.
// Pure: state in, markup out. Events are wired in main.js through data-action.

import { esc, mediaHtml, reminderPicker, ideaText } from '../views.js';
import { domainOf } from '../model.js';
import { ideaKindLabel } from '../ideas.js';
import { TIMEFRAMES, TIMEFRAME_LABEL, guessUrgent } from '../tasks.js';
import { QUADRANTS, quadrantOf } from '../grid.js';

const CHOICES = [
  ['task', '✅', 'Task'],
  ['keep', '💡', 'Keep'],
  ['project', '📁', 'Project'],
  ['inspire', '✨', 'Inspire'],
  ['bin', '🗑️', 'Bin'],
];

// A drawing shows as a plain picture here: editing it would leave processing.
function ideaMedia(idea) {
  if (idea.media?.type === 'drawing') return `<img class="media" alt="Drawing" data-media="${esc(idea.media.file)}">`;
  return mediaHtml(idea);
}

function extractedHtml(idea, ex) {
  if (!ex) return '';
  const parts = [];
  if (ex.linkTitle && ex.linkTitle !== idea.text) parts.push(`<div class="ex-title">${esc(ex.linkTitle)}</div>`);
  if (ex.linkSummary) parts.push(`<p>${esc(ex.linkSummary)}</p>`);
  if (ex.transcript && ex.transcript !== idea.text) parts.push(`<p>🎙️ “${esc(ex.transcript)}”</p>`);
  if (ex.description) parts.push(`<p>👀 ${esc(ex.description)}</p>`);
  if (ex.textInImage) parts.push(`<p>🔤 ${esc(ex.textInImage)}</p>`);
  return parts.length ? `<div class="ex">${parts.join('')}</div>` : '';
}

function contextChips(applied, suggested, contexts) {
  return contexts.map((c) => {
    const on = applied.includes(c.id);
    const hint = !on && suggested.includes(c.id);
    return `<button type="button" class="chip ctx${on ? ' on' : hint ? ' suggested' : ''}" data-action="process-ctx" data-id="${esc(c.id)}" aria-pressed="${on}"${hint ? ' title="Suggested"' : ''}>${hint ? '✨' : ''}${esc(c.emoji)} ${esc(c.name)}</button>`;
  }).join('');
}

// guessUrgent: the urgency column to outline as a guess (task step only).
function gridHtml(chosen, guessUrgent = null) {
  return `<div class="mini-grid" role="group" aria-label="Important and urgent">${QUADRANTS.map((q) => {
    const on = chosen === q.id;
    const guess = !chosen && guessUrgent !== null && q.urgent === guessUrgent;
    return `<button type="button" class="sq${on ? ' on' : ''}${guess ? ' guess' : ''}" data-action="process-grid" data-quadrant="${q.id}" aria-pressed="${on}"><span aria-hidden="true">${q.emoji}</span> ${esc(q.label)}</button>`;
  }).join('')}</div>`;
}

function projectChips(projectId, projects, showProjects) {
  if (!projects.length) return '';
  const current = projects.find((p) => p.id === projectId);
  const toggle = `<button type="button" class="chip${current ? ' on' : ''}" data-action="process-projects" aria-expanded="${showProjects}">${current ? `${esc(current.emoji)} ${esc(current.name)}` : '📁 Project…'}</button>`;
  if (!showProjects) return toggle;
  return `${toggle}<div class="chips project-list">${projects.map((p) => {
    const on = p.id === projectId;
    return `<button type="button" class="chip${on ? ' on' : ''}" data-action="process-project" data-id="${esc(p.id)}" aria-pressed="${on}">${esc(p.emoji)} ${esc(p.name)}</button>`;
  }).join('')}</div>`;
}

function waitChip(what) {
  return `<button type="button" class="chip${what ? ' on' : ''}" data-action="process-wait" aria-pressed="${Boolean(what)}">⏳ ${what ? esc(what) : 'Waiting on…'}</button>`;
}

// A fresh card ignores choice taps briefly, so a double-tap can't decide an idea not yet seen.
export const TAP_GUARD_MS = 350;
export const acceptsTap = (shownAt, now) => shownAt == null || now - shownAt >= TAP_GUARD_MS;

const closeButton = '<button type="button" class="process-x" data-action="process-close" aria-label="Stop processing">✕</button>';

// ctx: { position, total, contexts, suggested, projects, extracted, showProjects, itemWaitLabel }
export function processScreen(idea, ctx) {
  const { position, total, contexts, suggested = [], projects = [], extracted = null, showProjects = false, itemWaitLabel = '' } = ctx;
  // Waiting on another item is set elsewhere; here it is only shown.
  const waiting = idea.waitingOn?.type === 'item'
    ? `<span class="chip on">⏳ ${esc(itemWaitLabel)}</span>`
    : waitChip(idea.waitingOn?.type === 'external' ? idea.waitingOn.what : '');
  const kind = ideaKindLabel(idea);
  const words = idea.text || (idea.url ? '' : ideaText(idea, extracted));
  return `
  <div class="process" data-step="idea">
    <div class="process-top">
      <div class="process-progress"><span>${position} of ${total}</span>
        <i style="--done:${Math.round(((position - 1) / total) * 100)}%" aria-hidden="true"></i></div>
      ${closeButton}
    </div>
    <article class="process-card">
      <div class="card-label">${esc(kind)}</div>
      ${words ? `<div class="process-text">${esc(words)}</div>` : ''}
      ${idea.url ? `<a class="process-url" href="${esc(idea.url)}" target="_blank" rel="noopener noreferrer">🔗 ${esc(domainOf(idea.url))}</a>` : ''}
      ${idea.note ? `<p class="muted">${esc(idea.note)}</p>` : ''}
      ${ideaMedia(idea)}
      ${extractedHtml(idea, extracted)}
    </article>
    <div class="process-extras">
      <div class="chips">${contextChips(idea.contexts ?? [], suggested, contexts)}</div>
      ${gridHtml(quadrantOf(idea))}
      <div class="chips">${projectChips(idea.projectId, projects, showProjects)}${waiting}</div>
    </div>
    <div class="process-choices">
      ${CHOICES.map(([choice, emoji, label]) =>
        `<button type="button" class="choice choice-${choice}" data-action="process-choice" data-choice="${choice}"><span aria-hidden="true">${emoji}</span>${label}</button>`).join('')}
      <button type="button" class="choice choice-skip" data-action="process-choice" data-choice="skip">Skip</button>
    </div>
  </div>`;
}

// The starting point for "make it a task": everything the idea already says.
export function taskDraft(idea, extracted) {
  return {
    text: idea.text || extracted?.transcript || extracted?.linkTitle || extracted?.description || '',
    firstStep: '',
    timeframe: null,
    contexts: [...(idea.contexts ?? [])],
    important: idea.important ?? null,
    urgent: idea.urgent ?? null,
    urgentByHand: idea.urgent != null,
    projectId: idea.projectId ?? null,
    waitingWhat: idea.waitingOn?.type === 'external' ? idea.waitingOn.what : '',
    remindAt: null,
  };
}

// Urgency as shown: set by hand, else guessed from the timeframe, else unknown.
export function draftUrgent(draft) {
  if (draft.urgentByHand) return draft.urgent;
  return draft.timeframe ? guessUrgent(draft.timeframe) : null;
}

function draftQuadrant(draft, urgent) {
  if (draft.important == null || urgent == null) return null;
  return QUADRANTS.find((q) => q.important === draft.important && q.urgent === urgent).id;
}

// ctx: { draft, contexts, projects, now, showProjects, extracted }
export function taskDetailsSheet(idea, ctx) {
  const { draft, contexts, projects = [], now, showProjects = false, extracted = null } = ctx;
  const urgent = draftUrgent(draft);
  const guessing = urgent != null && !draft.urgentByHand;
  const urgency = urgent == null ? ''
    : `<button type="button" class="chip urgent-chip${guessing ? ' guessed' : ' on'}" data-action="process-urgent" aria-label="${urgent ? 'Urgent' : 'Not urgent'}${guessing ? ', a guess. Tap to flip' : ''}">⏱ ${urgent ? 'Urgent' : 'Not urgent'}${guessing ? ' <i>guess</i>' : ''}</button>`;
  return `
  <form class="process process-task" data-step="task" data-form="task-details" novalidate>
    <div class="process-top">
      <button type="button" class="btn btn-quiet" data-action="process-back">‹ Back</button>
      <b class="process-heading">Make it a task</b>
      ${closeButton}
    </div>
    <div class="task-from"><span class="card-label">${esc(ideaKindLabel(idea))}</span> ${esc(ideaText(idea, extracted)) || ''}</div>
    <label class="field"><span class="field-label">Task</span>
      <input name="text" value="${esc(draft.text)}" autocomplete="off" placeholder="What will you do?"></label>
    <label class="field"><span class="field-label">Smallest first step (optional)</span>
      <input name="firstStep" value="${esc(draft.firstStep)}" autocomplete="off" placeholder="Just the first bit"></label>
    <div class="field"><span class="field-label">When?</span>
      <div class="chips when-chips">${TIMEFRAMES.map((tf) => {
        const on = draft.timeframe === tf;
        return `<button type="button" class="chip when when-${tf}${on ? ' on' : ''}" data-action="process-when" data-timeframe="${tf}" aria-pressed="${on}">${esc(TIMEFRAME_LABEL[tf])}</button>`;
      }).join('')}</div>
    </div>
    <div class="process-extras">
      <div class="chips">${contextChips(draft.contexts, [], contexts)}</div>
      ${gridHtml(draftQuadrant(draft, urgent), guessing ? urgent : null)}
      <div class="chips">${urgency}${projectChips(draft.projectId, projects, showProjects)}${waitChip(draft.waitingWhat)}</div>
    </div>
    ${reminderPicker(now, draft.remindAt)}
    <div class="process-choices process-save">
      <button type="button" class="choice choice-task" data-action="task-save" ${draft.timeframe ? '' : 'disabled'}>${draft.timeframe ? 'Save task' : 'Pick When? to save'}</button>
    </div>
  </form>`;
}

// left: inbox ideas still waiting (the ones skipped this round).
export function inboxDone(left) {
  if (!left) {
    return `
  <div class="process process-end">
    <div class="process-zero"><div class="zero-big" aria-hidden="true">🎉</div><h1>Inbox zero!</h1><p>Every idea has a home. Lovely.</p></div>
    <div class="process-choices"><button type="button" class="choice choice-keep" data-action="process-close">Close</button></div>
  </div>`;
  }
  return `
  <div class="process process-end">
    <div class="process-zero"><div class="zero-big" aria-hidden="true">👏</div><h1>Round done</h1><p>${left} idea${left === 1 ? '' : 's'} skipped, still in the Inbox.</p></div>
    <div class="process-choices">
      <button type="button" class="choice choice-task" data-action="process-start">Go round again</button>
      <button type="button" class="choice choice-skip" data-action="process-close">Close</button>
    </div>
  </div>`;
}
