// Contexts: where/how a next action can be done. Pure functions, no mutation.

export const DEFAULT_CONTEXTS = Object.freeze([
  Object.freeze({ id: 'phone', emoji: '📞', name: 'Phone' }),
  Object.freeze({ id: 'computer', emoji: '💻', name: 'Computer' }),
  Object.freeze({ id: 'home', emoji: '🏠', name: 'Home' }),
  Object.freeze({ id: 'work', emoji: '🏢', name: 'Work' }),
  Object.freeze({ id: 'errands', emoji: '🛒', name: 'Errands' }),
]);

export const TAG_CONTEXTS = Object.freeze({
  home: Object.freeze({ id: 'home', emoji: '🏠', name: 'Home' }),
  work: Object.freeze({ id: 'work', emoji: '🏢', name: 'Work' }),
  money: Object.freeze({ id: 'money', emoji: '💰', name: 'Money' }),
  people: Object.freeze({ id: 'people', emoji: '👥', name: 'People' }),
  health: Object.freeze({ id: 'health', emoji: '❤️', name: 'Health' }),
});

export function contextList(settings) {
  return settings && Array.isArray(settings.contexts) ? settings.contexts : DEFAULT_CONTEXTS;
}

const slug = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

export function addContext(list, { emoji, name }) {
  const base = slug(name) || 'context';
  const taken = new Set(list.map((c) => c.id));
  let id = base;
  for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;
  return [...list, { id, emoji, name }];
}

export function updateContext(list, id, { emoji, name }) {
  return list.map((c) => (c.id === id ? { ...c, emoji, name } : c));
}

export function removeContext(list, id) {
  return list.filter((c) => c.id !== id);
}

export function contextById(list, id) {
  return list.find((c) => c.id === id) ?? null;
}
