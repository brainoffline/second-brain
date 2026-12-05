import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMsAuth } from '../js/auth-ms.js';

function env({ search = '', tokenReplies = [] } = {}) {
  const data = new Map();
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
  return { auth, storage, location, history, calls, tick: (ms) => { clock += ms; } };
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
