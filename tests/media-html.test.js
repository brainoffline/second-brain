import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mediaHtml } from '../js/views.js';
import { ideaMedia } from '../js/views/task-fields.js';

const photo = { id: 'p1', media: { type: 'photo', file: 'p1.jpg' } };
const drawing = { id: 'd1', media: { type: 'drawing', file: 'd1.png' } };

test('a photo opens the viewer when tapped', () => {
  const html = mediaHtml(photo);
  assert.match(html, /<button type="button" class="media-view" data-action="image-view" data-id="p1"[^>]*>\s*<img class="media" alt="Photo" data-media="p1.jpg"><\/button>/);
  assert.doesNotMatch(html, /drawing-edit/);
});

test('a drawing still edits on tap and has a separate ⤢ viewer button', () => {
  const html = mediaHtml(drawing);
  assert.match(html, /<button type="button" class="media-edit" data-action="drawing-edit" data-id="d1"[^>]*>\s*<img class="media" alt="Drawing" data-media="d1.png">/);
  const zoom = html.match(/<button[^>]*class="media-zoom"[^>]*>/)?.[0];
  assert.ok(zoom, 'has a ⤢ button');
  assert.match(zoom, /data-action="image-view" data-id="d1"/);
  assert.ok(html.indexOf('media-zoom') > html.indexOf('</button>'), '⤢ is outside the edit button');
});

test('in processing a drawing is a plain picture plus ⤢', () => {
  const html = ideaMedia(drawing);
  assert.doesNotMatch(html, /drawing-edit/);
  assert.match(html, /class="media-zoom" data-action="image-view" data-id="d1"/);
});
