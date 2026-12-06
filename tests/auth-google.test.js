import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createGoogleAuth } from '../js/auth-google.js';

function memoryStorage() {
  const data = new Map();
  return {
    data,
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => data.set(k, String(v)),
    removeItem: (k) => data.delete(k),
  };
}

let local;
let session;
let requested;
beforeEach(() => {
  local = memoryStorage();
  session = memoryStorage();
  requested = [];
  globalThis.localStorage = local;
  globalThis.sessionStorage = session;
  // A stand-in for Google Identity Services that grants a one-hour token.
  globalThis.google = { accounts: { oauth2: { initTokenClient: ({ callback }) => ({
    requestAccessToken: (opts) => { requested.push(opts); callback({ access_token: 'G1', expires_in: 3600 }); },
  }) } } };
});

test('the Google token is kept in localStorage, so it outlives the tab', async () => {
  const auth = createGoogleAuth({ clientId: 'C' });
  await auth.connect();
  assert.ok(local.getItem('google.token'));
  assert.equal(session.getItem('google.token'), null);
  assert.equal(await createGoogleAuth({ clientId: 'C' }).getToken(), 'G1');
  assert.deepEqual(requested, [{ prompt: '' }], 'no consent screen when already allowed');
});

test('an expired token is not used, but the app remembers Google was connected', () => {
  local.setItem('google.token', JSON.stringify({ access: 'OLD', expiresAt: Date.now() - 1000 }));
  const auth = createGoogleAuth({ clientId: 'C' });
  assert.equal(auth.hasToken(), false);
  assert.equal(auth.wasConnected(), true);
});

test('Google signOut forgets the token on this device', async () => {
  const auth = createGoogleAuth({ clientId: 'C' });
  await auth.connect();
  local.setItem('other', 'keep');
  auth.signOut();
  assert.equal(auth.hasToken(), false);
  assert.equal(auth.wasConnected(), false);
  assert.equal(local.getItem('other'), 'keep');
});
