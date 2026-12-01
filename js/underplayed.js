import { tasteKey } from './taste.js';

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
