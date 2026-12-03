import test from 'node:test';
import assert from 'node:assert/strict';
import { coverYears, sampleSequences } from '../js/cover-years.js';
import { sampleArchive } from '../js/sources/demo.js';
import { cataloguePicture, releaseArt } from '../js/release-art.js';

globalThis.window = {};
globalThis.location = { protocol: 'http:', hostname: 'localhost' };
const { sampleShelf, monthChartHTML, sequenceHTML, recordOfTheYear } = await import('../js/views/home.js');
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

test('the featured cover opens the leading album in its year and owns the landing image priority', () => {
  for (const sample of coverYears) {
    const lead = sample.albums[0];
    const figure = recordOfTheYear(sample);
    assert.ok(figure.includes(albumHref('demo',lead.artist,lead.title,sample.year)));
    assert.ok(figure.includes(`src="${releaseArt(lead.title,lead.artist)}"`));
    assert.equal((figure.match(/fetchpriority="high"/g) || []).length,1);
    assert.doesNotMatch(sampleShelf(sample,'artists',false),/fetchpriority="high"/);
  }
});

test('monthly previews retain all twelve keyboard targets and link the chosen release to the selected month', () => {
  for (const year of coverYears) {
    for (const month of year.months) {
      const html = monthChartHTML(year,month);
      assert.equal((html.match(/data-sample-month=/g)||[]).length,12);
      assert.equal((html.match(/tabindex="0"/g)||[]).length,1);
      assert.ok(html.includes(`data-sample-month="${month.month}" aria-pressed="true" tabindex="0"`));
      assert.ok(html.includes(`href="#/demo/history/${year.year}/${String(month.month).padStart(2,'0')}"`));
      if (month.album) assert.ok(html.includes(albumHref('demo',month.album.artist,month.album.title,year.year,month.month)));
    }
    const peak = year.months.reduce((high,month)=>month.plays>high.plays?month:high);
    assert.ok(monthChartHTML(year).includes(`data-sample-month="${peak.month}" aria-pressed="true"`));
  }
});

test('artist and track charts show their own artwork, play count and working detail route for every year', () => {
  for (const year of coverYears) {
    for (const type of ['artists','tracks']) {
      const html = sampleShelf(year,type);
      const entries = html.split('<li>').slice(1);
      assert.equal(entries.length,3);
      for (const [index,entry] of entries.entries()) {
        const item = year[type][index];
        const artist = type === 'artists' ? item.name : item.artist;
        const route = type === 'artists' ? 'artist/'+encodeURIComponent(artist) : 'song/'+encodeURIComponent(artist)+'/'+encodeURIComponent(item.title);
        const art = type === 'artists' ? cataloguePicture('artist',artist,artist) : releaseArt(item.album,artist);
        assert.ok(art && entry.includes(`src="${art}"`));
        assert.ok(entry.includes(`href="#/demo/${route}"`));
        assert.ok(entry.includes(`${item.plays.toLocaleString('en')} plays`));
      }
    }
  }
});

test('sequence examples disclose their year, count and time window and open that exact release', () => {
  for (const pick of sampleSequences) {
    const html = sequenceHTML(pick);
    assert.ok(html.includes(`${pick.days} different days</strong> in ${pick.year}`));
    assert.ok(html.includes(`within ${pick.withinMinutes} minutes`));
    assert.ok(html.includes(albumHref('demo',pick.artist,pick.album,pick.year)));
    assert.ok(html.includes(`href="#/demo/song/${encodeURIComponent(pick.artist)}/${encodeURIComponent(pick.track)}"`));
    assert.ok(html.includes(`src="${releaseArt(pick.album,pick.artist)}"`));
  }
});
