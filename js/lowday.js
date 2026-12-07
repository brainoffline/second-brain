// Today's "Low day?" answer, kept on this device only (never synced):
// localStorage holds { day, low }, so yesterday's answer never counts today.
// If storage throws (private mode), the answer lives in memory until the page closes.
export const KEY = 'secondbrain-low-day';
let memory = null;

const valid = (v, day) => v && v.day === day && typeof v.low === 'boolean';

export function readLowDay(storage, day) {
  // This session's answer wins: a write that failed (storage full) never reached storage.
  if (valid(memory, day)) return memory.low;
  let stored;
  try { stored = JSON.parse(storage.getItem(KEY) ?? 'null'); } catch (e) {
    if (e instanceof SyntaxError) return null;
    stored = memory;
  }
  return valid(stored, day) ? stored.low : null;
}

export function writeLowDay(storage, day, low) {
  memory = { day, low: Boolean(low) };
  try { storage.setItem(KEY, JSON.stringify(memory)); } catch { /* kept in memory */ }
}
