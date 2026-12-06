process.env.TZ = 'Europe/London';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newCheckin, newMood, setMood, setNotes, setComedown, toggleDiet, setDietNote, DEFAULT_DIET, daysBack, FEELINGS } from '../js/checkin.js';
import { moodCard, checkinSheet, dayEntriesSheet, dietSheet, patternsScreen, dayLabel } from '../js/views/checkin.js';
import { searchResults } from '../js/views/search.js';

const now = new Date(2026, 11, 6, 9, 30);
const TODAY = '2026-12-06';
const EVIL = '<img src=x onerror=alert(1)>"\'&';

test('the Today card is one Mood? button, with today\'s count once there is one', () => {
  const first = moodCard({ todayCount: 0, hasAny: false });
  assert.match(first, /data-action="checkin-open"[^>]*>🧠 Mood\?</);
  assert.doesNotMatch(first, /checkin-skip|Skip/);
  assert.doesNotMatch(first, /checkin-patterns/);
  assert.match(moodCard({ todayCount: 0, hasAny: true }), /data-action="checkin-patterns"/);
  const two = moodCard({ todayCount: 2, hasAny: true });
  assert.match(two, /🧠 Mood\? · 2 today/);
  assert.match(two, /class="link mood-patterns" data-action="checkin-patterns">See patterns/);
  assert.match(moodCard({ todayCount: 1, hasAny: true }), /· 1 today/);
});

test('a day\'s entries: time and summary, each opens to edit, strongest first', () => {
  const m1 = setDietNote(toggleDiet(setComedown(setNotes(setMood(setMood(newMood(new Date(2026, 11, 6, 8, 5)), 'tired', 3, now), 'joy', 1, now), EVIL, now), 2, '14:30', now), 'water', now), EVIL, now);
  const m2 = setMood(newMood(new Date(2026, 11, 6, 19, 40)), 'joy', 4, now);
  const old = setMood(newCheckin(TODAY, now), 'sad', 1, now);
  const html = dayEntriesSheet(TODAY, [old, m1, m2], { today: TODAY, dietOptions: DEFAULT_DIET });
  assert.match(html, /Sun 6 Dec/);
  assert.equal((html.match(/data-action="mood-edit"/g) ?? []).length, 3);
  assert.match(html, new RegExp(`data-action="mood-edit" data-id="${m1.id}"`));
  assert.match(html, /data-id="checkin-2026-12-06"/);
  assert.match(html, /08:05/);
  assert.match(html, /19:40/);
  assert.ok(html.indexOf('Tired') < html.indexOf('Joy'), 'strongest first');
  assert.match(html, /14:30/);
  assert.match(html, /💧/);
  assert.doesNotMatch(html, /<img src=x/);
  assert.match(html, /data-action="mood-add-day" data-day="2026-12-06"/);
  assert.match(dayEntriesSheet('2026-12-01', [], { today: TODAY, dietOptions: DEFAULT_DIET }), /Nothing logged/);
  assert.doesNotMatch(html, /no check-in/);
  const later = setMood(newMood(now, { day: '2026-12-01' }), 'joy', 2, now);
  const list = dayEntriesSheet('2026-12-01', [later], { today: TODAY, dietOptions: DEFAULT_DIET });
  assert.match(list, /class="mood-time">Added later</);
  assert.doesNotMatch(list, /12:00/);
  const sheetHtml = checkinSheet(later, { today: TODAY, dietOptions: DEFAULT_DIET, isNew: false });
  assert.match(sheetHtml, /Your brain on Tue 1 Dec, added later/);
  assert.doesNotMatch(sheetHtml, /12:00/);
  assert.match(checkinSheet(newMood(now, { day: '2026-12-01' }), { today: TODAY, dietOptions: DEFAULT_DIET, isNew: true }), /How was your brain on Tue 1 Dec\?/);
});

test('the check-in sheet escapes text and shows blank apart from 0', () => {
  const c = setNotes(setDietNote(setMood(newCheckin(TODAY, now), 'sad', 0, now), EVIL, now), EVIL, now);
  const html = checkinSheet(c, { today: TODAY, dietOptions: [...DEFAULT_DIET, { id: 'x', emoji: '🧪', name: EVIL }] });
  assert.doesNotMatch(html, /<img src=x/);
  assert.match(html, /&lt;img src=x/);
  assert.equal((html.match(/data-action="ck-mood"/g) ?? []).length, FEELINGS.length * 5);
  assert.match(html, /data-feeling="sad" data-value="0" aria-pressed="true"/);
  assert.doesNotMatch(html, /data-feeling="joy" data-value="\d" aria-pressed="true"/);
  assert.equal((html.match(/data-action="ck-comedown"/g) ?? []).length, 5);
  assert.match(html, /name="comedownAt"/);
  assert.match(html, /name="notes"/);
  assert.match(html, /name="dietNote"/);
  assert.match(html, /data-action="diet-edit"/);
  assert.match(html, /How’s your brain today\?/, 'an old check-in keeps its day title');
  const fresh = checkinSheet(newMood(now), { today: TODAY, dietOptions: DEFAULT_DIET });
  assert.match(fresh, /How’s your brain right now\?/);
  const m = setMood(newMood(now), 'joy', 1, now);
  assert.match(checkinSheet(m, { today: TODAY, dietOptions: DEFAULT_DIET, isNew: false }), /Your brain at 09:30 today/);
  assert.match(checkinSheet(m, { today: TODAY, dietOptions: DEFAULT_DIET }), new RegExp(`data-id="${m.id}"`));
  const past = checkinSheet(newCheckin('2026-12-01', now), { today: TODAY, dietOptions: DEFAULT_DIET });
  assert.match(past, /How was your brain on Tue 1 Dec\?/);
});

test('the diet editor escapes names', () => {
  const html = dietSheet([{ id: 'a', emoji: EVIL, name: EVIL }, { id: null, emoji: '', name: '' }]);
  assert.doesNotMatch(html, /<img src=x/);
  assert.equal((html.match(/class="ctx-row"/g) ?? []).length, 2);
  assert.match(html, /data-action="diet-add"/);
});

test('Patterns with 0 entries says how to start', () => {
  const html = patternsScreen([], TODAY, { weeks: 8, dietOptions: DEFAULT_DIET });
  assert.match(html, /No moods/);
  assert.match(html, /data-weeks="8" aria-pressed="true"/);
});

test('Patterns with 1 check-in: cells carry their value as text, blank is not 0', () => {
  const c = toggleDiet(setNotes(setMood(newCheckin('2026-12-05', now), 'anxious', 0, now), EVIL, now), 'sugar', now);
  const html = patternsScreen([c], TODAY, { weeks: 4, dietOptions: DEFAULT_DIET });
  assert.equal((html.match(/data-action="checkin-day"/g) ?? []).length, 28);
  assert.match(html, /aria-label="Anxious, Sat 5 Dec: none \(0\)"/);
  assert.match(html, /aria-label="Joy, Sat 5 Dec: not answered"/);
  assert.match(html, /Has notes/);
  assert.match(html, /🍬/);
  assert.doesNotMatch(html, /<img src=x/);
  assert.match(html, /class="pat-scroll"/);
  // Newest day is the last column.
  const order = [...html.matchAll(/data-action="checkin-day" data-day="([\d-]+)"/g)].map((m) => m[1]);
  assert.equal(order.at(-1), TODAY);
});

test('Patterns with 84 check-ins renders 12 weeks quickly', () => {
  const days = daysBack(TODAY, 84);
  const items = days.map((d, i) => setComedown(setMood(newCheckin(d, now), FEELINGS[i % 13].id, i % 5, now), i % 3 === 2 ? null : i % 5, null, now));
  const t0 = performance.now();
  const html = patternsScreen(items, TODAY, { weeks: 12, dietOptions: DEFAULT_DIET });
  assert.ok(performance.now() - t0 < 200);
  assert.equal((html.match(/data-action="checkin-day"/g) ?? []).length, 84);
  assert.match(html, /<polyline/);
});

test('dayLabel is a short local date', () => {
  assert.equal(dayLabel('2026-12-06'), 'Sun 6 Dec');
});

test('Patterns: a count badge on days with more than one entry, averages in the cells', () => {
  const a = setMood(newMood(new Date(2026, 11, 5, 9)), 'joy', 1, now);
  const b = setComedown(setMood(newMood(new Date(2026, 11, 5, 18)), 'joy', 4, now), 3, null, now);
  const c = setComedown(setMood(newMood(new Date(2026, 11, 5, 21)), 'joy', 4, now), 2, null, now);
  const one = setMood(newMood(now), 'joy', 2, now);
  const html = patternsScreen([a, b, c, one], TODAY, { weeks: 4, dietOptions: DEFAULT_DIET });
  assert.equal((html.match(/class="pat-count"/g) ?? []).length, 1, 'only the day with several');
  assert.match(html, /class="pat-count" aria-hidden="true">3</);
  assert.match(html, /Open Sat 5 Dec: 3 entries/);
  assert.match(html, /aria-label="Joy, Sat 5 Dec: a lot \(3\), the day’s average \(3 moods\)"/);
  assert.match(html, /aria-label="Comedown, Sat 5 Dec: 2.5 on average"[^>]*><span>2.5<\/span>/);
  assert.match(html, /4 moods on 2 days/);
});

test('search shows moods and old check-ins in one Mood group', () => {
  const m = setNotes(newMood(new Date(2026, 11, 5, 18, 15)), 'dry mouth again', now);
  const c = setNotes(newCheckin('2026-12-05', now), 'dry mouth after lunch', now);
  const results = { idea: [], link: [], task: [], project: [], inspiration: [], checkin: [m, c] };
  const html = searchResults(results, 'mouth', { items: [m, c], searching: true });
  assert.match(html, /Mood/);
  assert.match(html, new RegExp(`data-action="search-pick" data-id="${m.id}"`));
  assert.match(html, /Sat 5 Dec · 18:15/);
  assert.match(html, /data-action="search-pick" data-id="checkin-2026-12-05"/);
  assert.match(html, /<mark>mouth<\/mark>/);
  assert.match(html, /Sat 5 Dec/);
});

// ---------- review fixes ----------

test('an entry with only a diet note or only a comedown time still shows them', () => {
  const dietOnly = setDietNote(newMood(now), 'skipped lunch', now);
  assert.match(dayEntriesSheet(TODAY, [dietOnly], { today: TODAY, dietOptions: DEFAULT_DIET }), /skipped lunch/);
  const timeOnly = setComedown(newMood(now), null, '15:30', now);
  assert.match(dayEntriesSheet(TODAY, [timeOnly], { today: TODAY, dietOptions: DEFAULT_DIET }), /15:30/);
});

test('Patterns marks a day with only a diet note or only a comedown time', () => {
  const dietOnly = setDietNote(newCheckin('2026-12-05', now), 'skipped lunch', now);
  const timeOnly = setComedown(newCheckin('2026-12-04', now), null, '15:30', now);
  const html = patternsScreen([dietOnly, timeOnly], TODAY, { weeks: 4, dietOptions: DEFAULT_DIET });
  assert.match(html, /aria-label="Sat 5 Dec: Has a diet note: skipped lunch"/);
  assert.match(html, /aria-label="Comedown, Fri 4 Dec: not answered, from 15:30"/);
});

test('Patterns gives the comedown values as text, a day at a time', () => {
  const c = setComedown(newCheckin('2026-12-05', now), 2, '14:00', now);
  const html = patternsScreen([c], TODAY, { weeks: 4, dietOptions: DEFAULT_DIET });
  assert.match(html, /aria-label="Comedown, Sat 5 Dec: some \(2\), from 14:00"[^>]*><span>2<\/span>/);
  assert.match(html, /aria-label="Comedown, Sun 6 Dec: no mood logged"/);
});

test('blank cells on days with no check-in say so', () => {
  const c = setMood(newCheckin('2026-12-05', now), 'joy', 1, now);
  const html = patternsScreen([c], TODAY, { weeks: 4, dietOptions: DEFAULT_DIET });
  assert.match(html, /aria-label="Joy, Sun 6 Dec: no mood logged"/);
  assert.match(html, /aria-label="Energy, Sat 5 Dec: not answered"/);
  assert.match(html, /aria-label="Sun 6 Dec: no mood logged"/);
});

test('only 0–4 whole numbers become values; anything else is blank', () => {
  const bad = { ...newCheckin('2026-12-05', now), moods: { ...newCheckin('2026-12-05', now).moods, joy: '"><b>x', energy: 7, sad: 2.5, tired: 3 }, comedown: '4"' };
  const grid = patternsScreen([bad], TODAY, { weeks: 4, dietOptions: DEFAULT_DIET });
  assert.doesNotMatch(grid, /<b>x/);
  assert.doesNotMatch(grid, /l7|l2\.5/);
  assert.match(grid, /aria-label="Joy, Sat 5 Dec: not answered"/);
  assert.match(grid, /aria-label="Tired, Sat 5 Dec: a lot \(3\)"/);
  const sheet = checkinSheet(bad, { today: TODAY, dietOptions: DEFAULT_DIET });
  assert.doesNotMatch(sheet, /<b>x/);
  assert.doesNotMatch(sheet, /data-feeling="energy" data-value="\d" aria-pressed="true"/);
  const list = dayEntriesSheet('2026-12-05', [bad], { today: TODAY, dietOptions: DEFAULT_DIET });
  assert.doesNotMatch(list, /<b>x|Energy|Joy/);
  assert.match(list, /Tired/);
});
