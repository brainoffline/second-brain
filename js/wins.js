// Wins: what got done on a local day. Pure logic, no I/O.
import { dayKey } from './checkin.js';
import { isDoneIdea } from './ideas.js';

function kindOf(i) {
  if (i.kind === 'task') return i.state === 'done' ? 'task' : null;
  return isDoneIdea(i) && i.status !== 'discarded' ? 'idea' : null;
}

// [{ item, kind: 'task'|'idea', at }] done on `day` ('YYYY-MM-DD', local), newest first.
// Dropped tasks, binned ideas and check-ins never count.
export function winsOn(items, day) {
  const out = [];
  for (const item of items) {
    const kind = item.doneAt ? kindOf(item) : null;
    if (kind && dayKey(new Date(item.doneAt)) === day) out.push({ item, kind, at: item.doneAt });
  }
  return out.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
}
