import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createReminders } from '../js/gcal.js';

const API = 'https://www.googleapis.com/calendar/v3';

function setup({ calendarId = null, replies = {} } = {}) {
  const calls = [];
  const saved = { calendarId };
  const fetch = async (url, options = {}) => {
    const method = options.method ?? 'GET';
    calls.push({ method, url, body: options.body ? JSON.parse(options.body) : null, headers: options.headers });
    const key = `${method} ${url.replace(API, '')}`;
    const reply = typeof replies[key] === 'function' ? replies[key]() : replies[key];
    const { status = 200, body = {} } = reply ?? { status: 500 };
    return { ok: status >= 200 && status < 300, status, json: async () => body };
  };
  const reminders = createReminders({
    getToken: async () => 'GTOKEN',
    fetch,
    getCalendarId: () => saved.calendarId,
    setCalendarId: async (id) => { saved.calendarId = id; },
  });
  return { reminders, calls, saved };
}

const ITEM = {
  id: 't1', text: 'Book car service', firstStep: 'Find the garage number',
  remindAt: '2026-12-05T10:00:00.000Z', calendarEventId: null,
};

test('set creates the Second Brain calendar when there is none, then the event', async () => {
  const { reminders, calls, saved } = setup({
    replies: {
      'POST /calendars': { body: { id: 'CAL' } },
      'POST /calendars/CAL/events': { body: { id: 'EV1' } },
    },
  });
  assert.equal(await reminders.set(ITEM), 'EV1');
  assert.equal(saved.calendarId, 'CAL');
  assert.deepEqual(calls[0].body, { summary: 'Second Brain' });
  assert.equal(calls[0].headers.Authorization, 'Bearer GTOKEN');
  assert.deepEqual(calls[1].body, {
    summary: 'Book car service',
    description: 'Find the garage number',
    start: { dateTime: '2026-12-05T10:00:00.000Z' },
    end: { dateTime: '2026-12-05T10:15:00.000Z' },
    reminders: { useDefault: false, overrides: [{ method: 'popup', minutes: 0 }] },
  });
});

test('set reuses the saved calendar', async () => {
  const { reminders, calls } = setup({
    calendarId: 'CAL',
    replies: { 'POST /calendars/CAL/events': { body: { id: 'EV1' } } },
  });
  await reminders.set(ITEM);
  assert.deepEqual(calls.map((c) => `${c.method} ${c.url.replace(API, '')}`), ['POST /calendars/CAL/events']);
});

test('set recreates the calendar if it was deleted', async () => {
  const { reminders, saved } = setup({
    calendarId: 'GONE',
    replies: {
      'POST /calendars/GONE/events': { status: 404 },
      'POST /calendars': { body: { id: 'NEW' } },
      'POST /calendars/NEW/events': { body: { id: 'EV2' } },
    },
  });
  assert.equal(await reminders.set(ITEM), 'EV2');
  assert.equal(saved.calendarId, 'NEW');
});

test('set updates the existing event when the task already has one', async () => {
  const { reminders, calls } = setup({
    calendarId: 'CAL',
    replies: { 'PATCH /calendars/CAL/events/EV1': { body: { id: 'EV1' } } },
  });
  assert.equal(await reminders.set({ ...ITEM, calendarEventId: 'EV1' }), 'EV1');
  assert.equal(calls[0].method, 'PATCH');
  assert.equal(calls[0].body.start.dateTime, ITEM.remindAt);
});

test('set makes a new event when the old one has gone', async () => {
  const { reminders } = setup({
    calendarId: 'CAL',
    replies: {
      'PATCH /calendars/CAL/events/EV1': { status: 404 },
      'POST /calendars/CAL/events': { body: { id: 'EV3' } },
    },
  });
  assert.equal(await reminders.set({ ...ITEM, calendarEventId: 'EV1' }), 'EV3');
});

test('a task with no text still gets a readable title', async () => {
  const { reminders, calls } = setup({
    calendarId: 'CAL',
    replies: { 'POST /calendars/CAL/events': { body: { id: 'EV1' } } },
  });
  await reminders.set({ ...ITEM, text: '', firstStep: '' });
  assert.equal(calls[0].body.summary, 'Second Brain reminder');
  assert.equal(calls[0].body.description, '');
});

test('clear deletes the event and tolerates one that is already gone', async () => {
  const ok = setup({ calendarId: 'CAL', replies: { 'DELETE /calendars/CAL/events/EV1': { status: 204 } } });
  await ok.reminders.clear('EV1');
  assert.equal(ok.calls[0].method, 'DELETE');

  for (const status of [404, 410]) {
    const gone = setup({ calendarId: 'CAL', replies: { 'DELETE /calendars/CAL/events/EV1': { status } } });
    await gone.reminders.clear('EV1');
  }
  const none = setup();
  await none.reminders.clear('EV1');
  assert.equal(none.calls.length, 0, 'nothing to delete when there is no calendar');
});

test('a 401 rejects with an auth code', async () => {
  const { reminders } = setup({ calendarId: 'CAL', replies: { 'POST /calendars/CAL/events': { status: 401 } } });
  await assert.rejects(reminders.set(ITEM), (error) => error.code === 'auth');
});
