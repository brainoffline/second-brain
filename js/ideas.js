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

const ideasWith = (items, status) => items.filter((i) => i.kind === 'idea' && i.status === status);

export function inboxIdeas(items) {
  return ideasWith(items, 'inbox').sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export function keptIdeas(items, { show = 'all', context = null } = {}) {
  return ideasWith(items, 'kept')
    .filter((i) => show === 'all' || (show === 'links' ? Boolean(i.url) : i.media?.type === MEDIA_FOR_SHOW[show]))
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
