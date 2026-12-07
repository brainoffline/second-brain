// Projects: the strip on the Tasks tab, the project page and the project sheet.
// Pure: state in, markup out. Events are wired in main.js through data-action.

import { esc, ideaText } from '../views.js';
import { TIMEFRAMES, TIMEFRAME_LABEL } from '../tasks.js';
import { ideaKindLabel } from '../ideas.js';
import { activeProjects, projectProgress, projectGroups, linkedIdeas, needsNextStep } from '../projects.js';
import { taskRow } from './tasks.js';
import { whenChips } from './task-fields.js';
import { projectWins, hasBiggest, winFrom } from '../menu.js';
import { promoteButton } from './menu.js';

const STATUS_LABEL = { active: 'Active', someday: 'Someday', done: 'Done' };
const tasksText = ({ done, total }) => (total ? `${done} of ${total} task${total === 1 ? '' : 's'}` : 'No tasks yet');
const percent = ({ ratio }) => Math.round(ratio * 100);

// The chips at the top of Tasks: active projects, then "New project".
export function projectStrip(items) {
  const chips = activeProjects(items).map((p) => {
    const progress = projectProgress(p, items);
    return `
    <button type="button" class="pchip" data-action="project-open" data-id="${esc(p.id)}">
      <span class="pchip-top"><span aria-hidden="true">${esc(p.emoji)}</span><span class="pchip-name">${esc(p.name)}</span></span>
      <span class="pbar" aria-hidden="true"><b style="width:${percent(progress)}%"></b></span>
      <span class="sr-only">${esc(tasksText(progress))}</span>
    </button>`;
  });
  chips.push('<button type="button" class="pchip pchip-new" data-action="project-new">+ New project</button>');
  return `<div class="pstrip" role="group" aria-label="Projects">${chips.join('')}</div>`;
}

function group(label, list, items, now, contexts) {
  if (!list.length) return '';
  return `
  <section class="tf-group">
    <h2>${esc(label)} <span class="count">${list.length}</span></h2>
    <ul class="list">${list.map((t) => taskRow(t, items, now, contexts)).join('')}</ul>
  </section>`;
}

function doneRow(task) {
  return `
  <li class="row task done-row" data-id="${esc(task.id)}">
    <span class="row-main static"><span class="row-title">${esc(task.text)}</span></span>
  </li>`;
}

function doneSection(list, open) {
  if (!list.length) return '';
  return `
  <section class="tf-group project-done">
    <button type="button" class="link done-toggle" data-action="project-done-toggle" aria-expanded="${open}">Done (${list.length}) ${open ? '▾' : '▸'}</button>
    ${open ? `<ul class="list">${list.map(doneRow).join('')}</ul>` : ''}
  </section>`;
}

function ideasSection(project, items, extracted) {
  const linked = linkedIdeas(project, items);
  if (!linked.length) return '';
  return `
  <section class="project-ideas">
    <h2>Ideas <span class="count">${linked.length}</span></h2>
    <ul class="list">${linked.map((idea) => `
      <li class="row">
        <button type="button" class="row-main" data-action="idea-open" data-id="${esc(idea.id)}">
          <span class="row-title"><span class="card-label">${esc(ideaKindLabel(idea))}</span> ${esc(ideaText(idea, extracted?.get(idea.id)) || 'Untitled idea')}</span>
        </button>
      </li>`).join('')}
    </ul>
  </section>`;
}

// opts: { contexts, extracted, doneOpen }
export function projectPage(project, items, now, { contexts = [], extracted = null, doneOpen = false } = {}) {
  const progress = projectProgress(project, items);
  const g = projectGroups(project, items, now);
  const needs = needsNextStep(project, items);
  return `
  <div class="project-page" data-id="${esc(project.id)}">
    <div class="process-top">
      <h1 class="process-heading project-title"><span aria-hidden="true">${esc(project.emoji)}</span> ${esc(project.name)}</h1>
      <button type="button" class="btn" data-action="project-edit" data-id="${esc(project.id)}">Edit</button>
      <button type="button" class="process-x" data-action="close" aria-label="Close project">✕</button>
    </div>
    <span class="chip status-chip status-${esc(project.status)}">${esc(STATUS_LABEL[project.status] ?? project.status)}</span>
    ${project.goal ? `<p class="project-goal">${esc(project.goal)}</p>` : ''}
    ${project.status === 'done' || projectWins(items, project.id).length || hasBiggest(items) ? `<div class="actions project-wins">
      ${project.status === 'done' ? promoteButton(winFrom(items, 'project', project.id), { kind: 'project', id: project.id }) : ''}
      ${projectWins(items, project.id).length || hasBiggest(items) ? `<button type="button" class="link" data-action="win-read" data-id="${esc(project.id)}">Read my wins for this</button>` : ''}
    </div>` : ''}
    <div class="project-progress">
      <div class="pbar big" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${percent(progress)}" aria-label="Progress"><b style="width:${percent(progress)}%"></b></div>
      <div class="project-progress-text">${esc(tasksText(progress))}</div>
    </div>
    ${needs ? `
    <section class="card next-step">
      <div class="card-title">What's the next step?</div>
      <p class="card-sub">Nothing is open in this project. Add one small task to keep it moving.</p>
      <div class="actions"><button type="button" class="btn btn-strong" data-action="project-add-task" data-id="${esc(project.id)}">Add a task</button></div>
    </section>` : ''}
    ${group('Waiting', g.waiting, items, now, contexts)}
    ${TIMEFRAMES.map((tf) => group(TIMEFRAME_LABEL[tf], g[tf], items, now, contexts)).join('')}
    ${doneSection(g.done, doneOpen)}
    ${ideasSection(project, items, extracted)}
    ${needs ? '' : `<div class="actions"><button type="button" class="btn" data-action="project-add-task" data-id="${esc(project.id)}">+ Add a task</button></div>`}
  </div>`;
}

// project: an existing project, or null for a new one.
export function projectSheet(project) {
  const p = project ?? { name: '', emoji: '📁', goal: '', status: 'active' };
  return `
  <form class="sheet-body project-sheet" data-form="project-sheet" data-id="${esc(project?.id ?? '')}" novalidate>
    <h2>${project ? 'Edit project' : 'New project'}</h2>
    <label class="field"><span class="field-label">Name</span>
      <input name="name" value="${esc(p.name)}" autocomplete="off" placeholder="What is it called?"></label>
    <label class="field"><span class="field-label">Emoji</span>
      <input name="emoji" class="ctx-emoji" value="${esc(p.emoji)}" autocomplete="off" maxlength="16"></label>
    <label class="field"><span class="field-label">What done looks like (optional)</span>
      <textarea name="goal" rows="3" placeholder="Describe the finished result">${esc(p.goal)}</textarea></label>
    <div class="field"><span class="field-label">Status</span>
      <div class="chips" role="radiogroup" aria-label="Status">${Object.entries(STATUS_LABEL).map(([id, label]) => `
        <label class="chip-radio"><input type="radio" name="status" value="${id}"${p.status === id ? ' checked' : ''}><span class="tag chip">${esc(label)}</span></label>`).join('')}
      </div>
    </div>
    <div class="actions">
      <button type="submit" class="btn btn-strong">Save</button>
      <button type="button" class="btn btn-quiet" data-action="project-sheet-cancel">Cancel</button>
    </div>
  </form>`;
}

// A new task for a project; draft: { text, firstStep, timeframe }. The timeframe is required.
export function projectTaskSheet(project, draft) {
  return `
  <form class="sheet-body project-task-sheet" data-form="project-task" data-id="${esc(project.id)}" novalidate>
    <h2>New task</h2>
    <p class="muted">in <span aria-hidden="true">${esc(project.emoji)}</span> ${esc(project.name)}</p>
    <label class="field"><span class="field-label">Task</span>
      <input name="text" value="${esc(draft.text)}" autocomplete="off" placeholder="What will you do?"></label>
    <label class="field"><span class="field-label">Smallest first step (optional)</span>
      <input name="firstStep" value="${esc(draft.firstStep)}" autocomplete="off" placeholder="Just the first bit"></label>
    ${whenChips(draft.timeframe, 'ptask')}
    <div class="actions">
      <button type="submit" class="btn btn-strong"${draft.timeframe ? '' : ' disabled'}>${draft.timeframe ? 'Add task' : 'Pick When? to add'}</button>
      <button type="button" class="btn btn-quiet" data-action="project-sheet-cancel">Cancel</button>
    </div>
  </form>`;
}
