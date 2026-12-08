process.env.TZ = 'Europe/London';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as checkin from '../js/checkin.js';
import { meToday, timeline, hasEarlier, moodLabel } from '../js/me.js';
import { meStrip, meScreen } from '../js/views/me.js';
import { quickMoodSheet, checkinSheet, patternsScreen } from '../js/views/checkin.js';
import { composeSheet, takesMedia, COMPOSE_KINDS } from '../js/views/compose.js';
import { subNav } from '../js/views.js';
import { today } from '../js/views/tasks.js';
import { newTask, completeTask } from '../js/tasks.js';
import { newWin } from '../js/menu.js';
import { newBank, editBank } from '../js/bank.js';
import { newSetback, editSetback } from '../js/stop.js';

const at = (y, mo, d, h = 10, mi = 0) => new Date(y, mo - 1, d, h, mi);
const rand = () => 0.5;
const mood = (when, patch = {}) => {
  let m = checkin.newMood(when, { rand });
  if ('overall' in patch) m = checkin.setOverall(m, patch.overall, when);
  for (const [id, v] of Object.entries(patch.moods ?? {})) m = checkin.setMood(m, id, v, when);
  return { ...m, id: `${m.id}-${Math.random()}` };
};

// ---------- quick mood ----------

test('overall: a face alone is an answer; 1–5 or null only', () => {
  const now = at(2026, 12, 8);
  const blank = checkin.newMood(now, { rand });
  assert.equal(blank.overall, null);
  assert.ok(checkin.isEmpty(blank));
  const set = checkin.setOverall(blank, 4, now);
  assert.equal(set.overall, 4);
  assert.ok(!checkin.isEmpty(set));
  assert.throws(() => checkin.setOverall(blank, 6, now), RangeError);
  assert.equal(checkin.overallFace(3).label, 'Okay');
  assert.equal(checkin.overallFace(undefined), null);
});

test('quick chips step blank → 2 → 3 → 4 → blank', () => {
  assert.deepEqual([null, 2, 3, 4].map(checkin.nextQuickLevel), [2, 3, 4, null]);
  assert.equal(checkin.nextQuickLevel(0), null);
});

test('topFeelings: most logged first, topped up from the defaults', () => {
  const now = at(2026, 12, 8);
  assert.deepEqual(checkin.topFeelings([], 5), [...checkin.QUICK_DEFAULT]);
  const items = [mood(now, { moods: { sad: 2, joy: 1 } }), mood(now, { moods: { sad: 3, tired: 0 } })];
  const top = checkin.topFeelings(items, 3);
  assert.deepEqual(top, ['sad', 'joy', 'tired'], 'a 0 does not count as logged');
});

test('quick sheet: faces, feeling chips, diet icons, Save and All feelings', () => {
  const c = checkin.setOverall(checkin.newMood(at(2026, 12, 8), { rand }), 2, at(2026, 12, 8));
  const html = quickMoodSheet(c, { today: '2026-12-08', dietOptions: checkin.DEFAULT_DIET, quick: ['tired', 'joy'] });
  assert.equal((html.match(/data-action="ck-overall"/g) ?? []).length, 5);
  assert.match(html, /data-action="ck-overall" data-value="2" aria-pressed="true"/);
  assert.match(html, /data-action="ck-quick" data-feeling="tired"/);
  assert.match(html, /data-action="ck-quick" data-feeling="joy"/);
  assert.doesNotMatch(html, /data-feeling="sad"/);
  assert.equal((html.match(/ck-diet-icon/g) ?? []).length, checkin.DEFAULT_DIET.length);
  assert.match(html, /data-action="checkin-done"/);
  assert.match(html, /data-action="checkin-full"/);
  assert.match(html, /class="sheet-body checkin-sheet quick-mood"/);
});

test('the full sheet also has the faces; Patterns has an Overall row', () => {
  const now = at(2026, 12, 8);
  assert.match(checkinSheet(checkin.newMood(now, { rand }), { today: '2026-12-08' }), /data-action="ck-overall"/);
  const html = patternsScreen([mood(now, { overall: 5 })], '2026-12-08', { weeks: 4 });
  assert.match(html, /<tr class="pat-overall"><th scope="row">Overall<\/th>/);
  assert.match(html, /Overall, Tue 8 Dec: Great/);
});

// ---------- Me ----------

test('meToday: last mood, wins from done tasks and new wins, bank in the evening', () => {
  const now = at(2026, 12, 8, 19);
  const t = completeTask(newTask({ text: 'Ring garage', timeframe: 'today' }, at(2026, 12, 8, 9), 't1'), at(2026, 12, 8, 11));
  const w = newWin({ text: 'Finished slides' }, at(2026, 12, 8, 12), { rand });
  const m1 = mood(at(2026, 12, 8, 9), { overall: 2 });
  const m2 = mood(at(2026, 12, 8, 15), { overall: 4 });
  const me = meToday([t, w, m1, m2], now);
  assert.equal(me.moods, 2);
  assert.equal(me.lastMood.overall, 4);
  assert.equal(me.wins, 2);
  assert.equal(me.banked, false);
  assert.equal(me.evening, true);
  const strip = meStrip(me);
  assert.match(strip, /🙂 Good · 2 today/);
  assert.match(strip, /🏆 2 wins/);
  assert.match(strip, /data-action="bank-open">🏦 Bank your day/);
  assert.match(strip, /data-action="compose-open">\+ Log/);
});

test('meStrip: nothing yet asks, no bank chip in the daytime', () => {
  const strip = meStrip(meToday([], at(2026, 12, 8, 10)));
  assert.match(strip, /🧠 How are you\?/);
  assert.match(strip, /data-kind="win">🏆 Log a win/);
  assert.doesNotMatch(strip, /🏦/);
});

test('Today puts the Me strip above the task list', () => {
  const now = at(2026, 12, 8);
  const html = today([newTask({ text: 'x', timeframe: 'today' }, now, 'x')], now, { strip: '<section class="me-strip"></section>' });
  assert.ok(html.indexOf('me-strip') < html.indexOf('data-id="x"'));
});

test('Today shows three tasks and a "more" link, all with showAll', () => {
  const now = at(2026, 12, 8);
  const items = ['a', 'b', 'c', 'd', 'e'].map((id) => newTask({ text: id, timeframe: 'today' }, now, id));
  const html = today(items, now);
  assert.equal((html.match(/class="row task"/g) ?? []).length, 3);
  assert.match(html, /2 more for today/);
  const all = today(items, now, { showAll: true });
  assert.equal((all.match(/class="row task"/g) ?? []).length, 5);
  assert.match(all, /Show fewer/);
});

test('timeline: every kind, newest day first, filters, and the two-week window', () => {
  const now = at(2026, 12, 8, 20);
  const t = completeTask(newTask({ text: 'Ring garage', timeframe: 'today' }, at(2026, 12, 7), 't1'), at(2026, 12, 7, 11));
  const w = newWin({ text: 'Finished slides' }, at(2026, 12, 8, 12), { rand });
  const b = editBank(newBank(at(2026, 12, 8, 19), { rand }), { progress: 'Moved the report on' }, at(2026, 12, 8, 19));
  const s = editSetback(newSetback(at(2026, 12, 6, 9), { rand }), { story: 'I always mess this up' }, at(2026, 12, 6, 9));
  const m = mood(at(2026, 12, 8, 9), { overall: 3 });
  const old = mood(at(2026, 11, 1, 9), { overall: 1 });
  const emptyBank = newBank(at(2026, 12, 8, 19), { rand });
  const rows = timeline([t, w, b, s, m, old, emptyBank], now);
  assert.deepEqual(rows.map((r) => r.kind), ['bank', 'win', 'mood', 'done', 'setback']);
  assert.deepEqual(timeline([t, w, b, s, m], now, { filter: 'wins' }).map((r) => r.kind), ['win', 'done']);
  assert.ok(hasEarlier([m, old], now));
  assert.ok(!hasEarlier([m], now));
  assert.equal(timeline([old], now, { days: 60 }).length, 1);
  assert.equal(moodLabel(m), '😐 Okay');
});

test('Me screen: log buttons, tools, filters and rows that open their item', () => {
  const now = at(2026, 12, 8, 20);
  const w = newWin({ text: 'Finished slides' }, at(2026, 12, 8, 12), { rand });
  const html = meScreen(timeline([w], now), { today: '2026-12-08', earlier: true, systemsHtml: '<section>sys</section>' });
  for (const a of ['checkin-open', 'bank-open', 'stop-open', 'checkin-patterns', 'atlas-open', 'menu-open', 'me-earlier']) {
    assert.match(html, new RegExp(`data-action="${a}"`), a);
  }
  assert.match(html, /data-action="compose-open" data-kind="win"/);
  assert.match(html, /data-action="menu-win-open" data-id="win-/);
  assert.match(html, /<h2>Today<\/h2>/);
  assert.match(html, /<section>sys<\/section>/);
  assert.match(meScreen([], { today: '2026-12-08' }), /Nothing logged in the last two weeks/);
});

// ---------- composer ----------

test('composer: kind chips first; notes and tasks take any media, setbacks none', () => {
  const now = at(2026, 12, 8);
  const note = composeSheet({ kind: 'note', text: '' }, now);
  assert.equal((note.match(/data-action="compose-kind"/g) ?? []).length, COMPOSE_KINDS.length);
  assert.match(note, /data-kind="note" aria-pressed="true"/);
  for (const t of ['audio', 'photo', 'draw', 'link']) assert.match(note, new RegExp(`data-tool="${t}"`));
  const task = composeSheet({ kind: 'task', text: 'x', timeframe: 'week' }, now);
  assert.match(task, /name="remindAt"/);
  assert.match(task, /data-action="compose-when" data-timeframe="week" aria-pressed="true"/);
  assert.doesNotMatch(task, /data-tool="link"/);
  assert.match(composeSheet({ kind: 'win', text: '' }, now), />Save win</);
  assert.doesNotMatch(composeSheet({ kind: 'setback', text: '' }, now), /data-tool=/);
  assert.deepEqual(COMPOSE_KINDS.map((k) => k.id).filter(takesMedia), ['note', 'task', 'win', 'bank']);
});

test('composer: an attachment shows with a remove button and hides the other tools', () => {
  const html = composeSheet({ kind: 'note', text: '', media: { mediaType: 'photo', previewUrl: 'blob:x' } }, at(2026, 12, 8));
  assert.match(html, /<img alt="" src="blob:x">/);
  assert.match(html, /data-action="compose-unattach"/);
  assert.doesNotMatch(html, /data-tool="photo"/);
});

// ---------- Lists / More switch ----------

test('subNav: Lists has Inbox (with count), Tasks, Ideas; More has Inspire, Music and a Voice lab link', () => {
  const items = [{ id: 'i', kind: 'idea', status: 'inbox' }];
  const lists = subNav('tasks', items);
  assert.deepEqual([...lists.matchAll(/data-view="(\w+)"/g)].map((m) => m[1]), ['inbox', 'tasks', 'ideas']);
  assert.match(lists, /data-view="tasks" aria-pressed="true"/);
  assert.match(lists, /seg-count">1</);
  assert.deepEqual([...subNav('music', []).matchAll(/data-view="(\w+)"/g)].map((m) => m[1]), ['inspire', 'music']);
  assert.match(subNav('music', []), /<a class="seg-btn seg-link" href="lab\/">Voice lab<\/a>/);
  assert.doesNotMatch(subNav('tasks', []), /Voice lab/);
  assert.equal(subNav('today', []), '');
  assert.equal(subNav('me', []), '');
});

// ---------- photos on wins and bank entries ----------

import { winSheet } from '../js/views/menu.js';
import { bankSheet } from '../js/views/bank.js';
import { isEmptyBank } from '../js/bank.js';
import { mediaFits } from '../js/views/compose.js';
import { editWin } from '../js/menu.js';

test('the + sheet offers only Photo for wins and bank entries', () => {
  const now = at(2026, 12, 8);
  for (const kind of ['win', 'bank']) {
    const html = composeSheet({ kind, text: '' }, now);
    assert.match(html, /data-tool="photo"/, kind);
    assert.doesNotMatch(html, /data-tool="(audio|draw|link)"/, kind);
  }
  assert.ok(mediaFits('win', 'photo'));
  assert.ok(!mediaFits('win', 'audio'), 'a voice note does not come along to a win');
  assert.ok(!mediaFits('bank', 'drawing'));
  assert.ok(mediaFits('note', 'drawing'));
  assert.ok(!mediaFits('setback', 'photo'));
});

test('win and bank sheets: Add a photo, or the photo with Remove', () => {
  const now = at(2026, 12, 8);
  const w = newWin({ text: 'Fixed the boiler' }, now, { rand });
  assert.match(winSheet(w), /data-action="entry-photo-add"/);
  const withPhoto = { ...w, media: { type: 'photo', file: 'p.jpg' } };
  const html = winSheet(withPhoto, { saved: true });
  assert.match(html, /data-media="p.jpg"/);
  assert.match(html, /data-action="image-view"/, 'a saved photo opens full screen');
  assert.match(html, /data-action="entry-photo-remove"/);
  assert.doesNotMatch(html, /entry-photo-add/);
  assert.equal(editWin(withPhoto, { text: 'Fixed it' }, now).media.file, 'p.jpg', 'editing keeps the photo');
  const b = { ...newBank(now, { rand }), media: { type: 'photo', file: 'b.jpg' } };
  assert.match(bankSheet(b, { today: '2026-12-08' }), /data-media="b.jpg"[\s\S]*entry-photo-remove/);
  assert.ok(!isEmptyBank(b), 'a photo alone is worth saving');
  assert.ok(isEmptyBank(newBank(now, { rand })));
});

test('Me marks rows that have a photo', () => {
  const now = at(2026, 12, 8, 20);
  const w = { ...newWin({ text: 'Fixed the boiler' }, at(2026, 12, 8, 12), { rand }), media: { type: 'photo', file: 'p.jpg' } };
  assert.match(meScreen(timeline([w], now), { today: '2026-12-08' }), /aria-label="has a photo">📷/);
});

// ---------- voice notes on moods ----------

import { voiceField } from '../js/views/checkin.js';

test('a mood takes a voice note; a voice note alone is worth saving', () => {
  const now = at(2026, 12, 8);
  const blank = checkin.newMood(now, { rand });
  const voiced = checkin.setVoice(blank, { type: 'audio', file: 'v.m4a' }, now);
  assert.ok(checkin.hasVoice(voiced));
  assert.ok(!checkin.isEmpty(voiced));
  assert.throws(() => checkin.setVoice(blank, { type: 'photo', file: 'p.jpg' }, now), RangeError);
  const off = checkin.setVoice(voiced, null, now);
  assert.ok(!('media' in off));
  assert.ok(checkin.isEmpty(off));
});

test('quick and full mood sheets offer Record, or the note with Remove', () => {
  const now = at(2026, 12, 8);
  const c = checkin.newMood(now, { rand });
  assert.match(quickMoodSheet(c, { today: '2026-12-08' }), /data-action="ck-voice"/);
  assert.match(checkinSheet(c, { today: '2026-12-08' }), /data-action="ck-voice"/);
  const v = checkin.setVoice(c, { type: 'audio', file: 'v.m4a' }, now);
  const html = voiceField(v);
  assert.match(html, /<audio class="media" controls preload="none" data-media="v.m4a">/);
  assert.match(html, /data-action="ck-voice-remove"/);
  assert.doesNotMatch(html, /data-action="ck-voice"/);
});

test('voice notes show in Me and count as notes on Patterns', () => {
  const now = at(2026, 12, 8, 20);
  const v = { ...checkin.setVoice(checkin.newMood(at(2026, 12, 8, 9), { rand }), { type: 'audio', file: 'v.m4a' }, at(2026, 12, 8, 9)), id: 'mood-v' };
  assert.match(meScreen(timeline([v], now), { today: '2026-12-08' }), /aria-label="has a voice note">🎙/);
  assert.equal(checkin.patternGrid([v], '2026-12-08', 1).notes.at(-1), true);
});

test('a mood voice note shows its transcript once the Mac has run, and says so before', () => {
  const now = at(2026, 12, 8);
  const v = checkin.setVoice(checkin.newMood(now, { rand }), { type: 'audio', file: 'v.m4a' }, now);
  assert.match(voiceField(v), /once your Mac has transcribed it/);
  const heard = voiceField(v, { transcript: ' rough morning, slept badly ' });
  assert.match(heard, /class="ck-transcript">“rough morning, slept badly”/);
  assert.doesNotMatch(heard, /once your Mac/);
  assert.match(quickMoodSheet(v, { today: '2026-12-08', transcript: 'hello there' }), /“hello there”/);
  assert.match(checkinSheet(v, { today: '2026-12-08', transcript: 'hello there' }), /“hello there”/);
  const row = { ...v, id: 'mood-t', overall: 2 };
  const me = meScreen(timeline([row], at(2026, 12, 8, 20)), { today: '2026-12-08', transcriptOf: (id) => (id === 'mood-t' ? 'slept badly' : '') });
  assert.match(me, /🙁 Low · slept badly/);
});

test('Me search finds a mood by its transcript, from any day, and shows the words', async () => {
  const { timeline } = await import('../js/me.js');
  const { meScreen } = await import('../js/views/me.js');
  const { newMood, setVoice } = await import('../js/checkin.js');
  const now = new Date(2026, 11, 9, 10);
  const old = { ...setVoice(newMood(new Date(2026, 9, 1, 9)), { type: 'audio', file: 'a.m4a' }, now), id: 'mood-old' };
  const unvoiced = { ...newMood(new Date(2026, 11, 8, 9)), id: 'mood-plain', notes: 'quiet day' };
  const said = { 'mood-old': 'woke up with a headache after the late film', 'mood-plain': 'headache stale' };
  const transcriptOf = (id) => said[id] ?? '';
  const all = [old, unvoiced];
  assert.equal(timeline(all, now).length, 1, 'the old mood is outside two weeks');
  const rows = timeline(all, now, { query: 'HEADACHE', transcriptOf });
  assert.deepEqual(rows.map((r) => r.item.id), ['mood-old']);
  const html = meScreen(rows, { query: 'headache', transcriptOf, earlier: true });
  assert.match(html, /data-me-search value="headache"/);
  assert.match(html, /<mark>headache<\/mark>/);
  assert.doesNotMatch(html, /me-earlier/, 'no Show earlier while searching');
  assert.match(meScreen([], { query: 'zebra' }), /Nothing in Me matches “zebra”/);
});
