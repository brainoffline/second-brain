// Ideas: things captured that may or may not become tasks. Pure logic, no I/O.
import { normalizeUrl } from './model.js';

const EDITABLE = ['text', 'note', 'url', 'contexts', 'urgent', 'important', 'projectId', 'waitingOn'];
const MEDIA_FOR_SHOW = { photos: 'photo', voice: 'audio', drawings: 'drawing' };

export function newIdea({ text = '', media = null, url = null, note = '' }, now, id) {
  const iso = now.toISOString();
  return {
    id, kind: 'idea', status: 'inbox', text, note, url: normalizeUrl(url), media,
    contexts: [], urgent: null, important: null, projectId: null, waitingOn: null,
    createdAt: iso, updatedAt: iso,
  };
}

const withStatus = (idea, status, now) => ({ ...idea, status, updatedAt: now.toISOString() });
export const keepIdea = (idea, now) => withStatus(idea, 'kept', now);
export const binIdea = (idea, now) => withStatus(idea, 'discarded', now);

// A deleted Inspire page goes where binned ideas go: a discarded idea, in the
// shape migration gives one, so nothing is left for migration to redo.
export function binPage(page, now) {
  return {
    ...page, kind: 'idea', status: 'discarded', note: page.note ?? '', url: page.url ?? null,
    contexts: page.contexts ?? [], urgent: null, important: null, projectId: null, waitingOn: null,
    updatedAt: now.toISOString(),
  };
}

export function editIdea(idea, patch, now) {
  const own = Object.fromEntries(EDITABLE.filter((k) => k in patch).map((k) => [k, patch[k]]));
  return { ...idea, ...own, updatedAt: now.toISOString() };
}

// Done ideas stay kept (status 'kept'), with done: true and doneAt, so older
// copies and migration see an ordinary kept idea.
export const isDoneIdea = (i) => i?.kind === 'idea' && i.done === true;
export const markIdeaDone = (idea, now) => ({ ...idea, done: true, doneAt: now.toISOString(), updatedAt: now.toISOString() });
export const markIdeaNotDone = (idea, now) => ({ ...idea, done: false, doneAt: null, updatedAt: now.toISOString() });

// True when the idea has at least one task made from it and every one of them is done or dropped.
export function ideaReadyToBeDone(idea, items) {
  if (isDoneIdea(idea)) return false;
  const made = items.filter((i) => i.kind === 'task' && i.sourceIdeaId === idea.id);
  return made.length > 0 && made.every((t) => t.state === 'done' || t.state === 'dropped');
}

const ideasWith = (items, status) => items.filter((i) => i.kind === 'idea' && i.status === status);

export function inboxIdeas(items) {
  return ideasWith(items, 'inbox').filter((i) => !isDoneIdea(i)).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

// show: 'all' (done ones too), 'done' (only those), or a kind: 'links', 'photos', 'voice', 'drawings'.
export function keptIdeas(items, { show = 'all', context = null } = {}) {
  const shows = (i) => {
    if (show === 'all') return true;
    if (show === 'done') return isDoneIdea(i);
    return show === 'links' ? Boolean(i.url) : i.media?.type === MEDIA_FOR_SHOW[show];
  };
  return ideasWith(items, 'kept')
    .filter(shows)
    .filter((i) => !context || (i.contexts ?? []).includes(context))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function ideaKindLabel(idea) {
  if (idea.url) return 'Link';
  switch (idea.media?.type) {
    case 'photo': return 'Photo';
    case 'audio': return 'Voice note';
    case 'drawing': return 'Drawing';
    default: return 'Idea';
  }
}
