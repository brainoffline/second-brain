process.env.TZ = 'Europe/London';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_STRENGTHS, setHidden, evidence } from '../js/strengths.js';
import { newWin, editWin } from '../js/menu.js';
import { newBank, editBank } from '../js/bank.js';
import {
  strengthChips, atlasCard, atlasScreen, evidenceSheet, strengthsSheet,
} from '../js/views/strengths.js';

const now = new Date(2026, 11, 7, 10);
const rand = () => 0.5;
let n = 0;
const win = (fields, strengths = []) => ({ ...editWin(newWin(fields, now, { rand }), { strengths }, now), id: `w${n++}` });
const entry = (day, strengths, effort = 'kept going') => ({ ...editBank(newBank(now, { day, rand }), { effort, strengths }, now), id: `b${n++}` });
const strip = (html) => html.replace(/<[^>]*>/g, ' ');
const L = DEFAULT_STRENGTHS;

test('strengthChips: visible strengths plus a selected hidden one, ticked, with the label', () => {
  const list = setHidden(setHidden(L, 'humour', true), 'energy', true);
  const html = strengthChips(list, ['humour', 'courage'], { label: 'Which strength?' });
  assert.match(html, /<legend class="field-label">Which strength\?<\/legend>/);
  assert.match(html, /<input type="checkbox" name="strength" value="courage" checked>/);
  assert.match(html, /<input type="checkbox" name="strength" value="humour" checked>/);
  assert.match(html, /<input type="checkbox" name="strength" value="persistence">/);
  assert.doesNotMatch(html, /value="energy"/);
  assert.match(html, /data-action="strengths-edit"[^>]*>Edit strengths</);
  assert.match(strengthChips(L, [], { label: 'What strength did today take?' }), /What strength did today take\?/);
});

test('atlasCard opens the atlas', () => {
  assert.match(atlasCard(), /data-action="atlas-open"[\s\S]*🧭 Strength Atlas/);
});

test('atlasScreen orders by use, sizes the top, names the top two', () => {
  const items = [win({ text: 'a' }, ['persistence', 'problem-solving']), win({ text: 'b' }, ['persistence', 'problem-solving', 'humour']), win({ text: 'c' }, ['persistence'])];
  const html = atlasScreen(items, L, now, 'lately');
  assert.match(html, /class="search-back" data-action="atlas-close"/);
  assert.match(html, /<h2>🧭 Strength Atlas<\/h2>/);
  assert.match(html, /Shows up most: Persistence, Problem-solving/);
  assert.match(html, /class="atlas-strength tier-1" data-action="atlas-strength" data-id="persistence"/);
  assert.match(html, /class="atlas-strength tier-2" data-action="atlas-strength" data-id="problem-solving"/);
  assert.ok(html.indexOf('data-id="persistence"') < html.indexOf('data-id="humour"'));
  assert.match(html, /data-action="atlas-window" data-window="lately" aria-pressed="true"/);
  assert.match(html, /data-action="atlas-window" data-window="all" aria-pressed="false"/);
});

test('atlas shows no counts', () => {
  const items = [...[1, 2, 3, 4, 5].map(() => win({ text: 'x', when: null }, ['courage'])), entry('2026-12-01', ['humour'])];
  for (const w of ['lately', 'all']) assert.ok(!/\d/.test(strip(atlasScreen(items, L, now, w))), strip(atlasScreen(items, L, now, w)));
});

test('Lately empty: toggle stays, message is about tagging', () => {
  const html = atlasScreen([win({ text: 'o', when: '2025-01-01' }, ['courage'])], L, now, 'lately');
  assert.match(html, /Your recent wins haven't been tagged yet\. All along shows everything\./);
  assert.match(html, /data-window="all"/);
  assert.doesNotMatch(html, /Shows up most/);
});

test('no tags at all: no toggle, the start line', () => {
  const html = atlasScreen([win({ text: 'untagged' })], L, now, 'all');
  assert.match(html, /Tag a win or tonight's bank entry with a strength, and your Atlas will grow here\./);
  assert.doesNotMatch(html, /atlas-window|atlas-strength/);
});

test('evidenceSheet lists wins and bank entries, newest first, dates only in .when', () => {
  const a = win({ text: 'Fixed the boiler', when: '2026-10-01' }, ['courage']);
  const b = entry('2026-12-02', ['courage'], '');
  const b2 = { ...editBank(b, { success: [{ text: 'Rang the bank' }] }, now) };
  const html = evidenceSheet(L.find((s) => s.id === 'courage'), evidence([a, b2], 'courage'));
  assert.match(html, /class="sheet-body atlas-evidence" data-strength="courage"/);
  assert.match(html, /Courage/);
  assert.match(html, new RegExp(`data-action="atlas-bank" data-id="${b2.id}"`));
  assert.match(html, new RegExp(`data-action="atlas-win" data-id="${a.id}"`));
  assert.ok(html.indexOf('Rang the bank') < html.indexOf('Fixed the boiler'));
  assert.match(html, /1 Oct 2026/);
  assert.match(html, /data-action="close"/);
  assert.ok(!/\d/.test(strip(html.replace(/<span class="when">[^<]*<\/span>/g, ''))));
});

test('strengthsSheet: rename inputs, Hide/Show toggle, add', () => {
  const html = strengthsSheet([{ id: 'courage', name: 'Courage' }, { id: 'humour', name: 'Humour', hidden: true }]);
  assert.match(html, /data-form="strengths"/);
  assert.match(html, /<input name="name" value="Courage"/);
  assert.match(html, /data-action="strength-hide" data-index="0" aria-pressed="false"[^>]*>Hide</);
  assert.match(html, /class="ctx-row is-hidden"[\s\S]*data-action="strength-hide" data-index="1" aria-pressed="true"[^>]*>Show</);
  assert.match(html, /data-action="strength-add"/);
  assert.match(html, /type="submit"/);
});

test('escapes user text', () => {
  const list = [{ id: 'x', name: '<b>x</b>' }];
  const w = win({ text: '<i>w</i>' }, ['x']);
  assert.doesNotMatch(strengthChips(list, [], { label: 'L' }), /<b>x/);
  assert.doesNotMatch(atlasScreen([w], list, now, 'all'), /<b>x/);
  assert.doesNotMatch(evidenceSheet(list[0], [w]), /<b>x|<i>w/);
  assert.doesNotMatch(strengthsSheet(list), /<b>x/);
});

import { winSheet } from '../js/views/menu.js';
import { bankSheet } from '../js/views/bank.js';

test('winSheet offers strength chips under Biggest only when given the list', () => {
  const w = win({ text: 'Booked movers' }, ['courage']);
  const html = winSheet(w, { strengths: L });
  assert.match(html, /Which strength\?/);
  assert.match(html, /value="courage" checked/);
  assert.ok(html.indexOf('name="biggest"') < html.indexOf('Which strength?'));
  assert.doesNotMatch(winSheet(w), /strength-chips/);
});

test('bankSheet asks what strength today took, last before the buttons', () => {
  const e = entry('2026-12-07', ['humour']);
  const html = bankSheet(e, { today: '2026-12-07', strengths: L });
  assert.match(html, /What strength did today take\?/);
  assert.match(html, /value="humour" checked/);
  assert.ok(html.indexOf('name="progress"') < html.indexOf('What strength') && html.indexOf('What strength') < html.indexOf('bank-save'));
  assert.doesNotMatch(bankSheet(e, { today: '2026-12-07' }), /strength-chips/);
});

import { inspire } from '../js/views.js';

test('inspire shows the Atlas card right after the Winning Menu card', () => {
  const html = inspire([]);
  const [m, a, s] = ['menu-open', 'atlas-open', '🛠 Systems'].map((t) => html.indexOf(t));
  assert.ok(m >= 0 && m < a && a < s, String([m, a, s]));
});

import { sheetEntry } from '../js/bank.js';

test('bank round trip: offered wins left unticked stay unticked', () => {
  const e = entry('2026-12-07', [], '');
  const wins = [{ text: 'Rang the dentist', fromId: 't1' }, { text: 'Walked', fromId: 't2' }];
  const html = bankSheet(e, { wins, today: '2026-12-07', unticked: ['t2'] });
  assert.match(html, /name="win" checked data-text="Rang the dentist"/);
  assert.match(html, /name="win" data-text="Walked"/);
});

test('bank round trip: an edited saved entry shows the draft, nothing saved', () => {
  const saved = entry('2026-12-06', [], 'stored');
  const draft = editBank(saved, { effort: 'typed, not saved' }, now);
  assert.equal(sheetEntry(saved, { draft, edited: true }), draft);
  assert.equal(sheetEntry(saved, { draft: saved }), saved);
  assert.equal(sheetEntry(undefined, { draft }), draft);
});
