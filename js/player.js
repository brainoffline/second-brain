// The music player: one <audio> element and a small bar above the tabs,
// both outside #app so music keeps playing while the page re-renders.
// Lock screen, headphones and keyboard media keys work through Media Session.

import { makeQueue, currentTrack, nextInQueue, prevInQueue, setShuffle, REPEAT_NEXT } from './music.js';

const PREFS_KEY = 'secondbrain.player';

const svg = (body) => `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
export const PLAYER_ICONS = {
  play: svg('<path d="M7 4.5v15l12-7.5z" fill="currentColor"/>'),
  pause: svg('<rect x="6" y="4.5" width="4" height="15" rx="1" fill="currentColor"/><rect x="14" y="4.5" width="4" height="15" rx="1" fill="currentColor"/>'),
  next: svg('<path d="M5 5v14l10-7z" fill="currentColor"/><path d="M18 5v14"/>'),
  prev: svg('<path d="M19 5v14L9 12z" fill="currentColor"/><path d="M6 5v14"/>'),
  shuffle: svg('<path d="M3 7h3c5 0 7 10 12 10h3M3 17h3c2 0 3.4-1.6 4.6-3.6M21 7h-3c-2 0-3.4 1.6-4.6 3.6"/><path d="M18 4l3 3-3 3M18 14l3 3-3 3"/>'),
  repeat: svg('<path d="M4 11V9a3 3 0 0 1 3-3h13l-3-3M20 13v2a3 3 0 0 1-3 3H4l3 3"/>'),
};

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const clock = (s) => (Number.isFinite(s) ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}` : '0:00');

function loadPrefs() {
  try { return { shuffle: false, repeat: 'off', ...JSON.parse(localStorage.getItem(PREFS_KEY) || '{}') }; } catch { return { shuffle: false, repeat: 'off' }; }
}

export function createPlayer({ library, onChange = () => {}, onError = () => {} }) {
  const audio = document.createElement('audio');
  audio.preload = 'auto';
  document.body.append(audio);

  const bar = document.createElement('div');
  bar.id = 'player';
  bar.hidden = true;
  bar.setAttribute('role', 'region');
  bar.setAttribute('aria-label', 'Music player');
  document.body.append(bar);

  const prefs = loadPrefs();
  let queue = null;
  let loadToken = 0;
  let retried = false;

  const savePrefs = () => { try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch { /* private mode */ } };
  const changed = () => { paintBar(); updateSession(); onChange(); };

  // ----- loading a song -----

  async function load(q, { autoplay = true, resumeAt = 0 } = {}) {
    queue = q;
    const track = currentTrack(q);
    if (!track) { stop(); return; }
    const mine = (loadToken += 1);
    retried = resumeAt > 0;
    changed();
    try {
      const url = await library.streamUrl(track);
      if (mine !== loadToken) return; // another song was picked meanwhile
      audio.src = url;
      if (resumeAt) audio.currentTime = resumeAt;
      if (autoplay) await audio.play().catch(() => {}); // a blocked autoplay just waits for a tap
    } catch (error) {
      if (mine !== loadToken) return;
      onError(error);
    }
    changed();
  }

  function stop() {
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
    queue = null;
    changed();
  }

  audio.addEventListener('ended', () => {
    const next = nextInQueue(queue, { auto: true });
    if (!next) { audio.currentTime = 0; changed(); return; }
    if (next === queue) { audio.currentTime = 0; audio.play().catch(() => {}); return; }
    load(next);
  });

  // Links expire after about an hour: on a failure, fetch a new one once and
  // carry on from the same place; if it fails again, skip the song.
  audio.addEventListener('error', () => {
    if (!queue || !audio.getAttribute('src')) return;
    if (!retried) { load(queue, { resumeAt: audio.currentTime || 0.01 }); return; }
    onError(new Error('This song could not be played'));
    const next = nextInQueue(queue, { auto: true });
    if (next && next !== queue) load(next);
  });

  for (const type of ['play', 'pause', 'loadedmetadata']) audio.addEventListener(type, changed);
  audio.addEventListener('timeupdate', paintProgress);

  // ----- the bar -----

  function paintBar() {
    const track = currentTrack(queue);
    bar.hidden = !track;
    document.body.classList.toggle('has-player', Boolean(track));
    if (!track) return;
    const playing = !audio.paused;
    bar.innerHTML = `
      <input class="player-seek" type="range" min="0" max="1000" value="0" aria-label="Position in song">
      <div class="player-row">
        <button class="player-info" data-action="nav" data-view="music">
          <span class="player-title">${esc(track.title)}</span>
          <span class="player-sub">${esc(track.artist || track.album || 'OneDrive')}</span>
        </button>
        <button class="player-btn" data-player="prev" aria-label="Previous song">${PLAYER_ICONS.prev}</button>
        <button class="player-btn player-main" data-player="toggle" aria-label="${playing ? 'Pause' : 'Play'}">${playing ? PLAYER_ICONS.pause : PLAYER_ICONS.play}</button>
        <button class="player-btn" data-player="next" aria-label="Next song">${PLAYER_ICONS.next}</button>
      </div>`;
    paintProgress();
  }

  function paintProgress() {
    const seek = bar.querySelector('.player-seek');
    if (!seek || seek.matches(':active')) return;
    const d = audio.duration;
    seek.value = Number.isFinite(d) && d > 0 ? Math.round((audio.currentTime / d) * 1000) : 0;
    seek.style.setProperty('--p', `${seek.value / 10}%`);
    if ('setPositionState' in (navigator.mediaSession ?? {}) && Number.isFinite(d) && d > 0) {
      try { navigator.mediaSession.setPositionState({ duration: d, position: Math.min(audio.currentTime, d), playbackRate: audio.playbackRate }); } catch { /* ignore */ }
    }
  }

  bar.addEventListener('click', (event) => {
    const what = event.target.closest('[data-player]')?.dataset.player;
    if (what) api[what]();
  });
  bar.addEventListener('input', (event) => {
    if (!event.target.matches('.player-seek')) return;
    event.target.style.setProperty('--p', `${event.target.value / 10}%`);
    if (Number.isFinite(audio.duration)) audio.currentTime = (event.target.value / 1000) * audio.duration;
  });

  // ----- lock screen and media keys -----

  function updateSession() {
    const ms = navigator.mediaSession;
    if (!ms) return;
    const track = currentTrack(queue);
    ms.playbackState = !track ? 'none' : audio.paused ? 'paused' : 'playing';
    if (!track || typeof MediaMetadata === 'undefined') return;
    ms.metadata = new MediaMetadata({
      title: track.title,
      artist: track.artist,
      album: track.album,
      artwork: [{ src: new URL('icon-512.png', location.href).href, sizes: '512x512', type: 'image/png' }],
    });
  }

  const handlers = {
    play: () => api.play(),
    pause: () => api.pause(),
    previoustrack: () => api.prev(),
    nexttrack: () => api.next(),
    seekto: (d) => { if (Number.isFinite(d.seekTime)) audio.currentTime = d.seekTime; },
    seekbackward: (d) => { audio.currentTime = Math.max(0, audio.currentTime - (d.seekOffset || 10)); },
    seekforward: (d) => { audio.currentTime = Math.min(audio.duration || Infinity, audio.currentTime + (d.seekOffset || 10)); },
  };
  for (const [name, fn] of Object.entries(handlers)) {
    try { navigator.mediaSession?.setActionHandler(name, fn); } catch { /* not supported here */ }
  }

  // ----- what the rest of the app uses -----

  const api = {
    get track() { return currentTrack(queue); },
    get playing() { return Boolean(queue) && !audio.paused; },
    get shuffle() { return prefs.shuffle; },
    get repeat() { return prefs.repeat; },
    get position() { return { now: audio.currentTime, duration: audio.duration }; },

    playTracks(tracks, { start = 0, shuffle = prefs.shuffle } = {}) {
      if (!tracks.length) return;
      load(makeQueue(tracks, { start, shuffle, repeat: prefs.repeat }));
    },
    play() { if (queue) audio.play().catch(() => {}); },
    pause() { audio.pause(); },
    toggle() { if (audio.paused) api.play(); else api.pause(); },
    next() { const n = nextInQueue(queue); if (n) load(n); },
    prev() {
      if (audio.currentTime > 3) { audio.currentTime = 0; return; } // like every music player
      const p = prevInQueue(queue);
      if (p) load(p);
    },
    toggleShuffle() {
      prefs.shuffle = !prefs.shuffle;
      savePrefs();
      if (queue) queue = setShuffle(queue, prefs.shuffle);
      changed();
    },
    cycleRepeat() {
      prefs.repeat = REPEAT_NEXT[prefs.repeat];
      savePrefs();
      if (queue) queue = { ...queue, repeat: prefs.repeat };
      changed();
    },
    stop,
  };
  return api;
}
