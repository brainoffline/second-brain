process.env.TZ = 'Europe/London';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newBank, editBank } from '../js/bank.js';
import { bankCard, bankSheet, bankDaySheet, rereadSheet, rereadLink } from '../js/views/bank.js';

const now = new Date(2026, 11, 6, 20);
const entry = (patch) => editBank(newBank(now, { rand: () => 0 }), patch, now);

test('bankCard not banked offers Add to the bank, banked shows Banked today ✓ and add more, no digits in either', () => {
  const fresh = bankCard({ banked: false });
  assert.match(fresh, /🏦 Confidence Bank/);
  assert.match(fresh, /What went right today, even a little\?/);
  assert.match(fresh, /data-action="bank-open"[^>]*>Add to the bank</);
  const banked = bankCard({ banked: true });
  assert.match(banked, /data-action="bank-day"[^>]*>🏦 Banked today ✓</);
  assert.match(banked, /data-action="bank-open"[^>]*>add more</);
  assert.ok(!/\d/.test(fresh.replace(/<[^>]*>/g, '')));
  assert.ok(!/\d/.test(banked.replace(/<[^>]*>/g, '')));
});

test('bankSheet ticks wins and saved success items; Delete only when saved', () => {
  const e = entry({ success: [{ text: 'Saved win', fromId: 's' }, { text: 'Chips at the beach' }] });
  const html = bankSheet(e, { wins: [{ text: 'Rang the dentist', fromId: 't' }], today: '2026-12-06', saved: false });
  assert.match(html, /data-form="bank"/);
  for (const t of ['Saved win', 'Rang the dentist']) assert.match(html, new RegExp(`<input type="checkbox" name="win"[^>]*checked[^>]*>\\s*<span>${t}</span>`));
  assert.match(html, /data-from-id="t"/);
  assert.match(html, /<textarea name="successOwn"[^>]*>Chips at the beach<\/textarea>/);
  assert.match(html, /What did you try or push through\?/);
  assert.match(html, /What's a bit further along than yesterday\?/);
  assert.match(html, /data-action="bank-save"/);
  assert.doesNotMatch(html, /bank-bin/);
  assert.match(bankSheet(e, { wins: [], today: '2026-12-06', saved: true }), /data-action="bank-bin"/);
});

test('bankSheet escapes user text', () => {
  const html = bankSheet(entry({ effort: '<b>hi</b>' }), { wins: [{ text: '<i>x</i>', fromId: 'q' }], today: '2026-12-06', saved: false });
  assert.match(html, /&lt;b&gt;hi&lt;\/b&gt;/);
  assert.match(html, /&lt;i&gt;x&lt;\/i&gt;/);
  assert.doesNotMatch(html, /<b>hi/);
});

test('bankDaySheet lists entries to edit and offers + Add more', () => {
  const e = entry({ effort: 'Pushed on' });
  const html = bankDaySheet('2026-12-06', [e], { today: '2026-12-06' });
  assert.match(html, new RegExp(`data-action="bank-edit" data-id="${e.id}"`));
  assert.match(html, /Pushed on/);
  assert.match(html, /data-action="bank-open" data-day="2026-12-06"[^>]*>\+ Add more</);
});

test('rereadSheet hides empty parts and shows More only when asked', () => {
  const e = entry({ effort: 'Kept going', success: [{ text: 'Sent it' }] });
  const html = rereadSheet([e], { more: false });
  assert.match(html, /Sun 6 Dec/);
  assert.match(html, /Kept going/);
  assert.match(html, /Sent it/);
  assert.doesNotMatch(html, /Progress/);
  assert.doesNotMatch(html, /bank-more/);
  assert.doesNotMatch(html, /bank-edit/);
  assert.match(rereadSheet([e], { more: true }), /data-action="bank-more"/);
});

test('rereadLink is empty with no entries', () => {
  assert.equal(rereadLink({ hasAny: false }), '');
  assert.match(rereadLink({ hasAny: true }), /data-action="bank-reread"[^>]*>🏦 Before you choose: you've done hard things →</);
});

test('sheet titles: Tonight for the current bank day, the date for any other', () => {
  const e = entry({});
  assert.match(bankSheet(e, { wins: [], today: '2026-12-06' }), /🏦 Tonight</);
  const other = bankSheet({ ...e, day: '2026-12-05' }, { wins: [], today: '2026-12-06' });
  assert.match(other, /🏦 Sat 5 Dec</);
  assert.doesNotMatch(other, /Last night/);
  assert.match(bankDaySheet('2026-12-06', [], { today: '2026-12-06' }), /🏦 Tonight</);
});

test('editing a saved entry offers extra wins unticked, keeps saved wins ticked', () => {
  const e = entry({ success: [{ text: 'Kept', fromId: 'k' }] });
  const html = bankSheet(e, { wins: [{ text: 'Not this', fromId: 'n' }], today: '2026-12-06', saved: true });
  assert.match(html, /<input type="checkbox" name="win" checked[^>]*data-from-id="k"/);
  assert.match(html, /<input type="checkbox" name="win" data-text="Not this"[^>]*data-from-id="n"/);
  const fresh = bankSheet(e, { wins: [{ text: 'Not this', fromId: 'n' }], today: '2026-12-06', saved: false });
  assert.match(fresh, /<input type="checkbox" name="win" checked[^>]*data-from-id="n"/);
});
