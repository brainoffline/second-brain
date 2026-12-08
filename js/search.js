// Search: one folded string per item, every query word must appear. Pure logic, no I/O.
import { esc } from './views.js';
import { contextById } from './contexts.js';
import { quadrantOf } from './grid.js';
import { isWaiting } from './waiting.js';
import { localDay } from './model.js';
import { isEmpty, hasVoice } from './checkin.js';
import { isBank, isEmptyBank } from './bank.js';
import { isSetback, isEmptySetback, isSystem, currentVersion } from './stop.js';
import { isWin } from './menu.js';

export const GROUPS = ['idea', 'link', 'task', 'project', 'inspiration', 'checkin', 'bank', 'setback', 'system', 'win'];

export const fold = (text) => String(text ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

const words = (query) => [...new Set(fold(query).split(/\s+/).filter(Boolean))];

const EXTRACTED = ['linkTitle', 'linkSummary', 'transcript', 'description', 'textInImage'];
const extractedText = (ex) => (ex ? EXTRACTED.map((k) => ex[k]) : []);

// ctx: { extracted: Map id -> record, contexts, projectsById: Map, itemsById: Map }.
export function searchText(item, ctx) {
  const { extracted, contexts = [], projectsById, itemsById } = ctx;
  const parts = [item.text, item.note, item.firstStep, item.url, item.body, item.name, item.goal];
  if (item.kind === 'checkin' || item.kind === 'mood') parts.push(item.notes, item.dietNote);
  if (item.kind === 'bank') parts.push(item.effort, item.progress, ...(item.success ?? []).map((s) => s.text));
  // A setback's story is never indexed: old stories must not resurface.
  if (item.kind === 'setback') {
    parts.push(item.facts, item.obstacleNote, item.friend);
    const sys = item.systemId && itemsById?.get(item.systemId);
    if (isSystem(sys)) parts.push(currentVersion(sys).text);
  }
  if (item.kind === 'win') parts.push(item.note);
  if (item.kind === 'system') parts.push(...(item.versions ?? []).flatMap((v) => [v.text, v.learned]));
  // A mood's transcript counts only while its voice note is still attached.
  const own = extracted?.get(item.id);
  if (item.kind !== 'mood' || hasVoice(item)) parts.push(...extractedText(own));
  if (item.sourceIdeaId) {
    const source = itemsById?.get(item.sourceIdeaId);
    if (source) parts.push(source.text, source.note, source.url);
    parts.push(...extractedText(extracted?.get(item.sourceIdeaId)));
  }
  for (const id of item.contexts ?? []) {
    const c = contextById(contexts, id);
    if (c) parts.push(c.emoji, c.name);
  }
  const project = item.projectId && projectsById?.get(item.projectId);
  if (project) parts.push(project.name, project.goal);
  const w = item.waitingOn;
  if (w?.type === 'external') parts.push(w.what);
  else if (w?.type === 'item') parts.push(itemsById?.get(w.id)?.text);
  return parts.filter(Boolean).join('\n');
}

export function buildIndex(items, ctx) {
  return new Map(items.map((item) => [item.id, fold(searchText(item, ctx))]));
}

// Which result group an item belongs to, or null when search leaves it out.
function groupOf(item) {
  switch (item.kind) {
    case 'idea': return item.status === 'discarded' ? null : item.url ? 'link' : 'idea';
    case 'task': return item.state === 'dropped' ? null : 'task';
    case 'project': return 'project';
    case 'inspiration': return 'inspiration';
    // Moods and old check-ins are one group; one with nothing answered is hidden.
    case 'checkin': case 'mood': return isEmpty(item) ? null : 'checkin';
    case 'bank': return isBank(item) && !isEmptyBank(item) ? 'bank' : null;
    case 'setback': return isSetback(item) && !isEmptySetback(item) ? 'setback' : null;
    case 'system': return isSystem(item) ? 'system' : null;
    case 'win': return isWin(item) ? 'win' : null;
    default: return null;
  }
}

const hasFilter = (f) => Object.values(f).some((v) => v != null && v !== '' && v !== false);

// filters: { kind, context, projectId, quadrant, timeframe, waiting, from, to } — from/to are local 'YYYY-MM-DD', inclusive.
function passes(item, group, f, items) {
  if (f.kind && f.kind !== group) return false;
  if (f.context && !(item.contexts ?? []).includes(f.context)) return false;
  if (f.projectId && item.projectId !== f.projectId) return false;
  if (f.quadrant && quadrantOf(item) !== f.quadrant) return false;
  if (f.timeframe && item.timeframe !== f.timeframe) return false;
  if (f.waiting && !isWaiting(item, items)) return false;
  if (f.from || f.to) {
    const on = group === 'checkin' ? item.day : localDay(new Date(item.createdAt));
    if ((f.from && on < f.from) || (f.to && on > f.to)) return false;
  }
  return true;
}

export function search(index, items, query, filters = {}) {
  const out = Object.fromEntries(GROUPS.map((g) => [g, []]));
  const want = words(query);
  if (!want.length && !hasFilter(filters)) return out;
  for (const item of items) {
    const group = groupOf(item);
    if (!group) continue;
    // Setbacks only ever turn up for words they contain: never listed, never totalled.
    if (group === 'setback' && !want.length) continue;
    const text = index.get(item.id);
    if (text === undefined || !want.every((w) => text.includes(w))) continue;
    if (passes(item, group, filters, items)) out[group].push(item);
  }
  const newest = (a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0);
  for (const g of GROUPS) out[g].sort(newest);
  return out;
}

// Escaped text with <mark> around every place a query word appears, ignoring case and accents.
export function highlight(text, query) {
  const source = String(text ?? '');
  const want = words(query);
  if (!want.length) return esc(source);
  // Fold one character at a time, remembering where each folded unit came from.
  const chars = [...source];
  let folded = '';
  const from = []; // folded index -> [start, end) in source
  let at = 0;
  for (const ch of chars) {
    const f = fold(ch);
    for (let k = 0; k < f.length; k++) from.push([at, at + ch.length]);
    folded += f;
    at += ch.length;
  }
  const marks = new Array(source.length).fill(false);
  for (const w of want) {
    for (let i = folded.indexOf(w); i !== -1; i = folded.indexOf(w, i + 1)) {
      let end = from[i + w.length - 1][1];
      while (end < source.length && !fold(source[end])) end++; // trailing accents belong to the match
      for (let k = from[i][0]; k < end; k++) marks[k] = true;
    }
  }
  let html = '';
  for (let i = 0; i < source.length;) {
    let j = i;
    while (j < source.length && marks[j] === marks[i]) j++;
    const part = esc(source.slice(i, j));
    html += marks[i] ? `<mark>${part}</mark>` : part;
    i = j;
  }
  return html;
}
