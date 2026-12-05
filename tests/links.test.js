import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeUrl, isJustUrl, domainOf, newItem } from '../js/model.js';

const at = (h) => new Date(2026, 11, 5, h);

test('pasted addresses are tidied into full links', () => {
  assert.equal(normalizeUrl('example.com/a'), 'https://example.com/a');
  assert.equal(normalizeUrl('  https://www.bbc.co.uk/news  '), 'https://www.bbc.co.uk/news');
  assert.equal(normalizeUrl('http://x.org'), 'http://x.org/');
  assert.equal(normalizeUrl('Look at this https://a.io/page?x=1. Great'), 'https://a.io/page?x=1');
  assert.equal(normalizeUrl('(see https://a.io/b)'), 'https://a.io/b');
});

test('things that are not web links are refused', () => {
  for (const bad of ['', '   ', 'hello', 'javascript:alert(1)', 'mailto:a@b.com', 'ftp://x.org', 'two words.com here']) {
    assert.equal(normalizeUrl(bad), null, bad);
  }
});

test('only text that is just an address counts as a link capture', () => {
  assert.ok(isJustUrl('example.com'));
  assert.ok(isJustUrl('https://example.com/a?b=c'));
  assert.ok(!isJustUrl('Book car service'));
  assert.ok(!isJustUrl('read https://example.com later'));
  assert.ok(!isJustUrl('Dr.'));
});

test('domain drops www', () => {
  assert.equal(domainOf('https://www.example.com/x'), 'example.com');
  assert.equal(domainOf('nonsense'), '');
});

test('an inbox item that is an address can be sorted into Links', async () => {
  const { sortItem } = await import('../js/model.js');
  const link = sortItem(newItem({ text: 'example.com/guide' }, at(9), 'i1'), 'link', at(10));
  assert.equal(link.kind, 'link');
  assert.equal(link.url, 'https://example.com/guide');
  assert.equal(link.text, '');
});
