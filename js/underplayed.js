import { tasteKey } from './taste.js';

const sequenceCache = new WeakMap();
const albumId = (artist, album) => `${artist}\u0000${album}`;
const alphabetical = (a, b) => a.localeCompare(b, 'en');

// A small album count matters only when there is evidence the listener knows the artist.
export function underplayedAlbum(record, taste, edition = 0) {
  if (!record?.albums?.length) return null;
  const totals = new Map(record.artists.map(artist => [artist.name, artist.n]));
  function passed(key) {
    const opinion = taste.items[key];
    return opinion?.status === 'hidden' || (opinion?.rating > 0 && opinion.rating <= 2);
  }
  const options = record.albums.filter(album => {
    const otherPlays = (totals.get(album.artist) || 0) - album.n;
    return album.n >= 1 && album.n <= 3 && otherPlays >= 10
      && !passed(tasteKey('artist', album.artist)) && !passed(tasteKey('album', album.album, album.artist));
  }).sort((left, right) => totals.get(right.artist) - totals.get(left.artist)
    || left.n - right.n || left.album.localeCompare(right.album));
  if (!options.length) return null;
  const album = options[Math.abs(Math.trunc(edition) || 0) % options.length];
  const total = totals.get(album.artist);
  const tracks = new Map();
  for (const row of record.rows) {
    if (row.artist === album.artist && row.album === album.album && row.track)
      tracks.set(row.track, (tracks.get(row.track) || 0) + 1);
  }
  const favorite = [...tracks].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
  return {
    lane: 'underplayed', artist: album.artist, recorded: true,
    album: { name: album.album, artist: album.artist, plays: album.n },
    track: favorite ? { name: favorite[0], artist: album.artist, plays: favorite[1] } : null,
    reason: `Of your ${total.toLocaleString('en')} plays of ${album.artist}, ${album.n === 1 ? 'only one came' : `only ${album.n} came`} from this record.`,
  };
}

function observedSequences(record) {
  const rows = record.rows;
  const cutoff = record.to - 90 * 864e5;
  const recent = new Map();
  for (let i = rows.length - 1; i >= 0 && rows[i].t >= cutoff; i--) {
    const artist = rows[i].artist;
    recent.set(artist, (recent.get(artist) || 0) + 1);
  }
  const favorites = new Set([...recent].filter(([, plays]) => plays >= 2)
    .sort((a, b) => b[1] - a[1] || alphabetical(a[0], b[0])).slice(0, 5).map(([artist]) => artist));
  if (!favorites.size) return [];
  const albums = new Map();
  const pairs = new Map();
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (!row.artist || !row.album || !row.track) continue;
    const id = albumId(row.artist, row.album);
    if (!albums.has(id)) albums.set(id, {plays:0, tracks:new Map()});
    const album = albums.get(id);
    album.plays++;
    album.tracks.set(row.track, (album.tracks.get(row.track) || 0) + 1);

    const prev = rows[i - 1];
    if (!prev || !favorites.has(prev.artist) || prev.artist.toLowerCase() === row.artist.toLowerCase()) continue;
    const gap = row.t - prev.t;
    // Tied timestamps do not establish which track played first on either side.
    if (gap <= 0 || gap > 30 * 60e3 || rows[i - 2]?.t === prev.t || rows[i + 1]?.t === row.t) continue;
    const key = `${prev.artist}\u0000${id}`;
    if (!pairs.has(key)) pairs.set(key, {source:prev.artist, artist:row.artist, title:row.album,
      id, dates:0, lastDate:'', starts:new Map(), album});
    const pair = pairs.get(key);
    const day = new Date(row.t).toDateString();
    if (pair.lastDate !== day) { pair.dates++; pair.lastDate = day; }
    pair.starts.set(row.track, (pair.starts.get(row.track) || 0) + 1);
  }
  return [...pairs.values()].filter(pair => pair.dates >= 2)
    .sort((a, b) => b.dates - a.dates || recent.get(b.source) - recent.get(a.source)
      || alphabetical(a.artist, b.artist) || alphabetical(a.title, b.title) || alphabetical(a.source, b.source))
    .map(pair => {
      const [track] = [...pair.starts].sort((a, b) => b[1] - a[1] || alphabetical(a[0], b[0]))[0];
      return {id:pair.id, lane:'paired', recorded:true, artist:pair.artist, dates:pair.dates,
        album:{name:pair.title, artist:pair.artist, plays:pair.album.plays}, source:{name:pair.source},
        track:{name:track, artist:pair.artist, plays:pair.album.tracks.get(track), recorded:true},
        reason:`On ${pair.dates.toLocaleString('en')} different days, your next recorded play after ${pair.source} came from this album within 30 minutes.`};
    });
}

export function pairedRecord(record, taste, edition = 0, excludeAlbum = null) {
  if (!record?.rows?.length) return null;
  if (!sequenceCache.has(record)) sequenceCache.set(record, observedSequences(record));
  const skip = typeof excludeAlbum?.album === 'object' ? excludeAlbum.album : excludeAlbum;
  const seen = new Set(skip ? [albumId(skip.artist, skip.name || skip.album)] : []);
  const passed = key => {
    const opinion = taste?.items?.[key];
    return opinion?.status === 'hidden' || (opinion?.rating > 0 && opinion.rating <= 2);
  };
  const eligible = sequenceCache.get(record).filter(pick => {
    if (seen.has(pick.id) || passed(tasteKey('artist', pick.source.name)) || passed(tasteKey('artist', pick.artist))
      || passed(tasteKey('album', pick.album.name, pick.artist))) return false;
    seen.add(pick.id);
    return true;
  });
  if (!eligible.length) return null;
  return eligible[Math.abs(Math.trunc(edition) || 0) % eligible.length];
}
