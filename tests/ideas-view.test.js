process.env.TZ = 'Europe/London';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ideasScreen, ideaSheet, safeHref } from '../js/views/ideas.js';
import { newIdea, keepIdea, editIdea, binIdea } from '../js/ideas.js';
import { placeOnGrid } from '../js/grid.js';
import { waitOnExternal } from '../js/waiting.js';
import { newProject } from '../js/projects.js';
import { DEFAULT_CONTEXTS } from '../js/contexts.js';

const now = new Date(2026, 11, 5, 10);
const kept = (id, fields = {}, at = now) => keepIdea(newIdea({ text: id, ...fields }, at, id), at);
const ids = (html) => [...html.matchAll(/data-action="idea-open" data-id="([^"]+)"/g)].map((m) => m[1]);
const opts = (extra = {}) => ({ contexts: DEFAULT_CONTEXTS, extracted: new Map(), ...extra });
const sheetCtx = (extra = {}) => ({ items: [], contexts: DEFAULT_CONTEXTS, projects: [], now, extracted: null, ...extra });

const photo = { type: 'photo', file: 'p.jpg' };
const voice = { type: 'audio', file: 'v.m4a' };
const drawing = { type: 'drawing', file: 'd.png', ink: 'd.ink.json' };

test('only http and https addresses become links', () => {
  assert.equal(safeHref('https://a.io/x'), 'https://a.io/x');
  assert.equal(safeHref('http://a.io/'), 'http://a.io/');
  for (const bad of ['javascript:alert(1)', 'JAVASCRIPT:alert(1)', 'data:text/html,hi', ' javascript:x', 'mailto:a@b.c', '', null, 'a.io']) {
    assert.equal(safeHref(bad), '', String(bad));
  }
});

test('the library lists kept ideas newest first, with All / Links / Photos / Voice / Drawings filters', () => {
  const items = [
    kept('text', {}, new Date(2026, 11, 1)),
    kept('link', { url: 'https://a.io/' }, new Date(2026, 11, 2)),
    kept('photo', { media: photo }, new Date(2026, 11, 3)),
    kept('voice', { media: voice }, new Date(2026, 11, 4)),
    kept('drawing', { media: drawing }, new Date(2026, 11, 5)),
    newIdea({ text: 'in inbox' }, now, 'inbox'),
    binIdea(kept('binned'), now),
  ];
  const all = ideasScreen(items, opts());
  assert.deepEqual(ids(all), ['drawing', 'voice', 'photo', 'link', 'text']);
  assert.deepEqual(ids(ideasScreen(items, opts({ show: 'links' }))), ['link']);
  assert.deepEqual(ids(ideasScreen(items, opts({ show: 'photos' }))), ['photo']);
  assert.deepEqual(ids(ideasScreen(items, opts({ show: 'voice' }))), ['voice']);
  assert.deepEqual(ids(ideasScreen(items, opts({ show: 'drawings' }))), ['drawing']);
  for (const [show, label] of [['all', 'All'], ['links', 'Links'], ['photos', 'Photos'], ['voice', 'Voice'], ['drawings', 'Drawings']]) {
    assert.match(all, new RegExp(`data-action="ideas-show" data-show="${show}"[^>]*>${label}<`));
  }
  assert.match(all, /data-show="all" aria-pressed="true"/);
  assert.match(ideasScreen(items, opts({ show: 'voice' })), /data-show="voice" aria-pressed="true"/);
});

test('the context filter shows emoji chips and narrows the list', () => {
  const items = [kept('home', { }), editIdea(kept('work'), { contexts: ['work'] }, now)];
  const html = ideasScreen(items, opts({ context: 'work' }));
  assert.deepEqual(ids(html), ['work']);
  assert.match(html, /data-action="ideas-context" data-context="work" aria-pressed="true"/);
  assert.match(html, /data-action="ideas-context" data-context="" aria-pressed="false"/);
});

test('empty library and empty filter say so', () => {
  assert.match(ideasScreen([], opts()), /Keep an idea/);
  assert.match(ideasScreen([kept('a')], opts({ show: 'photos' })), /Nothing here/);
});

test('a link row has a letter badge, the extracted title, the domain and the summary', () => {
  const link = kept('', { url: 'https://www.example.com/page' });
  const extracted = new Map([[link.id, { linkTitle: 'A great page', linkSummary: 'All about pages.' }]]);
  const html = ideasScreen([link], opts({ extracted }));
  assert.match(html, /class="site-badge"[^>]*>E</);
  assert.match(html, /<a class="row-title idea-link" href="https:\/\/www.example.com\/page" target="_blank" rel="noopener noreferrer">A great page<\/a>/);
  assert.match(html, /example\.com</);
  assert.match(html, /class="row-sub idea-summary">All about pages\./);
});

test('a link row without an extracted title uses the idea text, then the domain', () => {
  const named = kept('My link', { url: 'https://a.io/' });
  assert.match(ideasScreen([named], opts()), /idea-link"[^>]*>My link<\/a>/);
  const bare = { ...kept('x', { url: 'https://a.io/' }), text: '' };
  assert.match(ideasScreen([bare], opts()), /idea-link"[^>]*>a\.io<\/a>/);
  assert.doesNotMatch(ideasScreen([bare], opts()), /idea-summary/);
});

test('a link with an unsafe scheme is shown as text, never as a link', () => {
  const bad = { ...kept('Bad'), url: 'javascript:alert(1)' };
  const html = ideasScreen([bad], opts());
  assert.doesNotMatch(html, /href=/);
  assert.doesNotMatch(html, /javascript:/);
  assert.match(html, /Bad/);
});

test('photo and drawing rows show a small thumbnail; voice shows 🎙 and the transcript', () => {
  const p = kept('', { media: photo });
  const d = kept('Sketch', { media: drawing });
  const v = kept('', { media: voice });
  const extracted = new Map([[v.id, { transcript: 'remember to call the garage about the car' }]]);
  const html = ideasScreen([p, d, v], opts({ extracted }));
  assert.match(html, /<img class="idea-thumb" alt="" data-media="p\.jpg">/);
  assert.match(html, /<img class="idea-thumb" alt="" data-media="d\.png">/);
  assert.match(html, /🎙[\s\S]*remember to call the garage/);
  const quiet = ideasScreen([kept('', { media: voice })], opts());
  assert.match(quiet, /🎙[\s\S]*Voice note/);
});

test('a plain idea row shows its text', () => {
  assert.match(ideasScreen([kept('Buy a kite')], opts()), /row-title">Buy a kite</);
});

test('rows and the sheet escape text, titles, summaries and notes', () => {
  const bad = '<img src=x onerror=alert(1)>';
  const link = { ...kept(bad, { url: 'https://a.io/' }), note: bad };
  const v = kept(bad, { media: voice });
  const extracted = new Map([[link.id, { linkTitle: bad, linkSummary: bad, description: bad }], [v.id, { transcript: bad }]]);
  const html = ideasScreen([link, v], opts({ extracted }));
  assert.doesNotMatch(html, /<img src=x/);
  const s = ideaSheet(link, sheetCtx({ extracted: extracted.get(link.id) }));
  assert.doesNotMatch(s, /<img src=x/);
  assert.match(s, /&lt;img src=x/);
});

test('the idea sheet has editable text and note, chips, and Make a task / Bin', () => {
  const project = newProject({ name: 'Garden', emoji: '🌱' }, now, 'p1');
  let idea = editIdea(kept('Plant bulbs'), { note: 'before frost', contexts: ['home'], projectId: 'p1' }, now);
  idea = placeOnGrid(idea, 'plan', now);
  const html = ideaSheet(idea, sheetCtx({ projects: [project], extracted: { suggestedContexts: ['phone', 'home'] } }));
  assert.match(html, /data-form="idea-sheet" data-id="Plant bulbs"/);
  assert.match(html, /<textarea name="text"[^>]*>Plant bulbs<\/textarea>/);
  assert.match(html, /<textarea name="note"[^>]*>before frost<\/textarea>/);
  assert.match(html, /data-action="idea-ctx" data-id="home" aria-pressed="true"/);
  assert.match(html, /chip ctx suggested" data-action="idea-ctx" data-id="phone"/);
  assert.match(html, /class="sq on" data-action="idea-grid" data-quadrant="plan"/);
  assert.match(html, /data-action="idea-projects"[^>]*>🌱 Garden/);
  assert.match(html, /data-action="idea-wait"/);
  assert.match(html, /data-action="idea-task"/);
  assert.match(html, /data-action="idea-bin"/);
});

test('the sheet keeps drawings editable and shows link and Mac text read-only', () => {
  const d = kept('', { media: drawing });
  assert.match(ideaSheet(d, sheetCtx()), /data-action="drawing-edit" data-id="/);
  const link = kept('x', { url: 'https://a.io/' });
  const html = ideaSheet(link, sheetCtx({ extracted: { linkTitle: 'Title', linkSummary: 'Summary' } }));
  assert.match(html, /href="https:\/\/a\.io\/" target="_blank" rel="noopener noreferrer"/);
  assert.match(html, /From the Mac[\s\S]*Summary/);
  assert.doesNotMatch(ideaSheet(link, sheetCtx()), /From the Mac/);
});

test('the sheet shows an external wait as an on chip that stops waiting', () => {
  const idea = waitOnExternal(kept('a'), 'Sam', now);
  const html = ideaSheet(idea, sheetCtx({ items: [idea] }));
  assert.match(html, /chip on" data-action="idea-wait"[^>]*>⏳ Sam/);
});
