import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeUrl, isJustUrl, domainOf, newLink, updateLink, linkList, newItem } from '../js/model.js';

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

test('links are created, edited, searched and listed newest first', () => {
  const a = newLink({ url: 'https://a.io/', title: ' Alpha ', note: 'design ideas' }, at(9), 'a');
  assert.equal(a.kind, 'link');
  assert.equal(a.text, 'Alpha');
  const b = newLink({ url: 'https://recipes.example.com/soup' }, at(10), 'b');
  const edited = updateLink(a, { url: 'https://a.io/new', title: 'Alpha 2', note: '' }, at(11));
  assert.equal(edited.url, 'https://a.io/new');
  assert.equal(edited.createdAt, a.createdAt);
  const all = [a, b, newItem({ text: 'not a link' }, at(8), 'n')];
  assert.deepEqual(linkList(all).map((l) => l.id), ['b', 'a']);
  assert.deepEqual(linkList(all, 'DESIGN').map((l) => l.id), ['a']);
  assert.deepEqual(linkList(all, 'soup recipes').map((l) => l.id), ['b']);
  assert.deepEqual(linkList(all, 'nothing'), []);
});

test('an inbox item that is an address can be sorted into Links', async () => {
  const { sortItem } = await import('../js/model.js');
  const link = sortItem(newItem({ text: 'example.com/guide' }, at(9), 'i1'), 'link', at(10));
  assert.equal(link.kind, 'link');
  assert.equal(link.url, 'https://example.com/guide');
  assert.equal(link.text, '');
});
