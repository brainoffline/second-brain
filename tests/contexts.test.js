import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_CONTEXTS, TAG_CONTEXTS, contextList, addContext, updateContext, removeContext, contextById } from '../js/contexts.js';

test('defaults are the five GTD contexts', () => {
  assert.deepEqual(DEFAULT_CONTEXTS.map((c) => c.id), ['phone', 'computer', 'home', 'work', 'errands']);
  assert.deepEqual(DEFAULT_CONTEXTS.map((c) => c.emoji), ['📞', '💻', '🏠', '🏢', '🛒']);
});

test('tag contexts cover the five tag areas', () => {
  assert.deepEqual(Object.keys(TAG_CONTEXTS), ['home', 'work', 'money', 'people', 'health']);
  for (const [k, c] of Object.entries(TAG_CONTEXTS)) assert.equal(c.id, k);
});

test('settings list wins over defaults', () => {
  const list = contextList({ contexts: [{ id: 'x', emoji: '🎸', name: 'Guitar' }] });
  assert.equal(list.length, 1);
  assert.equal(contextList({}), DEFAULT_CONTEXTS);
  assert.equal(contextList(undefined), DEFAULT_CONTEXTS);
});

test('adding makes a unique id', () => {
  const out = addContext(DEFAULT_CONTEXTS, { emoji: '📞', name: 'Phone' });
  assert.equal(out.at(-1).id, 'phone-2');
  assert.equal(addContext(out, { emoji: '📞', name: 'Phone' }).at(-1).id, 'phone-3');
  assert.equal(addContext([], { emoji: '🎸', name: ' Guitar Room! ' }).at(0).id, 'guitar-room');
  assert.equal(DEFAULT_CONTEXTS.length, 5);
});

test('update and remove', () => {
  const before = JSON.stringify(DEFAULT_CONTEXTS);
  const up = updateContext(DEFAULT_CONTEXTS, 'home', { emoji: '🏡', name: 'House' });
  assert.deepEqual(up.find((c) => c.id === 'home'), { id: 'home', emoji: '🏡', name: 'House' });
  const rm = removeContext(DEFAULT_CONTEXTS, 'home');
  assert.equal(rm.length, 4);
  assert.ok(!rm.some((c) => c.id === 'home'));
  assert.equal(JSON.stringify(DEFAULT_CONTEXTS), before);
});

test('contextById finds or returns null', () => {
  assert.equal(contextById(DEFAULT_CONTEXTS, 'work').name, 'Work');
  assert.equal(contextById(DEFAULT_CONTEXTS, 'nope'), null);
});
