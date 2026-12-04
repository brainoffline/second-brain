// Google sign-in for the calendar only, using Google Identity Services.
// Tokens last about an hour and are kept for this browser tab only.
// connect() must be called from a tap, because it may open a pop-up.

const SCOPE = 'https://www.googleapis.com/auth/calendar.app.created';
const SCRIPT = 'https://accounts.google.com/gsi/client';
const KEY = 'google.token';
const MARGIN_MS = 60_000;

function loadScript() {
  return new Promise((resolve, reject) => {
    if (globalThis.google?.accounts?.oauth2) { resolve(); return; }
    const script = document.createElement('script');
    script.src = SCRIPT;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Could not load Google sign-in'));
    document.head.append(script);
  });
}

export function createGoogleAuth({ clientId }) {
  const ready = loadScript().catch(() => {});

  const read = () => {
    try {
      const token = JSON.parse(sessionStorage.getItem(KEY));
      return token && Date.now() < token.expiresAt - MARGIN_MS ? token : null;
    } catch {
      return null;
    }
  };

  return {
    hasToken() {
      return read() !== null;
    },

    async getToken() {
      const token = read();
      if (!token) throw Object.assign(new Error('Google sign-in is needed'), { code: 'auth' });
      return token.access;
    },

    async connect() {
      await ready;
      if (!globalThis.google?.accounts?.oauth2) throw new Error('Google sign-in is unavailable');
      return new Promise((resolve, reject) => {
        const client = google.accounts.oauth2.initTokenClient({
          client_id: clientId,
          scope: SCOPE,
          callback: (response) => {
            if (response.error) { reject(new Error(response.error)); return; }
            sessionStorage.setItem(KEY, JSON.stringify({
              access: response.access_token,
              expiresAt: Date.now() + Number(response.expires_in) * 1000,
            }));
            resolve();
          },
          error_callback: (error) => reject(new Error(error?.type ?? 'cancelled')),
        });
        client.requestAccessToken({ prompt: '' });
      });
    },
  };
}
