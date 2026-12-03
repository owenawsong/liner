// Artwork and artist details from open sources, cached in this browser.
// iTunes Search gives cover art (about 20 requests a minute), MusicBrainz gives
// genres, origin and start year (1 request a second). Both are fetched slowly in
// the background and every result is remembered, so each lookup happens once.
import { $$, idb, wait } from './ui.js';
import { artIdentity, artKey, artworkCache, cachedArt, noteImageFailure, thumbnailSources, usableImage } from './release-art.js';
export { artKey, cachedArt } from './release-art.js';
import { isLive as lastfmConfigured, searchArtists } from './sources/lastfm.js';

const mem = new Map();
let loaded = false;
let dirty = false;
let caching = true;
const loading = idb.get('meta').then(entries => {
  if (caching && entries) for (const [key, entry] of Object.entries(entries)) {
    if (!key.startsWith('art3:')) mem.set(key, entry);
    else if (entry?.until > Date.now() && !artworkCache.has(key)) artworkCache.set(key, entry);
  }
  loaded = true;
});

function save() {
  if (dirty || !caching) return;
  dirty = true;
  setTimeout(() => { dirty = false; if(caching)idb.set('meta', Object.fromEntries([...mem, ...artworkCache])); }, 1500);
}
// A wipe reloads the app. Outstanding lookups must not refill cleared storage.
export function clearMetadata(){caching=false;mem.clear();artworkCache.clear();}

const norm = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/\(.*?\)|\[.*?\]| - .*$/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const same = (a, b) => { const x = norm(a), y = norm(b); return x && y && (x === y || x.startsWith(y) || y.startsWith(x)); };

/* ---------- A polite queue per host ---------- */
function queue(gap) {
  const jobs = [];
  let running = false;
  const pump = async () => {
    if (running) return;
    running = true;
    while (jobs.length) {
      const job = jobs.shift();
      try { job.resolve(await job.fn()); } catch (e) { job.resolve(null); }
      await wait(gap);
    }
    running = false;
  };
  return (fn, front = false) => new Promise((resolve) => { front ? jobs.unshift({ fn, resolve }) : jobs.push({ fn, resolve }); pump(); });
}
const itunesQ = queue(3200);
const mbQ = queue(1100);
const inflight = new Map();

// Sound audits share the existing MusicBrainz queue instead of starting a second
// stream against its one-request-per-second limit. Only verified results cache.
export async function recordingForTrack(track,signal) {
  const {audioTrackKey,recordingSearchURL,selectRecording,audioJSON}=await import('./audio-coverage.js');
  await loading;
  const key=`recording:v1:${audioTrackKey(track)}`,cached=mem.get(key);
  if(cached&&Date.now()-cached.at<(cached.status==='matched'?30:7)*864e5)return cached;
  const pending=mbQ(async()=>{
    if(signal?.aborted)return null;
    try{const data=await audioJSON(recordingSearchURL(track),{signal});const result={...selectRecording(track,data),at:Date.now()};if(caching){mem.set(key,result);save();}return result;}
    catch(e){return {status:'error',error:e.message,at:Date.now()};}
  });
  if(!signal)return await pending||{status:'error',error:'Lookup did not complete'};
  let stop;
  const canceled=new Promise((_,reject)=>{stop=()=>reject(new DOMException('Audit paused','AbortError'));signal.addEventListener('abort',stop,{once:true});if(signal.aborted)stop();});
  try{return await Promise.race([pending,canceled])||{status:'error',error:'Lookup did not complete'};}
  finally{signal.removeEventListener('abort',stop);}
}

async function getJSON(url) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 9000);
  try {
    const r = await fetch(url, { signal: ctrl.signal });
    if (!r.ok) throw new Error(String(r.status));
    return await r.json();
  } finally { clearTimeout(timer); }
}

/* ---------- Artwork ---------- */
const big = (u) => u?.replace(/\/\d+x\d+bb\./, '/400x400bb.') || '';

async function fetchArt(kind, name, artist) {
  if (kind === 'artist') return '';
  const term = encodeURIComponent(`${artist} ${name}`);
  const entity = kind === 'track' ? 'song' : 'album';
  const d = await getJSON(`https://itunes.apple.com/search?term=${term}&entity=${entity}&limit=8`);
  return storeArtwork(d.results || [], kind, name, artist);
}

export function storeArtwork(results, kind, name, artist) {
  const creator = artIdentity(artist), title = artIdentity(name);
  if (!creator || !title || !['album', 'track'].includes(kind)) return '';
  const match = results.find(entry => artIdentity(entry.artistName) === creator
    && artIdentity(kind === 'album' ? entry.collectionName : entry.trackName) === title);
  if (!match?.artworkUrl100) return '';
  try {
    const url = new URL(match.artworkUrl100);
    return url.protocol === 'https:' && !url.username && !url.password && url.hostname.endsWith('.mzstatic.com') ? big(url.href) : '';
  } catch { return ''; }
}

// The worker searches four identities concurrently. Send one wave at a time so
// the first covers can paint without waiting for a screenful of slower records.
const batch = new Map();
let batchTimer = 0;
const apiHost = location.protocol === 'https:' || ['127.0.0.1', 'localhost'].includes(location.hostname);
let apiUnavailableUntil = 0;

let fetchingBatch = false;
function scheduleBatch() {
  if (batch.size && !fetchingBatch && !batchTimer) batchTimer = setTimeout(flush, 12);
}

async function flush() {
  batchTimer = 0;
  fetchingBatch = true;
  const jobs = [...batch.values()].sort((a, b) => b.priority - a.priority).slice(0, 4);
  jobs.forEach(job => batch.delete(job.key));
  const q = JSON.stringify(jobs.map(job => job.item));
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 12000);
  try {
    if (Date.now() < apiUnavailableUntil) throw new Error('Static host');
    const response = await fetch(`/api/art?q=${encodeURIComponent(q)}`, { signal: ctrl.signal });
    if (response.status === 404 || response.headers.get('content-type')?.includes('text/html')) {
      apiUnavailableUntil = Date.now() + 5 * 60000;
      throw new Error('Static host');
    }
    if (!response.ok) throw new Error('Artwork lookup unavailable');
    const data = await response.json();
    jobs.forEach((job, i) => job.done(data.results?.[i] ?? undefined));
  } catch { jobs.forEach(job => job.done(undefined)); }
  finally { clearTimeout(timer); fetchingBatch = false; scheduleBatch(); }
}

function viaApi(key, item, priority) {
  return new Promise(done => {
    batch.set(key, { key, item, done, priority });
    scheduleBatch();
  });
}

function viaItunes(kind, name, artist, front) {
  return itunesQ(() => fetchArt(kind, name, artist).catch(() => null), front);
}

export function art(kind, name, artist = '', front = false) {
  if (kind === 'artist') artist = '';
  const field = value => typeof value === 'string' && value.length <= 200 && !/\p{Cc}/u.test(value);
  if (!['artist','album','track'].includes(kind) || !field(name) || !name.trim() || !field(artist) || (kind !== 'artist' && !artist.trim())) return Promise.resolve('');
  const key = artKey(kind, name, artist);
  const hit = cachedArt(kind, name, artist);
  if (hit !== undefined) return Promise.resolve(hit);
  const priority = Number(front) || 0;
  if (inflight.has(key)) {
    const queued = batch.get(key);
    if (queued) queued.priority = Math.max(priority, queued.priority);
    return inflight.get(key);
  }
  const pending = (async () => {
    if (!loaded) {
      await loading;
      const saved = cachedArt(kind, name, artist);
      if (saved !== undefined) return saved;
    }
    if (globalThis.navigator?.onLine === false) return null;
    let url = apiHost && Date.now() >= apiUnavailableUntil ? await viaApi(key, [kind, name, artist], priority) : undefined;
    if (!usableImage(url) && kind !== 'artist') {
      const retryPrimary = url == null && apiHost && Date.now() >= apiUnavailableUntil;
      url = await viaItunes(kind, name, artist, front);
      if (url === '' && retryPrimary) url = null;
    }
    if (caching && (usableImage(url) || url === '')) {
      artworkCache.set(key, { url, until: Date.now() + (url ? 30 : 1) * 864e5 }); save();
    }
    return usableImage(url) ? url : url === '' ? '' : null;
  })().finally(() => inflight.delete(key));
  inflight.set(key, pending);
  return pending;
}

// Load covers near the viewport so long profiles don't queue hundreds at once.
const watched = new Set();
const observer = 'IntersectionObserver' in window ? new IntersectionObserver((entries) => {
  entries.forEach(({ target, isIntersecting, boundingClientRect }) => {
    if (!isIntersecting && target.isConnected) return;
    observer.unobserve(target); watched.delete(target);
    if (target.isConnected) startArt(target, boundingClientRect.bottom > 0 && boundingClientRect.top < window.innerHeight ? 2 : 1);
  });
}, { rootMargin: '200px 0px' }) : null;

function startArt(el, priority = 1) {
  if (el.dataset.done) return;
  el.dataset.done = '1';
  const [kind, name, artist] = JSON.parse(el.dataset.art);
  const hit = cachedArt(kind, name, artist);
  if (hit !== undefined) { apply(el, hit); return; }
  art(kind, name, artist, el.dataset.artPriority === 'high' ? 3 : priority).then(url => {
    if (!el.isConnected) return;
    apply(el, url);
    if (url === null && !el.dataset.lookupRetry) {
      el.dataset.lookupRetry = '1';
      const retry = () => {
        clearTimeout(timer);
        window.removeEventListener('online', retry);
        if (!el.isConnected) return;
        delete el.dataset.done;
        hydrate(el);
      };
      const timer = setTimeout(retry, 20000);
      window.addEventListener('online', retry, { once: true });
    }
  });
}

export function retryArtwork(image) {
  const holder = image.closest('.sleeve[data-art]');
  if (!holder) return;
  const failed = image.currentSrc || image.src;
  if (image.hasAttribute('srcset') && failed !== image.src) {
    // A derived size may fail even when the original image still works.
    image.removeAttribute('srcset');
    image.removeAttribute('sizes');
    return true;
  }
  noteImageFailure(failed);
  if (holder.dataset.artRetry) { holder.dataset.artState = 'missing'; return; }
  holder.dataset.artRetry = '1';
  delete holder.dataset.applied;
  delete holder.dataset.done;
  startArt(holder);
}

export function hydrate(root = document) {
  if (!root) return;
  const sleeves = root.matches?.('[data-art]') ? [root] : $$('[data-art]:not([data-done])', root);
  for (const el of sleeves) {
    if (el.dataset.done || watched.has(el)) continue;
    if (el.closest('.deck__cover:not(.is-on)')) continue;
    if (observer && !el.closest('.deck__cover') && el.dataset.artPriority !== 'high') { watched.add(el); observer.observe(el); }
    else startArt(el);
  }
}

export function observeArtwork(root) {
  hydrate(root);
  new MutationObserver(records => {
    let removed = false;
    for (const record of records) {
      if (record.removedNodes.length) removed = true;
      for (const node of record.addedNodes) {
        if (node.nodeType === 1 && node.tagName !== 'IMG' && node.isConnected) hydrate(node);
      }
    }
    if (removed) watched.forEach(el => {
      if (!el.isConnected) { observer.unobserve(el); watched.delete(el); }
    });
  }).observe(root, { childList: true, subtree: true });
}
function apply(el, url) {
  if (!url) { el.dataset.artState = 'missing'; return; }
  if (el.dataset.applied) return;
  el.dataset.applied = '1';
  const img = new Image();
  img.alt = '';
  img.decoding = 'async';
  if (el.dataset.artPriority === 'high') img.fetchPriority = 'high';
  const size = parseFloat(el.style.getPropertyValue('--s'));
  const sources = thumbnailSources(url, size);
  if (sources) { img.sizes = size + 'px'; img.srcset = sources; }
  img.onload = () => { el.dataset.artState = 'ready'; img.classList.add('in'); };
  el.append(img);
  img.src = url;
}

/* ---------- Artist details (MusicBrainz) ---------- */
export function cachedArtist(name) { return mem.get(`mb:${norm(name)}`); }
let mbUnavailableUntil = 0;

export function artistInfo(name, front = false) {
  const key = `mb:${norm(name)}`;
  if (mem.has(key)) return Promise.resolve(mem.get(key));
  if (inflight.has(key)) return inflight.get(key);
  if (Date.now() < mbUnavailableUntil) {
    const info = { tags: [], unavailable: true };
    mem.set(key, info);
    return Promise.resolve(info);
  }
  const p = mbQ(async () => {
    try {
      const d = await getJSON(`https://musicbrainz.org/ws/2/artist/?query=${encodeURIComponent(`artist:"${name}"`)}&fmt=json&limit=3`);
      const a = (d.artists || []).find((x) => x.score >= 90 && same(x.name, name));
      const info = a ? {
        tags: (a.tags || []).sort((x, y) => y.count - x.count).map((t) => t.name).filter((t) => !/^\d|seen live|favorite/i.test(t)).slice(0, 5),
        area: a.area?.name || a['begin-area']?.name || '',
        begin: a['life-span']?.begin?.slice(0, 4) || '',
        type: a.type || '',
        mbid: a.id,
      } : { tags: [], area: '', begin: '', type: '', mbid: '' };
      mem.set(key, info); save();
      return info;
    } catch {
      mbUnavailableUntil = Date.now() + 60000;
      const info = { tags: [], unavailable: true };
      mem.set(key, info);
      return info;
    } finally { inflight.delete(key); }
  }, front);
  inflight.set(key, p);
  return p;
}

// Last.fm album MBIDs generally identify a particular release. Resolve that
// release to the MusicBrainz release group (the album concept) before reading
// community ratings, and keep these calls on the shared 1/sec MusicBrainz queue.
export async function releaseGroupForAlbum(album) {
  const hasId = /^[0-9a-f-]{36}$/i.test(album.mbid || '');
  const key = `rg:v2:${hasId ? album.mbid : `${norm(album.artist)}|${norm(album.name)}`}`;
  if (mem.has(key)) return mem.get(key);
  if (inflight.has(key)) return inflight.get(key);
  if (Date.now() < mbUnavailableUntil) return null;
  const p = (async () => {
    const base = 'https://musicbrainz.org/ws/2/';
    let groupId = album.mbid;
    if (hasId) {
      const release = await mbQ(() => getJSON(`${base}release/${album.mbid}?inc=release-groups&fmt=json`).catch(() => null));
      groupId = release?.['release-group']?.id || album.mbid;
    } else {
      const query = `releasegroup:"${String(album.name).replace(/"/g, '')}" AND artist:"${String(album.artist).replace(/"/g, '')}"`;
      const found = await mbQ(() => getJSON(`${base}release-group/?query=${encodeURIComponent(query)}&fmt=json&limit=4`).catch(() => null));
      groupId = found?.['release-groups']?.find((g) => g.score >= 95 && norm(g.title) === norm(album.name)
        && g['artist-credit']?.some((a) => norm(a.artist?.name || a.name) === norm(album.artist)))?.id;
    }
    if (!groupId) return null;
    const group = await mbQ(() => getJSON(`${base}release-group/${groupId}?inc=ratings+genres+artist-credits&fmt=json`).catch(() => null));
    if (!group || norm(group.title) !== norm(album.name)
      || !group['artist-credit']?.some((a) => norm(a.artist?.name || a.name) === norm(album.artist))) return null;
    const value = Number(group.rating?.value), count = Number(group.rating?.['votes-count'] || 0);
    const info = { id: group.id, title: group.title, type: group['primary-type'] || '',
      date: group['first-release-date'] || '', rating: Number.isFinite(value) && count ? value : null,
      votes: count, genres: (group.genres || []).sort((a, b) => b.count - a.count).slice(0, 3).map((x) => x.name) };
    mem.set(key, info); save();
    return info;
  })().finally(() => inflight.delete(key));
  inflight.set(key, p);
  return p;
}

export async function critiqueCount(groupId) {
  if (!groupId) return null;
  const key = `cb:v1:${groupId}`;
  if (mem.has(key)) return mem.get(key);
  if (inflight.has(key)) return inflight.get(key);
  const p = (async () => {
    try {
      const d = await getJSON(`https://critiquebrainz.org/ws/1/review/?entity_id=${groupId}&entity_type=release_group&review_type=review&limit=0`);
      const count = Number(d.count || 0);
      mem.set(key, count); save();
      return count;
    } catch { return null; }
  })().finally(() => inflight.delete(key));
  inflight.set(key, p);
  return p;
}

export const ready = () => loading;

/* ---------- Listener counts (Last.fm), for the obscurity score ---------- */
const lastfmQ = queue(220);
// Search returns the audience of canonical spelling variants. artist.getInfo
// can attach a small, separate page to punctuation variants (e.g. Travi$ Scott)
// and make a globally popular artist look obscure. v4 checks both stylized
// dollar-sign names and plain spellings before selecting the largest match.
const audienceName = (name) => String(name || '').replace(/\$/g, 's').replace(/[+&]/g, ' and ').toLowerCase()
  .normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
export const cachedListeners = (name) => mem.get(`lfl4:${audienceName(name)}`);

export function listeners(name) {
  const key = `lfl4:${audienceName(name)}`;
  if (mem.has(key)) return Promise.resolve(mem.get(key));
  if (inflight.has(key)) return inflight.get(key);
  if (!lastfmConfigured()) return Promise.resolve(null);
  const p = lastfmQ(async () => {
    try {
      const matches = await searchArtists(name);
      if (name.includes('$')) matches.push(...await searchArtists(name.replace(/\$/g, 's')));
      const exact = matches.filter((x) => audienceName(x.name) === audienceName(name));
      const n = Math.max(0, ...exact.map((x) => Number(x.listeners || 0))) || null;
      mem.set(key, n); save();
      return n;
    } catch { return null; } finally { inflight.delete(key); }
  });
  inflight.set(key, p);
  return p;
}
