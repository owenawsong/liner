// Precompute the front-page sample so opening Sleeve never loads the full archive.
import { writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { analyze, lowerBound, topIn } from '../js/analysis.js';
import { sampleArchive } from '../js/sources/demo.js';
import { pairedRecord } from '../js/underplayed.js';

const shelfYears = [2018, 2020, 2022, 2024, 2025];
const sequenceYears = [2018, 2022, 2024];
const noOpinions = {items:{}};

function albumLeaders(record, from, to, limit) {
  return topIn(record, 'albums', from, to, limit).map(({name,artist,plays}) => ({title:name,artist,plays}));
}

function monthlySnapshot(record, year, month) {
  const from = new Date(year, month - 1, 1).getTime();
  const to = new Date(year, month, 1).getTime();
  const start = lowerBound(record.rows, from);
  const end = lowerBound(record.rows, to);
  const [album = null] = albumLeaders(record, from, to, 1);
  const counts = new Map();
  if (album) {
    for (let i = start; i < end; i++) {
      const row = record.rows[i];
      if (row.artist === album.artist && row.album === album.title) {
        counts.set(row.track, (counts.get(row.track) || 0) + 1);
      }
    }
  }
  // Same tie order as the album detail page: the first recorded appearance wins.
  const tracks = [...counts].sort((a,b) => b[1] - a[1]).slice(0,3).map(([title,plays]) => ({title,plays}));
  return {month, plays:end - start, album, tracks};
}

export function buildSamplePreview(rows, years = shelfYears, examples = sequenceYears) {
  const record = analyze(rows);
  const sampleSequences = [];
  const coverYears = years.map(year => {
    const from = new Date(year, 0, 1).getTime();
    const to = new Date(year + 1, 0, 1).getTime();
    const start = lowerBound(record.rows, from);
    const end = lowerBound(record.rows, to);
    const months = Array.from({length:12}, (_,i) => monthlySnapshot(record, year, i + 1));
    const artistRanks = topIn(record, 'artists', from, to, Infinity);
    const artistPlays = Object.fromEntries(artistRanks.map(a => [a.name, a.plays]));
    const artists = artistRanks.slice(0,3).map(({name,plays}) => ({name,plays}));
    const tracks = topIn(record, 'tracks', from, to, 3).map(({name,artist,album,plays}) =>
      ({title:name, artist, album:album || null, plays}));
    if (examples.includes(year) && end > start) {
      // Restrict both the recent favorites and historical sequences to the displayed year.
      const paired = pairedRecord({rows:record.rows.slice(start, end), to:record.rows[end - 1].t}, noOpinions);
      if (paired) sampleSequences.push({
        year, source:paired.source.name, artist:paired.artist, album:paired.album.name,
        track:paired.track.name, days:paired.dates, withinMinutes:30, trackPlays:paired.track.plays,
      });
    }
    return {year, albums:albumLeaders(record, from, to, 3), artists, tracks, plays:end - start, artistPlays, months};
  });
  return {coverYears, sampleSequences};
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.env.TZ = 'UTC';
  const { coverYears, sampleSequences } = buildSamplePreview(sampleArchive());
  const compactArray = values => '[\n' + values.map(value => '  ' + JSON.stringify(value)).join(',\n') + '\n]';
  await writeFile(new URL('../js/cover-years.js', import.meta.url),
    '// Generated from counted sample plays by scripts/build-year-covers.mjs.\n' +
    'export const coverYears = ' + compactArray(coverYears) + ';\n' +
    'export const sampleSequences = ' + compactArray(sampleSequences) + ';\n');
}
