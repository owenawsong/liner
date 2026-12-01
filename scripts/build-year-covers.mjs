// Keep the sample shelf small enough to show before the full archive is opened.
import { writeFile } from 'node:fs/promises';
import { sampleArchive } from '../js/sources/demo.js';

process.env.TZ = 'UTC';
const years = [2018, 2020, 2022, 2024, 2025];
const buckets = new Map(years.map(year => [year, new Map()]));
for (const row of sampleArchive()) {
  const albums = buckets.get(new Date(row.t).getUTCFullYear());
  if (!albums || row.ms < 30_000 || !row.album) continue;
  const key = JSON.stringify([row.artist, row.album]);
  const album = albums.get(key) ?? { title: row.album, artist: row.artist, plays: 0 };
  album.plays++;
  albums.set(key, album);
}

const yearsJSON = years.map(year => {
  const albums = [...buckets.get(year).values()]
    .sort((a, b) => b.plays - a.plays || a.title.localeCompare(b.title)).slice(0, 3);
  return '  ' + JSON.stringify({ year, albums });
}).join(',\n');
await writeFile(new URL('../js/cover-years.js', import.meta.url),
  '// Generated from the sample archive by scripts/build-year-covers.mjs (UTC).\n' +
  'export const coverYears = [\n' + yearsJSON + '\n];\n');
