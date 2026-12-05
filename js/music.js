// Music straight from OneDrive. Nothing is downloaded to the device: each
// song plays from a short-lived link that OneDrive hands out on request,
// and the browser streams it as it plays.
//
// Needs the read-only Files.Read permission. A folder is { driveId, id, name }.

const GRAPH = 'https://graph.microsoft.com/v1.0';
const DOWNLOAD = '@microsoft.graph.downloadUrl';
const AUDIO_EXT = /\.(mp3|m4a|m4b|aac|wav|flac|ogg|oga|opus|aif|aiff|alac|webm)$/i;
const SELECT = 'id,name,size,folder,file,audio,parentReference';
export const MAX_TRACKS = 3000;

const scopeError = () => Object.assign(new Error('OneDrive needs permission to read music'), { code: 'scope' });
const authError = () => Object.assign(new Error('OneDrive sign-in expired'), { code: 'auth' });

export function isAudio(entry) {
  if (entry.folder) return false;
  return Boolean(entry.audio) || AUDIO_EXT.test(entry.name ?? '') || /^audio\//.test(entry.file?.mimeType ?? '');
}

const stripExt = (name) => String(name ?? '').replace(/\.[^.]+$/, '');

export function toTrack(entry) {
  const a = entry.audio ?? {};
  return {
    id: entry.id,
    driveId: entry.parentReference?.driveId ?? null,
    name: entry.name,
    title: a.title || stripExt(entry.name),
    artist: a.artist || a.albumArtist || '',
    album: a.album || '',
    number: a.track ?? null,
    duration: a.duration ? Math.round(a.duration / 1000) : null, // seconds
  };
}

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

// Albums play in track order; loose files by name.
export function sortTracks(tracks) {
  return [...tracks].sort((x, y) => {
    if (x.album && x.album === y.album && x.number != null && y.number != null) return x.number - y.number;
    return collator.compare(x.name, y.name);
  });
}

export function createMusicLibrary({ getToken, fetch = (...args) => globalThis.fetch(...args) }) {
  async function call(url) {
    const token = await getToken();
    const response = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    if (response.status === 401) throw authError();
    if (response.status === 403) throw scopeError();
    if (!response.ok) throw new Error(`OneDrive request failed (${response.status})`);
    return response.json();
  }

  const itemUrl = (folder) => (folder
    ? `${GRAPH}/drives/${encodeURIComponent(folder.driveId)}/items/${encodeURIComponent(folder.id)}`
    : `${GRAPH}/me/drive/root`);

  async function children(folder) {
    const entries = [];
    let url = `${itemUrl(folder)}/children?$top=500&$select=${SELECT}`;
    while (url) {
      const page = await call(url);
      entries.push(...(page.value ?? []));
      url = page['@odata.nextLink'] ?? null;
    }
    return entries;
  }

  return {
    // The folder itself (for the root of the drive, pass null).
    async folderInfo(folder) {
      const item = await call(`${itemUrl(folder)}?$select=id,name,parentReference`);
      return { driveId: item.parentReference?.driveId ?? folder?.driveId, id: item.id, name: item.name };
    },

    async listFolder(folder) {
      const entries = await children(folder);
      const folders = entries
        .filter((e) => e.folder)
        .map((e) => ({ driveId: e.parentReference?.driveId ?? folder?.driveId, id: e.id, name: e.name, count: e.folder.childCount ?? 0 }))
        .sort((a, b) => collator.compare(a.name, b.name));
      const tracks = sortTracks(entries.filter(isAudio).map(toTrack));
      return { folders, tracks };
    },

    // Every song in the folder and the folders inside it, up to MAX_TRACKS.
    async allTracks(folder) {
      const found = [];
      const queue = [folder];
      while (queue.length && found.length < MAX_TRACKS) {
        const { folders, tracks } = await this.listFolder(queue.shift());
        found.push(...tracks);
        queue.push(...folders);
      }
      return found.slice(0, MAX_TRACKS);
    },

    // A fresh link for one song. Links expire after about an hour, so ask
    // for one each time a song starts rather than keeping them.
    async streamUrl(track) {
      const item = await call(`${GRAPH}/drives/${encodeURIComponent(track.driveId)}/items/${encodeURIComponent(track.id)}`);
      if (!item[DOWNLOAD]) throw new Error('OneDrive gave no link for this song');
      return item[DOWNLOAD];
    },
  };
}

// ---------- play queue (pure) ----------

// A queue is { tracks, order: [indexes], at: position in order, shuffle, repeat: 'off' | 'all' | 'one' }.

function shuffled(indexes, rng, first) {
  const rest = indexes.filter((i) => i !== first);
  for (let i = rest.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [rest[i], rest[j]] = [rest[j], rest[i]];
  }
  return first == null ? rest : [first, ...rest];
}

export function makeQueue(tracks, { start = 0, shuffle = false, repeat = 'off', rng = Math.random } = {}) {
  const indexes = tracks.map((_, i) => i);
  const order = shuffle ? shuffled(indexes, rng, tracks.length ? start : null) : indexes;
  return { tracks, order, at: shuffle ? 0 : Math.min(start, Math.max(0, tracks.length - 1)), shuffle, repeat };
}

export const currentTrack = (q) => (q?.tracks.length ? q.tracks[q.order[q.at]] : null);

// Where to go when a song ends (auto) or the person presses next.
export function nextInQueue(q, { auto = false } = {}) {
  if (!q?.tracks.length) return null;
  if (auto && q.repeat === 'one') return q;
  if (q.at + 1 < q.order.length) return { ...q, at: q.at + 1 };
  if (q.repeat === 'off' && auto) return null; // the end
  return { ...q, at: 0 };
}

export function prevInQueue(q) {
  if (!q?.tracks.length) return null;
  if (q.at > 0) return { ...q, at: q.at - 1 };
  return q.repeat === 'off' ? q : { ...q, at: q.order.length - 1 };
}

export function setShuffle(q, on, rng = Math.random) {
  if (!q) return q;
  const playing = q.order[q.at];
  const order = on ? shuffled(q.tracks.map((_, i) => i), rng, playing) : q.tracks.map((_, i) => i);
  return { ...q, shuffle: on, order, at: on ? 0 : playing };
}

export const REPEAT_NEXT = { off: 'all', all: 'one', one: 'off' };
