// Shuffle-bag style picker: no repeat within a recent window, rare ones ~1 in 25.
const RARE_SHARE = 1 / 25;
const MAX_WINDOW = 10;

export function pickNext(anims, history, rng = Math.random) {
  if (!anims.length) throw new Error('pickNext: no animations');
  const commonCount = anims.filter((a) => !a.rare).length;
  const window = Math.max(0, Math.min(MAX_WINDOW, commonCount - 1));
  const recent = new Set(window ? history.slice(-window) : []);
  let pool = anims.filter((a) => !recent.has(a.id));
  if (!pool.length) {
    const last = history[history.length - 1];
    pool = anims.filter((a) => a.id !== last);
    if (!pool.length) pool = anims;
  }
  // Rare animations are a group: together they come up 1 in 25 picks.
  const rares = pool.filter((a) => a.rare);
  const commons = pool.filter((a) => !a.rare);
  let group = commons;
  let r = rng();
  if (rares.length && (!commons.length || r < RARE_SHARE)) {
    group = rares;
    r = commons.length ? r / RARE_SHARE : r;
  } else if (rares.length) {
    r = (r - RARE_SHARE) / (1 - RARE_SHARE);
  }
  return group[Math.min(group.length - 1, Math.floor(r * group.length))];
}
