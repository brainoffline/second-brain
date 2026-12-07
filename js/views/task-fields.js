// Task and idea field pieces shared by processing and the task sheet.
// Each takes an action prefix: 'process' gives data-action="process-ctx" and so on.

import { esc, mediaHtml, viewButton } from '../views.js';
import { TIMEFRAMES, TIMEFRAME_LABEL } from '../tasks.js';
import { QUADRANTS } from '../grid.js';

// A drawing shows as a plain picture: editing it would leave the screen it is on.
// The ⤢ viewer opens over the screen, so it is offered.
export function ideaMedia(idea) {
  if (idea.media?.type === 'drawing') {
    return `<div class="media-wrap"><img class="media" alt="Drawing" data-media="${esc(idea.media.file)}">${viewButton(esc(idea.id))}</div>`;
  }
  return mediaHtml(idea);
}

export function contextChips(applied, suggested, contexts, prefix) {
  return contexts.map((c) => {
    const on = applied.includes(c.id);
    const hint = !on && suggested.includes(c.id);
    return `<button type="button" class="chip ctx${on ? ' on' : hint ? ' suggested' : ''}" data-action="${prefix}-ctx" data-id="${esc(c.id)}" aria-pressed="${on}"${hint ? ' title="Suggested"' : ''}>${hint ? '✨' : ''}${esc(c.emoji)} ${esc(c.name)}</button>`;
  }).join('');
}

// guessUrgent: the urgency column to outline as a guess while no square is chosen.
export function gridHtml(chosen, guessUrgent, prefix) {
  return `<div class="mini-grid" role="group" aria-label="Important and urgent">${QUADRANTS.map((q) => {
    const on = chosen === q.id;
    const guess = !chosen && guessUrgent !== null && q.urgent === guessUrgent;
    return `<button type="button" class="sq${on ? ' on' : ''}${guess ? ' guess' : ''}" data-action="${prefix}-grid" data-quadrant="${q.id}" aria-pressed="${on}"><span aria-hidden="true">${q.emoji}</span> ${esc(q.label)}</button>`;
  }).join('')}</div>`;
}

export function projectChips(projectId, projects, showProjects, prefix) {
  if (!projects.length) return '';
  const current = projects.find((p) => p.id === projectId);
  const toggle = `<button type="button" class="chip${current ? ' on' : ''}" data-action="${prefix}-projects" aria-expanded="${showProjects}">${current ? `${esc(current.emoji)} ${esc(current.name)}` : '📁 Project…'}</button>`;
  if (!showProjects) return toggle;
  return `${toggle}<div class="chips project-list">${projects.map((p) => {
    const on = p.id === projectId;
    return `<button type="button" class="chip${on ? ' on' : ''}" data-action="${prefix}-project" data-id="${esc(p.id)}" aria-pressed="${on}">${esc(p.emoji)} ${esc(p.name)}</button>`;
  }).join('')}</div>`;
}

export function waitChip(what, prefix) {
  return `<button type="button" class="chip${what ? ' on' : ''}" data-action="${prefix}-wait" aria-pressed="${Boolean(what)}">⏳ ${what ? esc(what) : 'Waiting on…'}</button>`;
}

export function whenChips(timeframe, prefix) {
  return `<div class="field"><span class="field-label">When?</span>
      <div class="chips when-chips">${TIMEFRAMES.map((tf) => {
        const on = timeframe === tf;
        return `<button type="button" class="chip when when-${tf}${on ? ' on' : ''}" data-action="${prefix}-when" data-timeframe="${tf}" aria-pressed="${on}">${esc(TIMEFRAME_LABEL[tf])}</button>`;
      }).join('')}</div>
    </div>`;
}

// urgent: true/false, or null when unknown (no chip). guessing: marked as a guess, one tap flips it.
export function urgencyChip(urgent, guessing, prefix) {
  if (urgent == null) return '';
  return `<button type="button" class="chip urgent-chip${guessing ? ' guessed' : ' on'}" data-action="${prefix}-urgent" aria-label="${urgent ? 'Urgent' : 'Not urgent'}${guessing ? ', a guess. Tap to flip' : ''}">⏱ ${urgent ? 'Urgent' : 'Not urgent'}${guessing ? ' <i>guess</i>' : ''}</button>`;
}

// 🌱 good on a low day: on the task sheet (saved at once) and the "Make it a task" step.
export const lowDayChip = (on, prefix) => `<button type="button" class="chip lowday-chip${on ? ' on' : ''}" data-action="${prefix}-lowday" aria-pressed="${on}">🌱 Good on a low day</button>`;
