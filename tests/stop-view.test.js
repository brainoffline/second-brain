process.env.TZ = 'Europe/London';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newSetback, editSetback, newSystem, markWorking, restSystem, newCheckTask } from '../js/stop.js';
import { stopLink, stopSheet, systemsSection, systemSheet, setbackSheet, systemCard, checkCard } from '../js/views/stop.js';
import { stillWantCard, } from '../js/views/tasks.js';
import { inspire } from '../js/views.js';
import { newTask } from '../js/tasks.js';

const now = new Date(2026, 11, 7, 10);
const rand = () => 0.5;
const draft = (patch = {}) => editSetback(newSetback(now, { rand }), patch, now);
const sys = (text, obstacles = ['memory']) => newSystem(text, obstacles, now, { rand });
const opts = (o = {}) => ({ step: 'story', matches: [], choice: { kind: 'new', text: '' }, checkBack: false, nudge: false, ...o });

test('stopLink opens the flow', () => {
  assert.match(stopLink(), /data-action="stop-open"[^>]*>🛑 Something went wrong\?</);
});

test('stopSheet story step asks what your head is telling you', () => {
  const html = stopSheet(draft(), opts());
  assert.match(html, /data-form="stop" data-step="story"/);
  assert.match(html, /What's your head telling you\?/);
  assert.match(html, /Get it out of your head\. You don't have to believe it\./);
  assert.match(html, /data-action="stop-next"/);
  assert.match(html, /data-action="stop-skip"/);
});

test('stopSheet facts step shows the nudge only when asked', () => {
  const plain = stopSheet(draft(), opts({ step: 'facts' }));
  assert.match(plain, /What would a camera have seen\?/);
  assert.doesNotMatch(plain, /That sounds like the story\./);
  assert.match(stopSheet(draft(), opts({ step: 'facts', nudge: true })), /That sounds like the story\. What actually happened\?/);
  assert.match(stopSheet(draft(), opts({ step: 'facts', taskText: 'Ring the dentist' })), /placeholder="e\.g\. I didn&#39;t get to &quot;Ring the dentist&quot; this week"/);
});

test('stopSheet obstacle step has six chips, pressed for chosen ones', () => {
  const html = stopSheet(draft({ obstacles: ['time'] }), opts({ step: 'obstacle' }));
  assert.equal((html.match(/data-action="stop-obstacle"/g) ?? []).length, 6);
  assert.match(html, /data-id="time" aria-pressed="true"/);
  assert.match(html, /data-id="memory" aria-pressed="false"/);
});

test('stopSheet system step offers adjust for a match and examples for the obstacles', () => {
  const s = sys('keys in the bowl');
  const html = stopSheet(draft({ obstacles: ['memory'] }), opts({ step: 'system', matches: [s, sys('other')] }));
  assert.match(html, new RegExp(`data-action="stop-choice" data-choice="adjust" data-id="${s.id}"`));
  assert.match(html, /Adjust <b>keys in the bowl<\/b> → v2/);
  assert.match(html, /data-action="stop-more-systems"[^>]*>Different system…</);
  assert.match(html, /System v1: what could catch this next time\?/);
  assert.match(html, /data-action="stop-example"[^>]*>Keys in one bowl by the door</);
  assert.match(html, /name="checkBack"/);
  assert.match(html, /Check back in a week/);
  assert.doesNotMatch(stopSheet(draft({ obstacles: ['memory'] }), opts({ step: 'system', matches: [s] })), /stop-more-systems/);
});

test('stopSheet friend step has the closing question and Save', () => {
  const html = stopSheet(draft(), opts({ step: 'friend' }));
  assert.match(html, /What would you say to a friend who did this\?/);
  assert.match(html, /data-action="stop-save"/);
});

test('systemsSection: empty line with no systems, no digits in it; resting under details', () => {
  const empty = systemsSection([]);
  assert.match(empty, /🛠 Systems/);
  assert.match(empty, /Systems you build after a setback live here\./);
  assert.ok(!/\d/.test(empty.replace(/<[^>]*>/g, '')));
  const a = sys('keys in the bowl');
  const r = restSystem(sys('timer'), now);
  const html = systemsSection([a, r]);
  assert.match(html, new RegExp(`data-action="system-open" data-id="${a.id}"`));
  assert.match(html, /<details[^>]*>\s*<summary>Resting<\/summary>[\s\S]*timer/);
});

test('systemCard shows the version and Working since', () => {
  const html = systemCard(markWorking(sys('keys in the bowl'), now));
  assert.match(html, /v1/);
  assert.match(html, /Memory/);
  assert.match(html, /Working since Mon 7 Dec/);
});

test('systemSheet never shows a setback\'s story', () => {
  const s = sys('keys in the bowl');
  const sb = { ...draft({ story: 'SECRET STORY', facts: 'keys not on the hook' }), systemId: s.id };
  const html = systemSheet(s, { setbacks: [sb], adjusting: false });
  assert.doesNotMatch(html, /SECRET STORY/);
  assert.match(html, /keys not on the hook/);
  for (const a of ['system-adjust', 'system-working', 'system-rest', 'system-bin']) assert.match(html, new RegExp(`data-action="${a}"`));
  assert.match(html, /Adjust → v2/);
  assert.match(systemSheet(restSystem(s, now), { setbacks: [] }), /data-action="system-wake"/);
  const adj = systemSheet(s, { setbacks: [], adjusting: true });
  assert.match(adj, /name="systemText"/);
  assert.match(adj, /name="learned"/);
  assert.match(adj, /data-action="system-adjust-save"/);
});

test('setbackSheet folds the story', () => {
  const s = sys('keys in the bowl');
  const html = setbackSheet({ ...draft({ story: 'I always lose them', facts: 'not on hook', obstacles: ['memory'], friend: 'it happens' }), systemId: s.id }, { system: s });
  assert.match(html, /<details[^>]*>\s*<summary>Show what my head said<\/summary>[\s\S]*I always lose them[\s\S]*<\/details>/);
  assert.match(html, /not on hook/);
  assert.match(html, /it happens/);
  assert.match(html, /data-action="setback-bin"/);
});

test('stillWantCard shows the stop line on a normal task and the check card (no stop line) on a check task', () => {
  const old = new Date(2026, 10, 1, 10);
  const task = newTask({ text: 'Ring the dentist', timeframe: 'today' }, old, 't1');
  const html = stillWantCard(task, now, {});
  assert.match(html, /data-action="stop-open" data-task="t1"[^>]*>Feeling bad about this one\? Stop the story →</);
  const s = sys('keys in the bowl');
  const check = newCheckTask(s, old, 'chk');
  const card = stillWantCard(check, now, { system: s });
  assert.match(card, /How's it going\?/);
  assert.match(card, /keys in the bowl/);
  for (const c of ['working', 'adjust', 'rest', 'week']) assert.match(card, new RegExp(`data-action="check" data-choice="${c}" data-id="chk"`));
  assert.match(card, />Ask me next week</);
  assert.doesNotMatch(card, /stop-open/);
  assert.equal(checkCard(check, s, now), card);
});

test('inspire lists Systems before Inspiration', () => {
  const html = inspire([sys('keys in the bowl')]);
  assert.ok(html.indexOf('🛠 Systems') < html.indexOf('Inspiration'));
});

test('user text is escaped', () => {
  const s = sys('<b>x</b>');
  assert.match(systemCard(s), /&lt;b&gt;x&lt;\/b&gt;/);
  assert.doesNotMatch(setbackSheet(draft({ facts: '<i>f</i>' }), { system: null }), /<i>f/);
  assert.doesNotMatch(stopSheet(draft({ story: '<i>s</i>' }), opts()), /<i>s/);
});

import { stopFocus } from '../js/views/stop.js';

test('a check task whose system is gone never offers Stop the story', () => {
  const s = sys('keys in the bowl');
  const check = newCheckTask(s, new Date(2026, 10, 1, 10), 'chk');
  const html = stillWantCard(check, now, { system: null });
  assert.match(html, /Still want this\?/);
  assert.doesNotMatch(html, /stop-open/);
});

test('stopFocus: a text box on writing steps, nothing on the obstacle step', () => {
  assert.equal(stopFocus('story'), 'textarea[name="story"]');
  assert.equal(stopFocus('facts'), 'textarea[name="facts"]');
  assert.equal(stopFocus('obstacle'), null);
  assert.equal(stopFocus('system'), 'textarea[name="systemText"]');
  assert.equal(stopFocus('friend'), 'textarea[name="friend"]');
});

test('systemsSection lists past setbacks folded, newest first, facts not story, no count', () => {
  const older = { ...draft({ story: 'I always forget', facts: 'left keys', obstacles: ['memory'] }), id: 'setback-a', at: '2026-12-01T10:00:00.000Z', day: '2026-12-01' };
  const newer = { ...draft({ story: 'never again', obstacles: ['starting'] }), id: 'setback-b', at: '2026-12-06T10:00:00.000Z', day: '2026-12-06' };
  const binned = { ...draft({ facts: 'gone' }), id: 'setback-c', binnedAt: now.toISOString() };
  const html = systemsSection([older, newer, binned]);
  assert.match(html, /<details class="systems-resting setbacks-past">\s*<summary>Past setbacks<\/summary>/);
  assert.ok(html.indexOf('setback-b') < html.indexOf('setback-a'));
  assert.match(html, /left keys/);
  assert.match(html, /Starting/);
  assert.doesNotMatch(html, /always forget|never again|gone/);
  assert.doesNotMatch(html.slice(html.indexOf('setbacks-past')), /<summary>[^<]*\d/);
  assert.doesNotMatch(systemsSection([]), /setbacks-past/);
});

test('setbackSheet offers Edit; editing shows a form with the story folded', () => {
  const s = draft({ story: 'I am useless', facts: 'missed it', obstacles: ['time'], friend: 'be kind' });
  assert.match(setbackSheet(s), /data-action="setback-edit" data-id="[^"]+">Edit</);
  const html = setbackSheet(s, { editing: true });
  assert.match(html, /data-form="setback-edit"/);
  assert.match(html, /<textarea name="facts"[^>]*>missed it</);
  assert.match(html, /data-action="setback-obstacle" data-id="time" aria-pressed="true"/);
  assert.match(html, /data-action="setback-obstacle" data-id="memory" aria-pressed="false"/);
  assert.match(html, /<details class="setback-story"><summary>What my head said<\/summary>\s*<textarea name="story"[^>]*>I am useless</);
  assert.match(html, /data-action="setback-edit-save"/);
  assert.doesNotMatch(setbackSheet(draft({ facts: '<b>x</b>' }), { editing: true }), /<b>x/);
});
