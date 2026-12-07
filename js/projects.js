// Projects: named outcomes that group tasks and ideas. Pure logic, no I/O.
import { isWaiting } from './waiting.js';

const EDITABLE = ['name', 'emoji', 'goal', 'status'];

export function newProject({ name, emoji = '📁', goal = '' }, now, id) {
  const iso = now.toISOString();
  return { id, kind: 'project', name, emoji, goal, status: 'active', createdAt: iso, updatedAt: iso };
}

export function editProject(project, patch, now) {
  const own = Object.fromEntries(EDITABLE.filter((k) => k in patch).map((k) => [k, patch[k]]));
  const next = { ...project, ...own, updatedAt: now.toISOString() };
  // When it was finished: set on reaching done, cleared on leaving it.
  if (next.status === 'done' && project.status !== 'done') next.doneAt = now.toISOString();
  if (next.status !== 'done' && project.status === 'done') next.doneAt = null;
  return next;
}

export const projectTasks = (project, items) =>
  items.filter((i) => i.kind === 'task' && i.projectId === project.id);

export function projectProgress(project, items) {
  const counted = projectTasks(project, items).filter((t) => t.state !== 'dropped');
  const done = counted.filter((t) => t.state === 'done').length;
  const total = counted.length;
  return { done, total, ratio: total ? done / total : 0 };
}

export function projectGroups(project, items, now) {
  const groups = { waiting: [], today: [], week: [], month: [], someday: [], done: [] };
  for (const t of projectTasks(project, items)) {
    if (t.state === 'done') groups.done.push(t);
    else if (t.state === 'open') (isWaiting(t, items) ? groups.waiting : groups[t.timeframe]).push(t);
  }
  return groups;
}

export function linkedIdeas(project, items) {
  const sourceIds = new Set(projectTasks(project, items).map((t) => t.sourceIdeaId).filter(Boolean));
  return items.filter(
    (i) => i.kind === 'idea' && i.status !== 'discarded' && (i.projectId === project.id || sourceIds.has(i.id)),
  );
}

export const needsNextStep = (project, items) =>
  project.status === 'active' && !projectTasks(project, items).some((t) => t.state === 'open');

export const activeProjects = (items) =>
  items.filter((i) => i.kind === 'project' && i.status === 'active').sort((a, b) => (a.name ?? '').localeCompare(b.name ?? ''));

export const projectJustFinished = (prev, next) => prev.status !== 'done' && next.status === 'done';
