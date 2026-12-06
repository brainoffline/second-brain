import { test } from 'node:test';
import assert from 'node:assert/strict';
import { header, accountsSheet } from '../js/views.js';

test('the header has an Accounts button next to search', () => {
  const html = header({ svg: '' }, new Date('2026-12-06T09:00:00'), '');
  assert.match(html, /class="hero-accounts" data-action="accounts-open" aria-label="Accounts"/);
  assert.match(html, /data-action="search-open"/);
});

test('signed in to both: each offers Sign out', () => {
  const html = accountsSheet({ ms: { available: true, signedIn: true }, google: { available: true, signedIn: true } });
  assert.match(html, /OneDrive[\s\S]*Signed in[\s\S]*data-action="ms-signout"/);
  assert.match(html, /Google Calendar[\s\S]*Connected[\s\S]*data-action="google-signout"/);
  assert.doesNotMatch(html, /data-action="ms-signin"|data-action="google-connect"/);
  assert.match(html, /stay on this device/);
});

test('signed out of both: each offers Sign in', () => {
  const html = accountsSheet({ ms: { available: true, signedIn: false }, google: { available: true, signedIn: false } });
  assert.match(html, /Not signed in[\s\S]*data-action="ms-signin"/);
  assert.match(html, /Not connected[\s\S]*data-action="google-connect"/);
  assert.doesNotMatch(html, /signout/);
});

test('OneDrive needing a fresh sign-in says so and offers both', () => {
  const html = accountsSheet({ ms: { available: true, signedIn: true, problem: true }, google: { available: false } });
  assert.match(html, /Needs signing in again/);
  assert.match(html, /data-action="ms-signin"/);
  assert.match(html, /data-action="ms-signout"/);
  assert.doesNotMatch(html, /Google Calendar/, 'a service not set up is left out');
});

test('nothing set up: says data stays on this device', () => {
  const html = accountsSheet({ ms: { available: false }, google: { available: false } });
  assert.match(html, /Saved on this device only/);
});

test('an expired Google token says it reconnects on the next calendar action', () => {
  const html = accountsSheet({ ms: { available: false }, google: { available: true, signedIn: true, expired: true } });
  assert.match(html, /Expired — reconnects on your next calendar action/);
  assert.doesNotMatch(html, />Connected</);
  assert.match(html, /data-action="google-signout"/);
});
