// Reminders as Google Calendar events in a dedicated "Second Brain"
// calendar. Google Calendar then alerts every device the person owns.

const API = 'https://www.googleapis.com/calendar/v3';
const CALENDAR_NAME = 'Second Brain';
const EVENT_MINUTES = 15;

const gone = (status) => status === 404 || status === 410;

export function createReminders({ getToken, fetch, getCalendarId, setCalendarId }) {
  async function call(method, path, body) {
    const token = await getToken();
    const response = await fetch(`${API}${path}`, {
      method,
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (response.status === 401) throw Object.assign(new Error('Google sign-in expired'), { code: 'auth' });
    return response;
  }

  const failed = (response) => new Error(`Google Calendar request failed (${response.status})`);

  async function createCalendar() {
    const response = await call('POST', '/calendars', { summary: CALENDAR_NAME });
    if (!response.ok) throw failed(response);
    const { id } = await response.json();
    await setCalendarId(id);
    return id;
  }

  function eventBody(item) {
    const start = new Date(item.remindAt);
    const end = new Date(start.getTime() + EVENT_MINUTES * 60_000);
    return {
      summary: item.text || 'Second Brain reminder',
      description: item.firstStep || '',
      start: { dateTime: start.toISOString() },
      end: { dateTime: end.toISOString() },
      reminders: { useDefault: false, overrides: [{ method: 'popup', minutes: 0 }] },
    };
  }

  async function insert(item) {
    let calendarId = getCalendarId() ?? (await createCalendar());
    let response = await call('POST', `/calendars/${encodeURIComponent(calendarId)}/events`, eventBody(item));
    if (gone(response.status)) {
      calendarId = await createCalendar();
      response = await call('POST', `/calendars/${encodeURIComponent(calendarId)}/events`, eventBody(item));
    }
    if (!response.ok) throw failed(response);
    return (await response.json()).id;
  }

  return {
    async set(item) {
      const calendarId = getCalendarId();
      if (item.calendarEventId && calendarId) {
        const path = `/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(item.calendarEventId)}`;
        const response = await call('PATCH', path, eventBody(item));
        if (response.ok) return (await response.json()).id;
        if (!gone(response.status)) throw failed(response);
      }
      return insert(item);
    },

    async clear(eventId) {
      const calendarId = getCalendarId();
      if (!calendarId) return;
      const path = `/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`;
      const response = await call('DELETE', path);
      if (!response.ok && !gone(response.status)) throw failed(response);
    },
  };
}
