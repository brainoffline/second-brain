process.env.TZ = 'Europe/London';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inbox } from '../js/views.js';
import { processScreen, taskDetailsSheet, taskDraft, inboxDone, acceptsTap } from '../js/views/process.js';
import { newIdea, editIdea, keepIdea } from '../js/ideas.js';
import { placeOnGrid } from '../js/grid.js';
import { waitOnExternal } from '../js/waiting.js';
import { newProject } from '../js/projects.js';
import { DEFAULT_CONTEXTS } from '../js/contexts.js';

const now = new Date(2026, 11, 5, 10);
const idea = (id, fields = {}, at = now) => newIdea({ text: id, ...fields }, at, id);
const count = (html, re) => (html.match(re) ?? []).length;

test('Inbox shows the count, a Start button and the inbox ideas oldest first', () => {
  const items = [
    idea('second', {}, new Date(2026, 11, 5, 9)),
    idea('first', {}, new Date(2026, 11, 4)),
    keepIdea(idea('kept'), now),
    { id: 'old', kind: 'inbox', text: 'old shape', createdAt: now.toISOString() },
  ];
  const html = inbox(items, new Map());
  assert.match(html, /2 ideas to process/);
  assert.match(html, /data-action="process-start"[^>]*>[\s\S]*Start/);
  assert.ok(html.indexOf('data-id="first"') < html.indexOf('data-id="second"'));
  assert.doesNotMatch(html, /data-id="kept"|data-id="old"/);
});

test('Inbox says one idea, and Inbox zero when empty', () => {
  assert.match(inbox([idea('a')], new Map()), /1 idea to process/);
  const empty = inbox([keepIdea(idea('a'), now)], new Map());
  assert.match(empty, /Inbox zero/);
  assert.doesNotMatch(empty, /process-start/);
});

test('Inbox list falls back to extracted text for an idea with no words', () => {
  const voice = idea('', { media: { type: 'audio', file: 'v.m4a' } });
  const html = inbox([{ ...voice, id: 'v' }], new Map([['v', { transcript: 'buy milk' }]]));
  assert.match(html, /buy milk/);
});

const ctx = (extra = {}) => ({
  position: 2, total: 5, contexts: DEFAULT_CONTEXTS, suggested: [], projects: [], extracted: null, showProjects: false, ...extra,
});

test('Processing shows progress, the idea, extracted text and every choice', () => {
  const html = processScreen(idea('Fix the gate'), ctx({ extracted: { transcript: 'the latch is loose', linkTitle: 'Gate latches', linkSummary: 'How to fit one' } }));
  assert.match(html, /2 of 5/);
  assert.match(html, /Fix the gate/);
  assert.match(html, /the latch is loose/);
  assert.match(html, /Gate latches/);
  assert.match(html, /How to fit one/);
  for (const choice of ['task', 'keep', 'project', 'inspire', 'bin', 'skip']) {
    assert.match(html, new RegExp(`data-action="process-choice" data-choice="${choice}"`));
  }
});

test('Processing marks applied contexts on and suggested ones dashed with a sparkle', () => {
  const withCtx = editIdea(idea('Call Sam'), { contexts: ['phone'] }, now);
  const html = processScreen(withCtx, ctx({ suggested: ['phone', 'errands'] }));
  assert.match(html, /class="chip ctx on"[^>]*data-id="phone"/);
  assert.match(html, /class="chip ctx suggested"[^>]*data-id="errands"[^>]*>✨/);
  assert.match(html, /class="chip ctx"[^>]*data-id="home"/);
});

test('Processing grid shows the idea\'s square as chosen', () => {
  const placed = placeOnGrid(idea('Plan trip'), 'plan', now);
  const html = processScreen(placed, ctx());
  assert.equal(count(html, /data-action="process-grid"/g), 4);
  assert.match(html, /class="sq on"[^>]*data-quadrant="plan"/);
});

test('Processing offers active projects to link only when asked, and shows waiting', () => {
  const p = newProject({ name: 'Garden' }, now, 'p1');
  const linked = editIdea(waitOnExternal(idea('Shed'), "Sam's quote", now), { projectId: 'p1' }, now);
  const closed = processScreen(linked, ctx({ projects: [p] }));
  assert.match(closed, /📁 Garden/);
  assert.doesNotMatch(closed, /data-action="process-project" data-id="p1"/);
  const open = processScreen(linked, ctx({ projects: [p], showProjects: true }));
  assert.match(open, /data-action="process-project" data-id="p1"[^>]*aria-pressed="true"/);
  assert.match(closed, /Sam&#39;s quote/);
});

test('Task draft takes text from the idea, else extracted text, and copies its choices', () => {
  const plain = taskDraft(editIdea(idea('Book MOT'), { contexts: ['phone'], projectId: 'p1', important: true }, now), null);
  assert.equal(plain.text, 'Book MOT');
  assert.deepEqual(plain.contexts, ['phone']);
  assert.equal(plain.projectId, 'p1');
  assert.equal(plain.important, true);
  assert.equal(plain.timeframe, null);
  assert.equal(taskDraft(idea(''), { transcript: 'ring the vet' }).text, 'ring the vet');
  assert.equal(taskDraft(idea(''), { linkTitle: 'Recipe' }).text, 'Recipe');
  assert.equal(taskDraft(idea(''), { description: 'a bike' }).text, 'a bike');
  assert.equal(taskDraft(waitOnExternal(idea('x'), 'parts', now), null).waitingWhat, 'parts');
});

test('Task details need a timeframe before Save, with no timeframe chosen at first', () => {
  const draft = taskDraft(idea('Book MOT'), null);
  const html = taskDetailsSheet(idea('Book MOT'), { draft, contexts: DEFAULT_CONTEXTS, projects: [], now });
  assert.match(html, /data-action="task-save"[^>]*disabled/);
  assert.equal(count(html, /data-action="process-when"/g), 4);
  assert.doesNotMatch(html, /process-when[^>]*aria-pressed="true"/);
  assert.match(html, /value="Book MOT"/);
});

test('Task details show the urgency guess from the timeframe, and drop "guess" once set by hand', () => {
  const draft = { ...taskDraft(idea('Book MOT'), null), timeframe: 'today' };
  const html = taskDetailsSheet(idea('Book MOT'), { draft, contexts: DEFAULT_CONTEXTS, projects: [], now });
  assert.doesNotMatch(html, /data-action="task-save"[^>]*disabled/);
  assert.match(html, /data-timeframe="today"[^>]*aria-pressed="true"/);
  assert.match(html, /data-action="process-urgent"[^>]*>[^<]*Urgent[^<]*<i>guess<\/i>/);
  const someday = taskDetailsSheet(idea('x'), { draft: { ...draft, timeframe: 'someday' }, contexts: [], projects: [], now });
  assert.match(someday, /data-action="process-urgent"[^>]*>[^<]*Not urgent[^<]*<i>guess<\/i>/);
  const byHand = taskDetailsSheet(idea('x'), { draft: { ...draft, urgent: false, urgentByHand: true }, contexts: [], projects: [], now });
  assert.match(byHand, /data-action="process-urgent"[^>]*>[^<]*Not urgent</);
  assert.doesNotMatch(byHand, /<i>guess<\/i>/);
});

test('The end screen celebrates Inbox zero, or says how many were skipped', () => {
  assert.match(inboxDone(0), /Inbox zero!/);
  const left = inboxDone(2);
  assert.match(left, /2 ideas skipped/);
  assert.match(left, /data-action="process-start"/);
  assert.match(left, /data-action="process-close"/);
});

test('A choice tap is ignored until a new card has been on screen for 350 ms', () => {
  assert.equal(acceptsTap(1000, 1000), false);
  assert.equal(acceptsTap(1000, 1349), false);
  assert.equal(acceptsTap(1000, 1350), true);
  assert.equal(acceptsTap(null, 5), true);
});

test('An idea waiting on another item shows that wait and offers no external wait', () => {
  const html = processScreen({ ...idea('Fix fence'), waitingOn: { type: 'item', id: 'x', since: now.toISOString() } }, ctx({ itemWaitLabel: 'Buy posts' }));
  assert.match(html, /⏳ Buy posts/);
  assert.doesNotMatch(html, /data-action="process-wait"/);
});

test('Hostile text is escaped on the processing and task screens', () => {
  const bad = '<img src=x onerror=alert(1)> "quoted" \'single\'';
  const hostile = { ...idea(bad), note: bad };
  const ex = { transcript: bad, linkTitle: bad, linkSummary: bad, description: bad, textInImage: bad };
  const p = processScreen(hostile, ctx({ extracted: ex }));
  const draft = { ...taskDraft(hostile, ex), firstStep: bad, waitingWhat: bad };
  const t = taskDetailsSheet(hostile, { draft, contexts: DEFAULT_CONTEXTS, projects: [], now, extracted: ex });
  for (const html of [p, t]) {
    assert.doesNotMatch(html, /<img src=x/);
    assert.doesNotMatch(html, /value="[^"]*"quoted"/);
    assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt; &quot;quoted&quot; &#39;single&#39;/);
  }
});

test('Processing never turns an unsafe address into a link', () => {
  const bad = { ...idea('Odd'), url: 'javascript:alert(1)' };
  const html = processScreen(bad, ctx());
  assert.doesNotMatch(html, /href="javascript:/i);
  assert.doesNotMatch(html, /<a class="process-url"/);
  assert.match(html, /class="process-url"/, 'still shown, as plain text');
  const good = processScreen({ ...idea('Ok'), url: 'https://example.com/x' }, ctx());
  assert.match(good, /<a class="process-url" href="https:\/\/example.com\/x"/);
});

test('Make it a task: 🌱 toggle follows the draft, off by default', () => {
  const draft = taskDraft(idea('Book MOT'), null);
  assert.equal(draft.lowDay, false);
  const base = { contexts: DEFAULT_CONTEXTS, projects: [], now };
  assert.match(taskDetailsSheet(idea('Book MOT'), { ...base, draft }), /data-action="process-lowday" aria-pressed="false">🌱 Good on a low day</);
  assert.match(taskDetailsSheet(idea('Book MOT'), { ...base, draft: { ...draft, lowDay: true } }), /class="chip lowday-chip on" data-action="process-lowday" aria-pressed="true"/);
});
