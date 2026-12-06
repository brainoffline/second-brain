process.env.TZ = 'Europe/London';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newCheckin, setMood, setNotes, setComedown, toggleDiet, setDietNote, cardState, DEFAULT_DIET, daysBack, FEELINGS } from '../js/checkin.js';
import { checkinCard, checkinSheet, dietSheet, patternsScreen, dayLabel } from '../js/views/checkin.js';
import { searchResults } from '../js/views/search.js';

const now = new Date(2026, 11, 6, 9, 30);
const TODAY = '2026-12-06';
const EVIL = '<img src=x onerror=alert(1)>"\'&';

test('cardState: not checked in, skipped, done', () => {
  assert.equal(cardState(null, null, TODAY), 'todo');
  assert.equal(cardState(null, '2026-12-05', TODAY), 'todo', 'yesterday\'s skip is over');
  assert.equal(cardState(null, TODAY, TODAY), 'skipped');
  assert.equal(cardState(newCheckin(TODAY, now), null, TODAY), 'todo', 'an empty check-in is not done');
  const done = setMood(newCheckin(TODAY, now), 'joy', 0, now);
  assert.equal(cardState(done, TODAY, TODAY), 'done', 'checking in after skipping counts');
});

test('the Today card in each state', () => {
  const todo = checkinCard('todo', { checkin: null, dietOptions: DEFAULT_DIET, hasAny: false });
  assert.match(todo, /How’s your brain today\?/);
  assert.match(todo, /data-action="checkin-open"/);
  assert.match(todo, /data-action="checkin-skip"/);
  assert.doesNotMatch(todo, /checkin-patterns/);
  assert.match(checkinCard('todo', { hasAny: true }), /data-action="checkin-patterns"/);

  assert.match(checkinCard('skipped', {}), /Skipped today/);

  const c = setDietNote(toggleDiet(setComedown(setNotes(setMood(setMood(newCheckin(TODAY, now), 'tired', 3, now), 'joy', 1, now), EVIL, now), 2, '14:30', now), 'water', now), EVIL, now);
  const done = checkinCard('done', { checkin: c, dietOptions: DEFAULT_DIET, hasAny: true });
  assert.match(done, /data-action="checkin-patterns"/);
  assert.match(done, /data-action="checkin-open"/);
  assert.match(done, /Tired/);
  assert.ok(done.indexOf('Tired') < done.indexOf('Joy'), 'strongest first');
  assert.match(done, /Comedown/);
  assert.match(done, /14:30/);
  assert.match(done, /💧/);
  assert.doesNotMatch(done, /<img src=x/);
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
  assert.match(html, /How’s your brain today\?/);
  const past = checkinSheet(newCheckin('2026-12-01', now), { today: TODAY, dietOptions: DEFAULT_DIET });
  assert.match(past, /How was your brain on Tue 1 Dec\?/);
});

test('the diet editor escapes names', () => {
  const html = dietSheet([{ id: 'a', emoji: EVIL, name: EVIL }, { id: null, emoji: '', name: '' }]);
  assert.doesNotMatch(html, /<img src=x/);
  assert.equal((html.match(/class="ctx-row"/g) ?? []).length, 2);
  assert.match(html, /data-action="diet-add"/);
});

test('Patterns with 0 check-ins says how to start', () => {
  const html = patternsScreen([], TODAY, { weeks: 8, dietOptions: DEFAULT_DIET });
  assert.match(html, /No check-ins/);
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

test('search shows check-ins as a Check-in group', () => {
  const c = setNotes(newCheckin('2026-12-05', now), 'dry mouth after lunch', now);
  const results = { idea: [], link: [], task: [], project: [], inspiration: [], checkin: [c] };
  const html = searchResults(results, 'mouth', { items: [c], searching: true });
  assert.match(html, /Check-in/);
  assert.match(html, /data-action="search-pick" data-id="checkin-2026-12-05"/);
  assert.match(html, /<mark>mouth<\/mark>/);
  assert.match(html, /Sat 5 Dec/);
});

// ---------- review fixes ----------

test('the card shows a check-in with only a diet note or only a comedown time', () => {
  const dietOnly = setDietNote(newCheckin(TODAY, now), 'skipped lunch', now);
  assert.equal(cardState(dietOnly, null, TODAY), 'done');
  assert.match(checkinCard('done', { checkin: dietOnly, dietOptions: DEFAULT_DIET }), /skipped lunch/);
  const timeOnly = setComedown(newCheckin(TODAY, now), null, '15:30', now);
  assert.match(checkinCard('done', { checkin: timeOnly, dietOptions: DEFAULT_DIET }), /15:30/);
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
  assert.match(html, /aria-label="Comedown, Sun 6 Dec: no check-in"/);
});

test('blank cells on days with no check-in say so', () => {
  const c = setMood(newCheckin('2026-12-05', now), 'joy', 1, now);
  const html = patternsScreen([c], TODAY, { weeks: 4, dietOptions: DEFAULT_DIET });
  assert.match(html, /aria-label="Joy, Sun 6 Dec: no check-in"/);
  assert.match(html, /aria-label="Energy, Sat 5 Dec: not answered"/);
  assert.match(html, /aria-label="Sun 6 Dec: no check-in"/);
});

test('a skipped card collapses to one line that can still check in', () => {
  const html = checkinCard('skipped', {});
  assert.match(html, /Skipped today/);
  assert.match(html, /data-action="checkin-unskip"/);
  assert.doesNotMatch(html, /data-action="checkin-skip"/);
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
  const card = checkinCard('done', { checkin: bad, dietOptions: DEFAULT_DIET });
  assert.doesNotMatch(card, /<b>x|Energy|Joy/);
  assert.match(card, /Tired/);
  assert.equal(cardState({ ...newCheckin(TODAY, now), moods: { joy: 'x' } }, null, TODAY), 'todo');
});
