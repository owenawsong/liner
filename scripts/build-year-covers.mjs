// Freeze the completed sample years used on the landing page. Running the live
// archive generator or querying a music service here would delay the first paint.
import { writeFile } from 'node:fs/promises';
import { sampleArchive } from '../js/sources/demo.js';

process.env.TZ = 'UTC';
const years = [2018, 2020, 2022, 2024, 2025];
const archive = sampleArchive();
const summaries = years.map(year => {
  const start = Date.UTC(year, 0);
  const end = Date.UTC(year + 1, 0);
  const days = Array((end - start) / 86400000).fill(0);
  const artists = new Map();
  for (const row of archive) {
    if (row.t < start || row.t >= end || row.ms < 30000) continue;
    days[Math.floor((row.t - start) / 86400000)]++;
    artists.set(row.artist, (artists.get(row.artist) || 0) + 1);
  }
  const leaders = [...artists].sort((a, b) => b[1] - a[1]).slice(0, 3).map(entry => entry[0]);
  return { year, artists: leaders, days };
});

const lines = summaries.map(summary => '  ' + JSON.stringify(summary)).join(',\n');
await writeFile(new URL('../js/cover-years.js', import.meta.url),
  '// Generated from the sample archive by scripts/build-year-covers.mjs (UTC).\n' +
  'export const coverYears = [\n' + lines + '\n];\n');
