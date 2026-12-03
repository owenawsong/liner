// Last.fm source. Public reads only, so a username is all we need from the user.
import { store, wait, idb } from '../ui.js';

const BASE = 'https://ws.audioscrobbler.com/2.0/';
const STAR = '2a96cbd8b46e442fc41c2b86b821562f';

export const id = 'lastfm';
export const label = 'Last.fm';
export const USERNAME_RE = /^[A-Za-z][A-Za-z0-9_-]{1,14}$/;
export const usernameRule = 'Last.fm usernames are 2 to 15 characters, start with a letter, and use only letters, numbers, - and _.';
export const periods = [
  { id: '7day', label: '7 days' }, { id: '1month', label: 'Month' }, { id: '3month', label: '3 months' },
  { id: '6month', label: '6 months' }, { id: '12month', label: 'Year' }, { id: 'overall', label: 'All time' },
];

export const apiKey = () => (store.get('liner.lfmkey') || window.LINER_CONFIG?.lastfmApiKey || '').trim();
export const isLive = () => apiKey().length > 0;

export class SourceError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

const proRequired = 'Last.fm requires a Pro subscription for the owner of the API key used by this installation. This connection cannot read your history right now.';
// Only the current tab remembers blocked keys. A different key can be tried immediately.
const blockedUntil = new Map();
const accessCooldown = 5 * 60 * 1000;
const permanentPageErrors = new Set(['nokey', 'notfound', 'hidden', 4, 7, 9, 10, 13, 26, 33]);
let connectionCheck;

// Check the installation without looking up any listener. Only onboarding asks for this.
export function checkConnection() {
  const key = apiKey();
  if (!key) return Promise.resolve('unconfigured');
  if (connectionCheck?.key === key && Date.now() < connectionCheck.until) return connectionCheck.result;
  const entry = { key, until: Date.now() + accessCooldown };
  entry.result = call('chart.gettopartists', { limit: 1 }).then(() => 'ready', error => {
    if (error.code === 33) return 'pro-required';
    entry.until = Date.now() + 15000;
    return 'unknown';
  });
  connectionCheck = entry;
  return entry.result;
}

async function call(method, params, signal) {
  if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
  const key = apiKey();
  if (!key) throw new SourceError('nokey', 'Last.fm is not configured on this installation. Add a Last.fm read key in Settings, explore the demo, or open a Spotify history file.');
  const now = Date.now();
  for (const [blocked, until] of blockedUntil) if (until <= now) blockedUntil.delete(blocked);
  if (blockedUntil.has(key)) throw new SourceError(33, proRequired);
  const url = new URL(BASE);
  url.search = new URLSearchParams({ method, api_key: key, format: 'json', ...params });
  const ctrl = new AbortController();
  let timedOut = false;
  const abort = () => ctrl.abort();
  signal?.addEventListener('abort', abort, { once: true });
  if (signal?.aborted) ctrl.abort();
  const timer = setTimeout(() => { timedOut = true; ctrl.abort(); }, 12000);
  let res;
  let data;
  try {
    res = await fetch(url, { signal: ctrl.signal });
    try { data = await res.json(); } catch (e) {
      if (e.name === 'AbortError') throw e;
      throw new SourceError('bad', 'Last.fm sent back something unreadable. Try again in a moment.');
    }
  } catch (e) {
    if (timedOut) throw new SourceError('timeout', 'Last.fm took too long to respond. Try again.');
    if (e.name === 'AbortError' || e instanceof SourceError) throw e;
    throw new SourceError('network', "Couldn't reach Last.fm. Check your connection and try again.");
  } finally { clearTimeout(timer); signal?.removeEventListener('abort', abort); }
  if (data.error) {
    const code = Number(data.error);
    if (code === 33) blockedUntil.set(key, Date.now() + accessCooldown);
    const friendly = {
      6: 'There is no Last.fm user with that name.',
      10: "The Last.fm API key isn't valid. Update it in Settings.",
      26: 'This Last.fm API key has been suspended. Update it in Settings.',
      29: 'Last.fm is getting too many requests right now. Wait a few seconds and try again.',
      17: 'This profile hides its recent listening.',
      33: proRequired,
    }[code];
    throw new SourceError(code === 6 ? 'notfound' : code === 17 ? 'hidden' : code || data.error, friendly || data.message);
  }
  return data;
}

const list = (x) => (x ? (Array.isArray(x) ? x : [x]) : []);
function img(images) {
  const arr = list(images);
  const src = (arr.find((i) => i.size === 'extralarge') || arr.find((i) => i.size === 'large') || arr[arr.length - 1] || {})['#text'] || '';
  return src.includes(STAR) ? '' : src;
}
const track = (t) => ({
  name: t.name,
  artist: t.artist?.['#text'] ?? t.artist?.name ?? '',
  album: t.album?.['#text'] ?? '',
  image: img(t.image),
  nowPlaying: t['@attr']?.nowplaying === 'true',
  t: t.date?.uts ? Number(t.date.uts) * 1000 : Date.now(),
  url: t.url,
});
const user = (u) => ({
  name: u.name,
  display: u.realname || u.name,
  image: img(u.image),
  playcount: Number(u.playcount || 0),
  since: Number(u.registered?.unixtime || u.registered?.['#text'] || 0) * 1000,
  url: u.url,
});

/* ---------- Public API ---------- */
export async function lookup(name, signal) {
  const [info, recent] = await Promise.allSettled([
    call('user.getinfo', { user: name }, signal),
    call('user.getrecenttracks', { user: name, limit: 3 }, signal),
  ]);
  if (info.status === 'rejected') throw info.reason;
  const out = { user: user(info.value.user), latest: [], hidden: false, simulated: false };
  if (recent.status === 'fulfilled') out.latest = list(recent.value.recenttracks?.track).map(track);
  else if (recent.reason?.code === 'hidden') out.hidden = true;
  else if (recent.reason?.name === 'AbortError' || recent.reason?.code === 33) throw recent.reason;
  return out;
}

export async function recent(name, limit, signal) {
  const d = await call('user.getrecenttracks', { user: name, limit }, signal);
  return list(d.recenttracks?.track).map(track).slice(0, limit + 1);
}

export async function profile(name, signal) {
  const dayStart = Math.floor(new Date().setHours(0, 0, 0, 0) / 1000);
  const weekStart = Math.floor(Date.now() / 1000) - 7 * 86400;
  const [info, rec, today, week] = await Promise.all([
    call('user.getinfo', { user: name }, signal),
    call('user.getrecenttracks', { user: name, limit: 20 }, signal).catch((e) => e),
    call('user.getrecenttracks', { user: name, from: dayStart, limit: 1 }, signal).catch(() => null),
    call('user.getrecenttracks', { user: name, from: weekStart, limit: 1 }, signal).catch(() => null),
  ]);
  const hidden = rec instanceof Error;
  if (hidden && rec.code !== 'hidden') throw rec;
  const total = (r) => Number(r?.recenttracks?.['@attr']?.total || 0);
  return {
    source: id, simulated: false, hidden,
    user: user(info.user),
    recent: hidden ? [] : list(rec.recenttracks?.track).map(track),
    today: total(today),
    week: total(week),
  };
}

// kind: artists | tracks | albums
export async function top(name, period, kind, signal, limit = 25) {
  const method = { artists: 'user.gettopartists', tracks: 'user.gettoptracks', albums: 'user.gettopalbums' }[kind];
  const d = await call(method, { user: name, period, limit }, signal);
  const key = { artists: 'topartists', tracks: 'toptracks', albums: 'topalbums' }[kind];
  const one = kind.slice(0, -1);
  return list(d[key]?.[one]).map((x) => ({
    name: x.name,
    artist: x.artist?.name || '',
    plays: Number(x.playcount || 0),
    image: kind === 'artists' ? '' : img(x.image),
    url: x.url,
  }));
}

export async function similar(artist, signal, limit = 15) {
  if (!isLive()) return [];
  const d = await call('artist.getsimilar', { artist, autocorrect: 0, limit }, signal);
  return list(d.similarartists?.artist).map((a) => ({ name: a.name, mbid: a.mbid || '', match: Number(a.match || 0) }))
    .filter((a) => a.name && Number.isFinite(a.match));
}

export async function artistContext(artist, signal) {
  if (!isLive()) return { tags: [] };
  const d = await call('artist.getinfo', { artist, autocorrect: 0 }, signal);
  const a = d.artist;
  if (!a || String(a.name).toLowerCase() !== artist.toLowerCase()) return { tags: [] };
  return { tags: musicalTags(list(a.tags?.tag).map((x) => x.name)),
    mbid: a.mbid || '', url: a.url || '' };
}

export async function searchArtists(artist, signal) {
  const d = await call('artist.search', { artist, limit: 15 }, signal);
  return list(d.results?.artistmatches?.artist);
}

export function musicalTags(tags) {
  return tags.filter(x=>typeof x==='string' && !/^(seen live|favorites?|favourites?|female vocalists?|male vocalists?|awesome|beautiful|cool|my |under |american|british|canadian|all$|albums? |artists? |\d{4}$)/i.test(x))
    .slice(0,5);
}

// Last.fm ranks these by global plays. Its album MBID is often a MusicBrainz
// release ID, so Discover resolves it to a release group before showing a rating.
export async function topAlbums(artist, signal, limit = 8) {
  if (!isLive()) return [];
  const d = await call('artist.gettopalbums', { artist, autocorrect: 0, limit }, signal);
  return list(d.topalbums?.album).map((a) => ({ name: a.name, artist: a.artist?.name || artist,
    mbid: a.mbid || '', plays: Number(a.playcount || 0), url: a.url || '' }))
    .filter((a) => a.name && a.artist.toLowerCase() === artist.toLowerCase());
}

// A starting track must be returned for the requested artist. Never substitute
// a text-generated title or a result from Last.fm autocorrection.
export function catalogueTracks(data, artist) {
  return list(data?.toptracks?.track).map((t) => ({name:t.name, artist:t.artist?.name || '',
    mbid:t.mbid || '', plays:Number(t.playcount || 0), listeners:Number(t.listeners || 0), url:t.url || ''}))
    .filter((t) => t.name && t.artist.toLowerCase() === artist.toLowerCase()
      && Number.isFinite(t.plays) && Number.isFinite(t.listeners) && t.plays>=0 && t.listeners>=0)
    .map((t) => ({...t,url:/^https:\/\/www\.last\.fm\//i.test(t.url) ? t.url : ''}));
}
export async function topTracks(artist, signal, limit = 5) {
  if (!isLive()) return [];
  return catalogueTracks(await call('artist.gettoptracks',{artist,autocorrect:0,limit},signal),artist);
}

// Keep fetched pages separately so a refresh or network failure resumes an
// anchored snapshot instead of starting a large history over again.
const checkpointKey = (pid) => `sync:lastfm:${pid}`;
const pageKey = (pid, page) => `${checkpointKey(pid)}:page:${page}`;

export async function clearCheckpoint(pid) {
  const meta = await idb.get(checkpointKey(pid));
  await idb.delMany([checkpointKey(pid), ...Array.from({ length: Math.max(0, (meta?.next || 1) - 1) }, (_, i) => pageKey(pid, i + 1))]);
}

// Page through a fixed snapshot of the whole scrobble history, 200 per page.
export async function importAll(name, { onProgress, signal, since = 0, pid = name } = {}) {
  if (!isLive()) throw new SourceError('nokey', 'Importing needs a Last.fm API key. Add one in Settings.');
  let meta = await idb.get(checkpointKey(pid));
  if (meta && (meta.name !== name || meta.since !== since || Date.now() - meta.created > 14 * 864e5)) {
    await clearCheckpoint(pid); meta = null;
  }
  const chunks = new Map();
  const unpack = (d) => {
    const rows = [];
    for (const t of list(d.recenttracks?.track)) {
      if (t['@attr']?.nowplaying === 'true' || !t.date?.uts) continue;
      rows.push({ t: Number(t.date.uts) * 1000, track: t.name, artist: t.artist?.['#text'] ?? '', album: t.album?.['#text'] ?? '', ms: null, skipped: null, src: 'lastfm' });
    }
    return rows;
  };
  if (!meta) {
    const to = Math.floor(Date.now() / 1000);
    const params = { user: name, limit: 200, to, ...(since ? { from: Math.floor(since / 1000) + 1 } : {}) };
    const first = await call('user.getrecenttracks', { ...params, page: 1 }, signal);
    const attr = first.recenttracks?.['@attr'] || {};
    const rows = unpack(first);
    meta = { name, since, to, pages: Math.max(1, Number(attr.totalPages || 1)), total: Number(attr.total || 0), next: 2, count: rows.length, created: Date.now() };
    chunks.set(1, rows);
    await idb.set(pageKey(pid, 1), rows);
    await idb.set(checkpointKey(pid), meta);
  }
  onProgress?.(meta.count, meta.total, meta.next > 2 ? 'resuming' : 'reading');
  const params = { user: name, limit: 200, to: meta.to, ...(since ? { from: Math.floor(since / 1000) + 1 } : {}) };
  const fetchPage = async (page) => {
      let tries = 0;
      for (;;) {
        try { return unpack(await call('user.getrecenttracks', { ...params, page }, signal)); } catch (e) {
          if (e.name === 'AbortError' || permanentPageErrors.has(e.code) || ++tries > 4) throw e;
          await wait(1200 * tries, signal);
        }
      }
  };
  while (meta.next <= meta.pages) {
    if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
    const pages = Array.from({ length: Math.min(3, meta.pages - meta.next + 1) }, (_, i) => meta.next + i);
    const results = await Promise.all(pages.map(fetchPage));
    for (let i = 0; i < pages.length; i++) {
      chunks.set(pages[i], results[i]);
      await idb.set(pageKey(pid, pages[i]), results[i]);
      meta.count += results[i].length;
    }
    meta.next += pages.length;
    await idb.set(checkpointKey(pid), meta);
    onProgress?.(meta.count, meta.total, 'reading');
    await wait(120, signal);
  }
  const rows = [];
  for (let page = 1; page <= meta.pages; page++) {
    const stored = chunks.get(page) || await idb.get(pageKey(pid, page));
    rows.push(...(stored || await fetchPage(page)));
  }
  rows.sort((a, b) => a.t - b.t);
  return rows;
}

export const estimateImport = (count) => Math.max(5, Math.round((count / 200 / 3) * 0.55));
