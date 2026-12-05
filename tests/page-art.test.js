import { test } from 'node:test';
import assert from 'node:assert/strict';
import { artFor, pageArt } from '../js/page-art.js';
import { inspire, pageSheet } from '../js/views.js';
import { newPage } from '../js/model.js';

const NOW = new Date('2026-12-05T10:00:00Z');

test('each built-in page has its own picture, even without a card field', () => {
  assert.equal(artFor({ id: 'inspiration-7-habits' }), 'habits');
  assert.equal(artFor({ id: 'inspiration-gtd' }), 'gtd');
  assert.equal(artFor({ id: 'inspiration-atomic-habits' }), 'atomic');
  assert.equal(artFor({ id: 'inspiration-be-kind', card: 'kind' }), 'kind');
});

test('other pages use their photo or drawing, else the sun', () => {
  assert.equal(artFor({ id: 'x', media: { type: 'photo', file: 'p.jpg' } }), 'photo');
  assert.equal(artFor({ id: 'x', media: { type: 'audio', file: 'a.m4a' } }), 'sun');
  assert.equal(artFor({ id: 'x' }), 'sun');
  assert.equal(pageArt({ id: 'x', media: { type: 'photo', file: 'p.jpg' } }, '<img>').html, '<img>');
  for (const id of ['inspiration-7-habits', 'inspiration-gtd', 'inspiration-atomic-habits', 'inspiration-be-kind', 'y']) {
    assert.match(pageArt({ id }).html, /^<svg class="art"/);
  }
});

test('the Inspire tab shows cards with pictures, no random or new-page buttons, no summary line', () => {
  const pages = [
    { ...newPage({ title: 'Getting Things Done', body: 'My head is for having ideas' }, NOW, 'inspiration-gtd') },
    { ...newPage({ title: 'Mine <b>', body: 'Secret summary' }, NOW, 'p2') },
  ];
  const html = inspire(pages);
  assert.ok(!html.includes('page-random'));
  assert.ok(!html.includes('page-new'));
  assert.ok(!html.includes('Secret summary'));
  assert.equal((html.match(/class="ins-card art-/g) ?? []).length, 2);
  assert.ok(html.includes('art-gtd') && html.includes('art-sun'));
  assert.ok(html.includes('Mine &lt;b&gt;'), 'titles are escaped');
});

test('a page opens with the same picture as its card', () => {
  const page = newPage({ title: 'Atomic Habits', body: '# x' }, NOW, 'inspiration-atomic-habits');
  assert.match(pageSheet(page, [page]), /ins-banner art-atomic/);
});
