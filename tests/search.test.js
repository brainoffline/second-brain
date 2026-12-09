process.env.TZ = 'Europe/London';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fold, searchText, buildIndex, search, highlight } from '../js/search.js';
import { newIdea, keepIdea, binIdea } from '../js/ideas.js';
import { newTask, dropTask, completeTask } from '../js/tasks.js';
import { newProject } from '../js/projects.js';
import { newPage } from '../js/model.js';
import { waitOnExternal, waitOnItem } from '../js/waiting.js';
import { placeOnGrid } from '../js/grid.js';
import { DEFAULT_CONTEXTS } from '../js/contexts.js';

const now = new Date(2026, 11, 5, 10);
const day = (d) => new Date(2026, 11, d, 10);
function idea(id, { contexts = [], projectId = null, ...fields } = {}, at = now) {
  return { ...keepIdea(newIdea({ text: id, ...fields }, at, id), at), contexts, projectId };
}
const task = (id, fields = {}, at = now) => newTask({ text: id, timeframe: 'week', ...fields }, at, id);

function ctxFor(items, extracted = new Map()) {
  return {
    extracted,
    contexts: DEFAULT_CONTEXTS,
    projectsById: new Map(items.filter((i) => i.kind === 'project').map((p) => [p.id, p])),
    itemsById: new Map(items.map((i) => [i.id, i])),
  };
}

function run(items, query, filters = {}, extracted = new Map()) {
  return search(buildIndex(items, ctxFor(items, extracted)), items, query, filters);
}

const ids = (result) => Object.fromEntries(Object.entries(result).filter(([, l]) => l.length).map(([k, l]) => [k, l.map((i) => i.id)]));

test('fold lower-cases and strips accents', () => {
  assert.equal(fold('Café CRÈME naïve'), 'cafe creme naive');
});

test('all words must match', () => {
  const items = [idea('blue paint for the shed'), idea('blue sky'), idea('shed roof')];
  assert.deepEqual(ids(run(items, 'shed blue')), { idea: ['blue paint for the shed'] });
});

test('accents fold: cafe finds Café', () => {
  const items = [idea('Café on the corner'), idea('tea')];
  assert.deepEqual(ids(run(items, 'cafe')), { idea: ['Café on the corner'] });
  assert.deepEqual(ids(run(items, 'CAFÉ')), { idea: ['Café on the corner'] });
});

test('emoji contexts are searchable by name', () => {
  const items = [task('ring the bank', { contexts: ['phone'] }), task('buy milk', { contexts: ['errands'] })];
  assert.deepEqual(ids(run(items, 'phone')), { task: ['ring the bank'] });
});

test("finds a task through its source idea's transcript", () => {
  const voice = idea('v1', { text: '', media: { type: 'audio', file: 'v.m4a' } });
  const items = [voice, task('t1', { text: 'Sort it out', sourceIdeaId: 'v1' })];
  const extracted = new Map([['v1', { transcript: 'the boiler makes a knocking noise' }]]);
  const found = run(items, 'boiler knocking', {}, extracted);
  assert.deepEqual(ids(found), { idea: ['v1'], task: ['t1'] });
});

test('finds items by what they wait on', () => {
  const other = task('quote from the plumber');
  const items = [
    waitOnExternal(task('fix sink'), 'parts from Screwfix', now),
    waitOnItem(idea('new bathroom'), other.id, [other], now),
    other,
    task('unrelated'),
  ];
  assert.deepEqual(ids(run(items, 'screwfix')), { task: ['fix sink'] });
  assert.deepEqual(ids(run(items, 'plumber')), { idea: ['new bathroom'], task: ['quote from the plumber'] });
});

test('link title and summary are searchable', () => {
  const link = idea('l1', { text: '', url: 'https://example.com/a' });
  const extracted = new Map([['l1', { linkTitle: 'Sourdough starter guide', linkSummary: 'How to feed a levain daily' }]]);
  const items = [link, idea('bread')];
  assert.deepEqual(ids(run(items, 'sourdough', {}, extracted)), { link: ['l1'] });
  assert.deepEqual(ids(run(items, 'levain', {}, extracted)), { link: ['l1'] });
  assert.deepEqual(ids(run(items, 'example.com', {}, extracted)), { link: ['l1'] });
});

test('photo text, descriptions, notes, first steps, pages and projects are searchable', () => {
  const photo = idea('p1', { text: '', media: { type: 'photo', file: 'p.jpg' } });
  const proj = newProject({ name: 'Garden', emoji: '🌻', goal: 'Raised beds built' }, now, 'proj');
  const items = [
    photo,
    idea('n1', { note: 'ask about compost' }),
    task('t1', { firstStep: 'measure the wall', projectId: 'proj' }),
    newPage({ title: 'Quotes', body: 'Stay hungry' }, now, 'pg'),
    proj,
  ];
  const extracted = new Map([['p1', { description: 'A red bicycle', textInImage: 'SALE 50%' }]]);
  assert.deepEqual(ids(run(items, 'bicycle', {}, extracted)), { idea: ['p1'] });
  assert.deepEqual(ids(run(items, 'sale', {}, extracted)), { idea: ['p1'] });
  assert.deepEqual(ids(run(items, 'compost')), { idea: ['n1'] });
  assert.deepEqual(ids(run(items, 'wall')), { task: ['t1'] });
  assert.deepEqual(ids(run(items, 'hungry')), { inspiration: ['pg'] });
  assert.deepEqual(ids(run(items, 'raised beds')), { task: ['t1'], project: ['proj'] });
});

test('binned ideas and dropped tasks are left out; done tasks stay findable', () => {
  const items = [binIdea(idea('paint a'), now), dropTask(task('paint b'), now), completeTask(task('paint c'), now)];
  assert.deepEqual(ids(run(items, 'paint')), { task: ['paint c'] });
});

test('results are newest first', () => {
  const items = [idea('note one', {}, day(1)), idea('note three', {}, day(3)), idea('note two', {}, day(2))];
  assert.deepEqual(ids(run(items, 'note')), { idea: ['note three', 'note two', 'note one'] });
});

test('filters combine', () => {
  const items = [
    placeOnGrid(task('call a', { contexts: ['phone'], projectId: 'p', timeframe: 'today' }, day(2)), 'do', now),
    task('call b', { contexts: ['phone'], projectId: 'p', timeframe: 'week' }, day(2)),
    task('call c', { contexts: ['computer'], projectId: 'p', timeframe: 'today' }, day(2)),
    task('call d', { contexts: ['phone'], timeframe: 'today' }, day(2)),
    waitOnExternal(task('call e', { contexts: ['phone'], projectId: 'p', timeframe: 'today' }, day(4)), 'Sam', now),
    idea('call f', { contexts: ['phone'], projectId: 'p' }, day(2)),
  ];
  assert.deepEqual(ids(run(items, 'call', { kind: 'task', context: 'phone', projectId: 'p', timeframe: 'today' })), { task: ['call e', 'call a'] });
  assert.deepEqual(ids(run(items, 'call', { context: 'phone', projectId: 'p', quadrant: 'do' })), { task: ['call a'] });
  assert.deepEqual(ids(run(items, 'call', { waiting: true })), { task: ['call e'] });
  assert.deepEqual(ids(run(items, 'call', { context: 'phone', from: '2026-12-03', to: '2026-12-05' })), { task: ['call e'] });
  assert.deepEqual(ids(run(items, 'call', { context: 'phone', to: '2026-12-02' })), { idea: ['call f'], task: ['call a', 'call b', 'call d'] });
});

test('filters alone list matches; no query and no filters finds nothing', () => {
  const items = [task('a', { contexts: ['phone'] }), task('b')];
  assert.deepEqual(ids(run(items, '', { context: 'phone' })), { task: ['a'] });
  assert.deepEqual(ids(run(items, '   ')), {});
});

test('a link is an idea with a url; other ideas are ideas', () => {
  const items = [idea('x site', { url: 'https://x.io/' }), newIdea({ text: 'x inbox' }, now, 'inb')];
  assert.deepEqual(ids(run(items, 'x')), { idea: ['inb'], link: ['x site'] });
  assert.deepEqual(ids(run(items, 'x', { kind: 'link' })), { link: ['x site'] });
});

test('searchText gathers the words for one item', () => {
  const items = [task('t', { text: 'Book MOT', contexts: ['phone'] })];
  const text = searchText(items[0], ctxFor(items));
  assert.match(text, /Book MOT/);
  assert.match(text, /Phone/);
});

test('highlight escapes HTML', () => {
  assert.equal(highlight('<b>Café</b> & cafe', 'cafe'), '&lt;b&gt;<mark>Café</mark>&lt;/b&gt; &amp; <mark>cafe</mark>');
  assert.equal(highlight('<script>', ''), '&lt;script&gt;');
  assert.equal(highlight('Blue shed', 'shed blue'), '<mark>Blue</mark> <mark>shed</mark>');
});

test('20 000 items search in under 150 ms', () => {
  const words = ['garden', 'boiler', 'invoice', 'holiday', 'paint', 'phone', 'shed', 'book', 'café', 'quote'];
  const items = [];
  const extracted = new Map();
  for (let n = 0; n < 20000; n++) {
    const at = new Date(2026, 0, 1 + (n % 330), 10);
    const text = `${words[n % 10]} ${words[(n * 7) % 10]} item number ${n}`;
    const item = n % 2 ? task(`t${n}`, { text, contexts: ['phone'] }, at) : idea(`i${n}`, { text, contexts: ['phone'], note: 'some longer note text '.repeat(4) }, at);
    items.push(item);
    if (n % 5 === 0) extracted.set(item.id, { transcript: 'a fairly long transcript of a voice note '.repeat(10) });
  }
  const index = buildIndex(items, ctxFor(items, extracted));
  search(index, items, 'warm up', {});
  const start = performance.now();
  const found = search(index, items, 'cafe shed', { context: 'phone' });
  const ms = performance.now() - start;
  assert.equal(found.idea.length, 2000);
  assert.ok(ms < 150, `took ${ms.toFixed(1)} ms`);
});

// ---------- the screen ----------
import { searchScreen, searchResults } from '../js/views/search.js';

test('results come in groups, Tasks first, each row opens its item with the match highlighted', () => {
  const items = [idea('garden <ideas>'), task('dig the garden'), newProject({ name: 'Garden', emoji: '🌻' }, now, 'proj')];
  const results = run(items, 'garden');
  const html = searchResults(results, 'garden', { items, extracted: new Map(), searching: true });
  assert.deepEqual([...html.matchAll(/<h2>(\w+)/g)].map((m) => m[1]), ['Tasks', 'Projects', 'Ideas']);
  assert.match(html, /data-action="search-pick" data-id="dig the garden"/);
  assert.match(html, /<mark>garden<\/mark> &lt;ideas&gt;/);
  assert.match(html, /3 found/);
});

test('a row shows where a hidden match came from', () => {
  const voice = idea('v1', { text: '', media: { type: 'audio', file: 'v.m4a' } });
  const items = [voice, task('t1', { text: 'Sort it out', sourceIdeaId: 'v1' })];
  const extracted = new Map([['v1', { transcript: 'the boiler makes a knocking noise' }]]);
  const html = searchResults(run(items, 'knocking', {}, extracted), 'knocking', { items, extracted, searching: true });
  assert.match(html, /the boiler makes a <mark>knocking<\/mark> noise/);
});

test('empty states: a hint before searching, a message when nothing matches', () => {
  const none = run([], 'zzz');
  assert.match(searchResults(none, '', { searching: false }), /voice notes/);
  assert.match(searchResults(none, 'zzz', { searching: true }), /Nothing matches “zzz”/);
});

test('the screen keeps the query escaped and marks the chosen filters', () => {
  const html = searchScreen({ query: '"x"', filters: { kind: 'task', context: 'phone', quadrant: 'do' }, contexts: DEFAULT_CONTEXTS, moreOpen: true });
  assert.match(html, /value="&quot;x&quot;"/);
  assert.match(html, /data-kind="task" aria-pressed="true"/);
  assert.match(html, /data-action="search-context" data-context="phone" aria-pressed="true"/);
  assert.match(html, /data-quadrant="do" aria-pressed="true"/);
  assert.match(html, /Filters \(2\)/, 'context now counts among the folded filters');
  assert.match(html, /id="search-results"/);
});

import { newBank, editBank, binBank } from '../js/bank.js';
const bankEntry = (patch, id) => ({ ...editBank(newBank(day(4), { rand: () => 0 }), patch, day(4)), id });

test('search finds a bank entry by effort, progress and a success line; groups it as bank', () => {
  const e = bankEntry({ effort: 'phoned the bank', progress: 'tax forms half done', success: [{ text: 'walked the dog', fromId: 'x' }] }, 'b1');
  assert.deepEqual(ids(run([e], 'phoned')), { bank: ['b1'] });
  assert.deepEqual(ids(run([e], 'tax forms')), { bank: ['b1'] });
  assert.deepEqual(ids(run([e], 'dog')), { bank: ['b1'] });
});

test('search leaves out binned and empty bank entries', () => {
  const gone = binBank(bankEntry({ effort: 'phoned' }, 'b2'), day(5));
  const blank = bankEntry({}, 'b3');
  assert.deepEqual(ids(run([gone, blank], 'phoned')), {});
  assert.deepEqual(ids(run([gone, blank], '', { kind: 'bank' })), {});
});

import { newSetback, editSetback, binSetback, newSystem, adjustSystem, binSystem } from '../js/stop.js';
const setback = (patch, id) => ({ ...editSetback(newSetback(day(4), { rand: () => 0 }), patch, day(4)), id });
const system = (text, id) => ({ ...newSystem(text, ['memory'], day(4), { rand: () => 0 }), id });

test('search finds a setback by its facts but never by its story', () => {
  const s = setback({ story: 'I am a hopeless mess', facts: 'missed the dentist call', friend: 'go gently' }, 'sb1');
  assert.deepEqual(ids(run([s], 'dentist')), { setback: ['sb1'] });
  assert.deepEqual(ids(run([s], 'gently')), { setback: ['sb1'] });
  assert.deepEqual(ids(run([s], 'hopeless')), {});
});

test('search finds a system by an old version\'s text', () => {
  const s = adjustSystem(system('keys in the bowl', 'sy1'), 'hook by the door', 'the bowl moved', day(5));
  assert.deepEqual(ids(run([s], 'bowl')), { system: ['sy1'] });
  assert.deepEqual(ids(run([s], 'hook')), { system: ['sy1'] });
});

test('binned setbacks and systems are left out', () => {
  const s = binSetback(setback({ facts: 'missed the dentist' }, 'sb2'), day(5));
  const y = binSystem(system('dentist reminder', 'sy2'), day(5));
  assert.deepEqual(ids(run([s, y], 'dentist')), {});
});


test('setbacks are never listed without words to match: no chip, no date-only list, no count', () => {
  const s = setback({ facts: 'missed the dentist call' }, 'sb9');
  assert.deepEqual(ids(run([s], '', { kind: 'setback' })), {});
  assert.deepEqual(ids(run([s], '', { from: '2026-12-01', to: '2026-12-31' })), {});
  assert.deepEqual(ids(run([s], 'dentist')), { setback: ['sb9'] });
  const html = searchResults({ ...Object.fromEntries(['idea','link','task','project','inspiration','checkin','bank','system'].map((g) => [g, []])), setback: [s] }, 'dentist', { items: [s], searching: true });
  assert.doesNotMatch(html.replace(/<[^>]*>/g, ' '), /Setbacks\s+1/);
});

import { newWin, binWin } from '../js/menu.js';
const aWin = (fields, id) => ({ ...newWin(fields, day(4), { rand: () => 0 }), id });

test('search finds a win by its text and note', () => {
  const w = aWin({ text: 'Got the job at the library', note: 'first interview in years' }, 'wn1');
  assert.deepEqual(ids(run([w], 'library')), { win: ['wn1'] });
  assert.deepEqual(ids(run([w], 'interview')), { win: ['wn1'] });
});

test('binned wins are left out', () => {
  assert.deepEqual(ids(run([binWin(aWin({ text: 'library job' }, 'wn2'), day(5))], 'library')), {});
});

test('wins are never counted in search: no group count, no total for wins alone', () => {
  const w = aWin({ text: 'library job' }, 'wn3');
  const empty = Object.fromEntries(['idea','link','task','project','inspiration','checkin','bank','setback','system'].map((g) => [g, []]));
  const html = searchResults({ ...empty, win: [w] }, 'library', { items: [w], searching: true });
  const text = html.replace(/<[^>]*>/g, ' ');
  assert.doesNotMatch(text, /Winning Menu\s+1/);
  assert.doesNotMatch(text, /\d+ found/);
  assert.match(text, /Found/);
});

test('finds a mood by what its voice note said, but not once the voice note is removed', async () => {
  const { newMood, setVoice } = await import('../js/checkin.js');
  const voiced = { ...setVoice(newMood(now), { type: 'audio', file: 'm1.m4a' }, now), id: 'm1' };
  const plain = { ...newMood(now), id: 'm2', notes: 'quiet day' };
  const extracted = new Map([['m1', { transcript: 'slept badly after the late film' }], ['m2', { transcript: 'slept badly old recording' }]]);
  const index = buildIndex([voiced, plain], { extracted });
  assert.deepEqual(ids(search(index, [voiced, plain], 'slept badly')), { checkin: ['m1'] });
});
