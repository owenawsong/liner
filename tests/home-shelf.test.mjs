import test from 'node:test';
import assert from 'node:assert/strict';
import { coverYears } from '../js/cover-years.js';
import { sampleArchive } from '../js/sources/demo.js';
import { releaseArt } from '../js/release-art.js';

globalThis.window = {};
globalThis.location = { protocol: 'http:', hostname: 'localhost' };
const { sampleShelf } = await import('../js/views/home.js');
const { albumHref } = await import('../js/views/history.js');

test('each sample shelf shows the actual three most played albums and opens its own year', () => {
  process.env.TZ = 'UTC';
  const plays = sampleArchive();
  for (const sample of coverYears) {
    const totals = new Map();
    for (const row of plays) {
      if (new Date(row.t).getUTCFullYear() !== sample.year || row.ms < 30_000 || !row.album) continue;
      const key = JSON.stringify([row.artist, row.album]);
      totals.set(key, (totals.get(key) || 0) + 1);
    }
    const leaders = [...totals.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3);
    const html = sampleShelf(sample);
    for (const [index, album] of sample.albums.entries()) {
      assert.deepEqual(leaders[index], [JSON.stringify([album.artist, album.title]), album.plays]);
      assert.ok(html.includes(albumHref('demo', album.artist, album.title, sample.year)));
      const url = releaseArt(album.title, album.artist);
      assert.ok(url && html.includes(`src="${url}"`));
    }
    assert.equal((html.match(/fetchpriority="high"/g) || []).length, 1);
  }
});
