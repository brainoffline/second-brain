import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMsAuth } from '../js/auth-ms.js';

function env({ search = '', tokenReplies = [], data = new Map() } = {}) {
  const storage = {
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => data.set(k, String(v)),
    removeItem: (k) => data.delete(k),
  };
  const location = { origin: 'https://example.github.io', pathname: '/brain/', search, assigned: null,
    assign(url) { this.assigned = url; } };
  const history = { replaced: null, replaceState(_s, _t, url) { this.replaced = url; } };
  const calls = [];
  const fetch = async (url, options) => {
    calls.push({ url, body: new URLSearchParams(options.body) });
    const reply = tokenReplies.shift() ?? { status: 500, body: {} };
    return { ok: reply.status === 200, status: reply.status, json: async () => reply.body };
  };
  let clock = 1_000_000;
  const auth = createMsAuth({
    clientId: 'CLIENT', fetch, storage, location, history, now: () => clock,
  });
  return { auth, storage, data, location, history, calls, tick: (ms) => { clock += ms; } };
}

const TOKENS = { access_token: 'AT1', refresh_token: 'RT1', expires_in: 3600 };

test('signIn redirects to the Microsoft consumer sign-in with PKCE, its own folder read-write and the rest read-only', async () => {
  const { auth, location, storage } = env();
  await auth.signIn();
  const url = new URL(location.assigned);
  assert.equal(url.origin + url.pathname, 'https://login.microsoftonline.com/consumers/oauth2/v2.0/authorize');
  assert.equal(url.searchParams.get('client_id'), 'CLIENT');
  assert.equal(url.searchParams.get('response_type'), 'code');
  assert.equal(url.searchParams.get('redirect_uri'), 'https://example.github.io/brain/');
  assert.equal(url.searchParams.get('scope'), 'Files.ReadWrite.AppFolder Files.Read offline_access');
  assert.equal(url.searchParams.get('code_challenge_method'), 'S256');
  assert.ok(url.searchParams.get('code_challenge').length >= 43);
  assert.equal(url.searchParams.get('state'), storage.getItem('ms.state'));
});

test('handleRedirect exchanges the code, stores tokens and cleans the address bar', async () => {
  const first = env();
  await first.auth.signIn();
  const state = first.storage.getItem('ms.state');
  const verifier = first.storage.getItem('ms.verifier');

  const second = env({ search: `?code=CODE&state=${state}`, tokenReplies: [{ status: 200, body: TOKENS }] });
  second.storage.setItem('ms.state', state);
  second.storage.setItem('ms.verifier', verifier);
  assert.equal(second.auth.isSignedIn(), false);
  await second.auth.handleRedirect();

  assert.equal(second.auth.isSignedIn(), true);
  assert.equal(await second.auth.getToken(), 'AT1');
  assert.equal(second.history.replaced, '/brain/');
  const { url, body } = second.calls[0];
  assert.equal(url, 'https://login.microsoftonline.com/consumers/oauth2/v2.0/token');
  assert.equal(body.get('grant_type'), 'authorization_code');
  assert.equal(body.get('code'), 'CODE');
  assert.equal(body.get('code_verifier'), verifier);
  assert.equal(body.get('client_id'), 'CLIENT');
});

test('handleRedirect ignores a code whose state does not match', async () => {
  const { auth, storage, calls } = env({ search: '?code=CODE&state=WRONG' });
  storage.setItem('ms.state', 'RIGHT');
  await auth.handleRedirect();
  assert.equal(auth.isSignedIn(), false);
  assert.equal(calls.length, 0);
});

async function signedIn(tokenReplies) {
  const e = env({ search: '?code=CODE&state=S', tokenReplies: [{ status: 200, body: TOKENS }, ...tokenReplies] });
  e.storage.setItem('ms.state', 'S');
  e.storage.setItem('ms.verifier', 'V');
  await e.auth.handleRedirect();
  return e;
}

test('getToken reuses a live token and refreshes an expired one', async () => {
  const e = await signedIn([{ status: 200, body: { access_token: 'AT2', refresh_token: 'RT2', expires_in: 3600 } }]);
  assert.equal(await e.auth.getToken(), 'AT1');
  assert.equal(e.calls.length, 1);
  e.tick(3600 * 1000);
  assert.equal(await e.auth.getToken(), 'AT2');
  assert.equal(e.calls[1].body.get('grant_type'), 'refresh_token');
  assert.equal(e.calls[1].body.get('refresh_token'), 'RT1');
});

test('a rejected refresh gives an auth error and keeps the person marked as signed in before', async () => {
  const e = await signedIn([{ status: 400, body: { error: 'invalid_grant' } }]);
  e.tick(3600 * 1000);
  await assert.rejects(e.auth.getToken(), (error) => error.code === 'auth');
  assert.equal(e.auth.isSignedIn(), true);
});

test('getToken without ever signing in gives an auth error', async () => {
  const { auth } = env();
  await assert.rejects(auth.getToken(), (error) => error.code === 'auth');
});

const MIN = 60_000;

test('signOut forgets tokens only', async () => {
  const e = await signedIn([]);
  e.storage.setItem('ms.state', 'leftover');
  e.storage.setItem('ms.verifier', 'leftover');
  e.storage.setItem('outbox-ish', 'keep me');
  e.auth.signOut();
  assert.equal(e.auth.isSignedIn(), false);
  for (const key of ['ms.tokens', 'ms.state', 'ms.verifier']) assert.equal(e.storage.getItem(key), null, key);
  assert.equal(e.storage.getItem('outbox-ish'), 'keep me');
  await assert.rejects(e.auth.getToken(), (error) => error.code === 'auth');
});

test('silent sign-in adds prompt=none and remembers when it tried', async () => {
  const e = await signedIn([]);
  assert.equal(e.auth.canTrySilent(), true);
  assert.equal(await e.auth.signIn({ silent: true }), true);
  const url = new URL(e.location.assigned);
  assert.equal(url.searchParams.get('prompt'), 'none');
  assert.ok(e.storage.getItem('ms.silentAt'));
  const normal = env();
  await normal.auth.signIn();
  assert.equal(new URL(normal.location.assigned).searchParams.get('prompt'), null);
});

async function silentReturn(error) {
  const e = await signedIn([]);
  await e.auth.signIn({ silent: true });
  const state = e.storage.getItem('ms.state');
  const back = env({ search: `?error=${error}&state=${state}`, data: e.data });
  return back;
}

test('a silent failure is reported, not retried', async () => {
  for (const error of ['login_required', 'interaction_required', 'consent_required']) {
    const back = await silentReturn(error);
    assert.deepEqual(await back.auth.handleRedirect(), { silentFailed: true }, error);
    assert.equal(back.location.assigned, null, 'no new redirect');
    assert.equal(back.history.replaced, '/brain/', 'address bar cleaned');
    assert.equal(back.auth.canTrySilent(), false);
    assert.equal(await back.auth.signIn({ silent: true }), false, 'a silent sign-in is refused');
    assert.equal(back.location.assigned, null);
    back.tick(60 * MIN);
    assert.equal(back.auth.canTrySilent(), false, 'not again until signed in by hand');
  }
});

test('an error after a normal (not silent) sign-in is not a silent failure', async () => {
  const first = env();
  await first.auth.signIn();
  const back = env({ search: `?error=access_denied&state=${first.storage.getItem('ms.state')}`, data: first.data });
  assert.deepEqual(await back.auth.handleRedirect(), {});
  assert.equal(back.auth.canTrySilent(), true);
});

test('no second silent attempt within 10 minutes', async () => {
  const e = await signedIn([]);
  await e.auth.signIn({ silent: true });
  e.location.assigned = null;
  e.tick(9 * MIN);
  assert.equal(e.auth.canTrySilent(), false);
  assert.equal(await e.auth.signIn({ silent: true }), false);
  assert.equal(e.location.assigned, null);
  e.tick(1 * MIN);
  assert.equal(e.auth.canTrySilent(), true);
});

test('signing in by hand clears an earlier silent failure', async () => {
  const back = await silentReturn('login_required');
  await back.auth.handleRedirect();
  await back.auth.signIn();
  const state = back.storage.getItem('ms.state');
  const done = env({ search: `?code=CODE&state=${state}`, data: back.data, tokenReplies: [{ status: 200, body: TOKENS }] });
  done.tick(11 * MIN);
  await done.auth.handleRedirect();
  assert.equal(done.auth.isSignedIn(), true);
  assert.equal(done.auth.canTrySilent(), true);
});

test('a silent return with any other error is a silent failure too', async () => {
  for (const error of ['server_error', 'temporarily_unavailable', 'access_denied', 'invalid_request']) {
    const back = await silentReturn(error);
    assert.deepEqual(await back.auth.handleRedirect(), { silentFailed: true }, error);
    assert.equal(back.storage.getItem('ms.silentFailed'), '1');
    assert.equal(back.history.replaced, '/brain/', 'address bar cleaned');
    back.tick(60 * MIN);
    assert.equal(await back.auth.signIn({ silent: true }), false, 'no further silent attempt');
    assert.equal(back.location.assigned, null);
  }
});

test('a silent return whose code exchange is rejected is a silent failure, with the address bar cleaned', async () => {
  const e = await signedIn([]);
  await e.auth.signIn({ silent: true });
  const state = e.storage.getItem('ms.state');
  const back = env({ search: `?code=CODE&state=${state}`, data: e.data, tokenReplies: [{ status: 400, body: {} }] });
  assert.deepEqual(await back.auth.handleRedirect(), { silentFailed: true });
  assert.equal(back.storage.getItem('ms.silentFailed'), '1');
  assert.equal(back.history.replaced, '/brain/');
  back.tick(60 * MIN);
  assert.equal(back.auth.canTrySilent(), false);
});

test('a rejected exchange after a sign-in by hand still throws, but cleans the address bar', async () => {
  const first = env();
  await first.auth.signIn();
  const back = env({ search: `?code=CODE&state=${first.storage.getItem('ms.state')}`, data: first.data, tokenReplies: [{ status: 400, body: {} }] });
  await assert.rejects(back.auth.handleRedirect(), (error) => error.code === 'auth');
  assert.equal(back.history.replaced, '/brain/');
  assert.equal(back.storage.getItem('ms.silentFailed'), null);
});

test('signOut also forgets the silent-renewal bookkeeping', async () => {
  const back = await silentReturn('login_required');
  await back.auth.handleRedirect();
  back.auth.signOut();
  assert.equal(back.storage.getItem('ms.silentAt'), null);
  assert.equal(back.storage.getItem('ms.silentFailed'), null);
});

test('a silent return with a code but a missing or wrong state is a silent failure', async () => {
  for (const which of ['wrong', 'missing']) {
    const e = await signedIn([]);
    await e.auth.signIn({ silent: true });
    if (which === 'missing') e.storage.removeItem('ms.state');
    const back = env({ search: '?code=CODE&state=NOT-OURS', data: e.data });
    assert.deepEqual(await back.auth.handleRedirect(), { silentFailed: true }, which);
    assert.equal(back.calls.length, 0, 'no token request');
    assert.equal(back.history.replaced, '/brain/');
    back.tick(60 * MIN);
    assert.equal(back.auth.canTrySilent(), false);
  }
});

test('quietForSilent: only when nothing is open, typed, playing or just touched', async () => {
  const { quietForSilent } = await import('../js/auth-ms.js');
  const calm = { sheetOpen: false, viewerOpen: false, typing: false, hidden: false, playing: false, lastInputAt: -Infinity, now: 10_000 };
  assert.equal(quietForSilent(calm), true);
  for (const key of ['sheetOpen', 'viewerOpen', 'typing', 'hidden', 'playing']) {
    assert.equal(quietForSilent({ ...calm, [key]: true }), false, key);
  }
  assert.equal(quietForSilent({ ...calm, lastInputAt: 8_500 }), false, 'touched 1.5 s ago');
  assert.equal(quietForSilent({ ...calm, lastInputAt: 7_900 }), true, 'touched 2.1 s ago');
});

test('if the PKCE challenge fails, a silent sign-in leaves nothing behind', async () => {
  const e = await signedIn([]);
  const subtle = globalThis.crypto.subtle;
  const realDigest = subtle.digest;
  subtle.digest = async () => { throw new Error('no crypto'); };
  try {
    await assert.rejects(e.auth.signIn({ silent: true }), /no crypto/);
  } finally {
    subtle.digest = realDigest;
  }
  for (const key of ['ms.silentAt', 'ms.silent', 'ms.state', 'ms.verifier']) assert.equal(e.storage.getItem(key), null, key);
  assert.equal(e.location.assigned, null);
  assert.equal(e.auth.canTrySilent(), true);
});

test('if leaving the page fails, the attempt still counts but is not marked as a silent trip', async () => {
  const e = await signedIn([]);
  e.location.assign = () => { throw new Error('blocked'); };
  await assert.rejects(e.auth.signIn({ silent: true }), /blocked/);
  assert.equal(e.storage.getItem('ms.silent'), null);
  assert.equal(e.auth.canTrySilent(), false, 'rationed: no retry within 10 minutes');
});
