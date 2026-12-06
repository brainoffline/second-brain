// Google sign-in for the calendar only, using Google Identity Services.
// Tokens last about an hour and are kept on this device (localStorage), so
// reopening the app within the hour needs nothing. When one has run out, the
// next tap that needs Google reconnects without a consent screen (prompt: '').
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

  const stored = () => {
    try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; }
  };
  const read = () => {
    const token = stored();
    return token && Date.now() < token.expiresAt - MARGIN_MS ? token : null;
  };

  return {
    hasToken() {
      return read() !== null;
    },

    // True once connected on this device, even if the token has since run out.
    wasConnected() {
      return stored() !== null;
    },

    // Forgets this device's Google token. Reminders already sent stay in the calendar.
    signOut() {
      localStorage.removeItem(KEY);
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
            localStorage.setItem(KEY, JSON.stringify({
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
