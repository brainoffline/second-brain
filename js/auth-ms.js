// Microsoft sign-in for personal accounts: OAuth authorization code flow
// with PKCE, done as a full-page redirect. No secret, no library.

const AUTHORITY = 'https://login.microsoftonline.com/consumers/oauth2/v2.0';
// Read-write only inside the app's own folder; read-only elsewhere, so the
// music player can stream songs from the person's own folders.
const SCOPE = 'Files.ReadWrite.AppFolder Files.Read offline_access';
const EXPIRY_MARGIN_MS = 60_000;

const base64url = (bytes) =>
  btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

const randomString = (length) => base64url(crypto.getRandomValues(new Uint8Array(length)));

async function challengeFor(verifier) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return base64url(new Uint8Array(digest));
}

const authError = (message) => Object.assign(new Error(message), { code: 'auth' });

export function createMsAuth({
  clientId,
  fetch = (...args) => globalThis.fetch(...args),
  storage = globalThis.localStorage,
  location = globalThis.location,
  history = globalThis.history,
  now = () => Date.now(),
}) {
  const redirectUri = () => `${location.origin}${location.pathname}`;

  const readTokens = () => {
    try { return JSON.parse(storage.getItem('ms.tokens')); } catch { return null; }
  };

  async function requestTokens(params) {
    const response = await fetch(`${AUTHORITY}/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: clientId, scope: SCOPE, ...params }).toString(),
    });
    if (!response.ok) {
      if (response.status === 400 || response.status === 401) throw authError('Microsoft sign-in is needed again');
      throw new Error(`Microsoft sign-in failed (${response.status})`);
    }
    const body = await response.json();
    const tokens = {
      access: body.access_token,
      refresh: body.refresh_token ?? params.refresh_token ?? null,
      expiresAt: now() + body.expires_in * 1000,
    };
    storage.setItem('ms.tokens', JSON.stringify(tokens));
    return tokens;
  }

  return {
    isSignedIn() {
      return readTokens() !== null;
    },

    async signIn() {
      const state = randomString(16);
      const verifier = randomString(48);
      storage.setItem('ms.state', state);
      storage.setItem('ms.verifier', verifier);
      const query = new URLSearchParams({
        client_id: clientId,
        response_type: 'code',
        redirect_uri: redirectUri(),
        scope: SCOPE,
        state,
        code_challenge: await challengeFor(verifier),
        code_challenge_method: 'S256',
      });
      location.assign(`${AUTHORITY}/authorize?${query}`);
    },

    // Call once on page load. Completes a sign-in if this load is the
    // return trip from Microsoft.
    async handleRedirect() {
      const params = new URLSearchParams(location.search);
      if (!params.has('code') && !params.has('error')) return;
      const expected = storage.getItem('ms.state');
      const verifier = storage.getItem('ms.verifier');
      storage.removeItem('ms.state');
      storage.removeItem('ms.verifier');
      if (params.has('code') && expected && params.get('state') === expected) {
        await requestTokens({
          grant_type: 'authorization_code',
          code: params.get('code'),
          redirect_uri: redirectUri(),
          code_verifier: verifier,
        });
      }
      history.replaceState({}, '', location.pathname);
    },

    async getToken() {
      const tokens = readTokens();
      if (!tokens) throw authError('Not signed in to Microsoft');
      if (now() < tokens.expiresAt - EXPIRY_MARGIN_MS) return tokens.access;
      if (!tokens.refresh) throw authError('Microsoft sign-in is needed again');
      return (await requestTokens({ grant_type: 'refresh_token', refresh_token: tokens.refresh })).access;
    },
  };
}
