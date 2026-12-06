// Microsoft sign-in for personal accounts: OAuth authorization code flow
// with PKCE, done as a full-page redirect. No secret, no library.

const AUTHORITY = 'https://login.microsoftonline.com/consumers/oauth2/v2.0';
// Read-write only inside the app's own folder; read-only elsewhere, so the
// music player can stream songs from the person's own folders.
const SCOPE = 'Files.ReadWrite.AppFolder Files.Read offline_access';
const EXPIRY_MARGIN_MS = 60_000;
// A silent renewal is a full-page redirect, so it is rationed: at most one per
// 10 minutes, and none at all after one fails until the person signs in by hand.
const SILENT_GAP_MS = 10 * 60_000;

const base64url = (bytes) =>
  btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

const randomString = (length) => base64url(crypto.getRandomValues(new Uint8Array(length)));

async function challengeFor(verifier) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return base64url(new Uint8Array(digest));
}

// A silent renewal leaves the page, so it only happens when nothing would be
// lost or cut off: no sheet or viewer open, nothing being typed, no music
// playing, the page visible, and no tap or key press in the last 2 s.
export const QUIET_INPUT_MS = 2000;
export function quietForSilent({ sheetOpen, viewerOpen, typing, hidden, playing, lastInputAt, now }) {
  return !sheetOpen && !viewerOpen && !typing && !hidden && !playing && now - lastInputAt >= QUIET_INPUT_MS;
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
    storage.removeItem('ms.silentFailed');
    return tokens;
  }

  return {
    isSignedIn() {
      return readTokens() !== null;
    },

    // True when a silent renewal may be tried now.
    canTrySilent() {
      if (storage.getItem('ms.silentFailed')) return false;
      const at = Number(storage.getItem('ms.silentAt'));
      return !at || now() - at >= SILENT_GAP_MS;
    },

    // { silent: true } asks Microsoft to sign in without showing anything
    // (prompt=none). Returns false, without leaving the page, if a silent
    // attempt is not allowed now.
    async signIn({ silent = false } = {}) {
      if (silent && !this.canTrySilent()) return false;
      const state = randomString(16);
      const verifier = randomString(48);
      // Worked out before anything is stored, so a failure here leaves no trace.
      const challenge = await challengeFor(verifier);
      storage.setItem('ms.state', state);
      storage.setItem('ms.verifier', verifier);
      if (silent) {
        storage.setItem('ms.silentAt', String(now()));
        storage.setItem('ms.silent', '1');
      } else {
        storage.removeItem('ms.silent');
      }
      const query = new URLSearchParams({
        client_id: clientId,
        response_type: 'code',
        redirect_uri: redirectUri(),
        scope: SCOPE,
        state,
        code_challenge: challenge,
        code_challenge_method: 'S256',
        ...(silent ? { prompt: 'none' } : {}),
      });
      try {
        location.assign(`${AUTHORITY}/authorize?${query}`);
      } catch (error) {
        // The page never left. ms.silentAt stays, so a failing redirect is still
        // rationed to one try per 10 minutes.
        for (const key of ['ms.state', 'ms.verifier', 'ms.silent']) storage.removeItem(key);
        throw error;
      }
      return true;
    },

    // Forgets this device's Microsoft sign-in, silent-renewal bookkeeping
    // included. Nothing else is touched: the local copy of your data and
    // unsent changes stay.
    signOut() {
      for (const key of ['ms.tokens', 'ms.state', 'ms.verifier', 'ms.silent', 'ms.silentAt', 'ms.silentFailed']) {
        storage.removeItem(key);
      }
    },

    // Call once on page load. Completes a sign-in if this load is the
    // return trip from Microsoft. If the trip was a silent attempt, anything
    // short of a working sign-in (any error, or a code that cannot be
    // exchanged) returns { silentFailed: true } and is never retried on its
    // own. The address bar is always cleaned.
    async handleRedirect() {
      const params = new URLSearchParams(location.search);
      if (!params.has('code') && !params.has('error')) return {};
      const expected = storage.getItem('ms.state');
      const verifier = storage.getItem('ms.verifier');
      const wasSilent = storage.getItem('ms.silent') === '1';
      storage.removeItem('ms.state');
      storage.removeItem('ms.verifier');
      storage.removeItem('ms.silent');
      const silentFailed = () => {
        storage.setItem('ms.silentFailed', '1');
        return { silentFailed: true };
      };
      try {
        if (params.has('error')) return wasSilent ? silentFailed() : {};
        if (expected && params.get('state') === expected) {
          await requestTokens({
            grant_type: 'authorization_code',
            code: params.get('code'),
            redirect_uri: redirectUri(),
            code_verifier: verifier,
          });
        } else if (wasSilent) {
          return silentFailed(); // a code we can't match to our own request
        }
        return {};
      } catch (error) {
        if (wasSilent) return silentFailed();
        throw error;
      } finally {
        history.replaceState({}, '', location.pathname);
      }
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
