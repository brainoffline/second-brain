import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderPage, pageSnippet } from '../js/page.js';

test('headings, paragraphs and line breaks', () => {
  assert.equal(renderPage('# Big\n## Small\nOne\ntwo\n\nThree'), '<h2>Big</h2><h3>Small</h3><p>One<br>two</p><p>Three</p>');
});

test('bullets and numbered lists', () => {
  assert.equal(renderPage('- a\n- b\n1. c\n2. d'), '<ul><li>a</li><li>b</li></ul><ol><li>c</li><li>d</li></ol>');
  assert.equal(renderPage('4. d\n5. e'), '<ol start="4"><li>d</li><li>e</li></ol>', 'numbering carries on after a heading');
});

test('bold, italic, quotes and a rule', () => {
  assert.equal(renderPage('**Be** *kind*'), '<p><strong>Be</strong> <em>kind</em></p>');
  assert.equal(renderPage('> one\n> two\n---'), '<blockquote>one<br>two</blockquote><hr>');
});

test('everything typed is escaped', () => {
  assert.equal(renderPage('<img src=x onerror=alert(1)>'), '<p>&lt;img src=x onerror=alert(1)&gt;</p>');
  assert.equal(renderPage('- <b>"x"</b>'), '<ul><li>&lt;b&gt;&quot;x&quot;&lt;/b&gt;</li></ul>');
});

test('snippet is the first real line without formatting marks', () => {
  assert.equal(pageSnippet('---\n\n## **Habit 1**: Be proactive'), 'Habit 1: Be proactive');
  assert.equal(pageSnippet('x'.repeat(200), 20).length, 20);
  assert.equal(pageSnippet(''), '');
});

import { seedPages, SEED_PAGES } from '../js/inspiration-seed.js';
import { newPage } from '../js/model.js';

test('seed pages are added once, with an old timestamp any edit beats', () => {
  const now = new Date('2026-12-05T10:00:00Z');
  const added = seedPages([], now, newPage);
  assert.equal(added.length, SEED_PAGES.length);
  assert.equal(added[0].kind, 'inspiration');
  assert.ok(added[0].updatedAt < now.toISOString());
  assert.equal(seedPages(added, now, newPage).length, 0, 'not twice');
  const discarded = { ...added[0], kind: 'discarded' };
  assert.ok(!seedPages([discarded], now, newPage).some((p) => p.id === discarded.id), 'a deleted page stays deleted');
  assert.match(renderPage(added[0].body), /<ol>.*Be proactive.*<\/ol>/s);
});

test('seed pages keep their order, and a device that has the first gets the new one', () => {
  const now = new Date('2026-12-05T10:00:00Z');
  const all = seedPages([], now, newPage);
  assert.deepEqual(all.map((p) => p.id), ['inspiration-7-habits', 'inspiration-gtd', 'inspiration-atomic-habits', 'inspiration-be-kind']);
  assert.ok(all[0].createdAt < all[1].createdAt && all[1].createdAt < all[2].createdAt);
  const later = seedPages([all[0]], now, newPage);
  assert.deepEqual(later.map((p) => p.id), ['inspiration-gtd', 'inspiration-atomic-habits', 'inspiration-be-kind']);
  assert.equal(later[0].createdAt, all[1].createdAt);
});

test('the Be Kind page is an animated card, and editing keeps it one', async () => {
  const { updatePage } = await import('../js/model.js');
  const kind = seedPages([], new Date(), newPage).find((p) => p.id === 'inspiration-be-kind');
  assert.equal(kind.card, 'kind');
  assert.equal(seedPages([], new Date(), newPage).find((p) => p.id === 'inspiration-gtd').card, undefined);
  assert.equal(updatePage(kind, { title: 'Be kind', body: 'x' }, new Date()).card, 'kind');
});
