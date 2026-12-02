import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSamplePreview } from '../scripts/build-year-covers.mjs';
import { coverYears, sampleSequences } from '../js/cover-years.js';
import { analyze, topIn } from '../js/analysis.js';
import { cataloguePicture, releaseArt } from '../js/release-art.js';

globalThis.window = {};
globalThis.location = {protocol:'http:', hostname:'localhost'};
const { renderHistory, renderAlbum, albumHref } = await import('../js/views/history.js');

test('precomputed years agree with the local-calendar archive and the linked month and album', async t => {
  const originalZone = process.env.TZ;
  t.after(() => { if (originalZone === undefined) delete process.env.TZ; else process.env.TZ = originalZone; });
  for (const zone of ['UTC','America/Vancouver','Pacific/Auckland']) {
    process.env.TZ = zone;
    // The archive is memoized per module. Each visitor generates their own local-date record.
    const { sampleArchive } = await import(`../js/sources/demo.js?zone=${zone}`);
    const rows = sampleArchive();
    const preview = buildSamplePreview(rows);
    assert.deepEqual(preview, {coverYears,sampleSequences}, zone);
    const record = analyze(rows);
    for (const year of coverYears) {
      assert.equal(year.months.reduce((sum,m) => sum + m.plays, 0), year.plays);
      assert.equal(Object.values(year.artistPlays).reduce((a,b) => a+b, 0), year.plays);
      assert.equal(record.years.find(y => y.y === year.year).n, year.plays);
      const from = new Date(year.year,0,1).getTime(), to = new Date(year.year+1,0,1).getTime();
      assert.deepEqual(year.artists, topIn(record,'artists',from,to,3).map(({name,plays}) => ({name,plays})));
      assert.deepEqual(year.tracks, topIn(record,'tracks',from,to,3)
        .map(({name,artist,album,plays}) => ({title:name,artist,album,plays})));
      for (const artist of year.artists) assert.ok(cataloguePicture('artist',artist.name,artist.name),artist.name);
      for (const track of year.tracks) assert.ok(releaseArt(track.album,track.artist),track.title);
    }
    const feb = coverYears.find(y => y.year === 2022).months[1];
    const ctx = {pid:'demo', source:'demo', A:record};
    const monthPage = renderHistory(ctx, ['2022','02']);
    assert.ok(monthPage.includes(feb.plays.toLocaleString('en') + ' recorded plays'));
    assert.ok(monthPage.includes(albumHref('demo',feb.album.artist,feb.album.title,2022,2)));
    const albumPage = renderAlbum(ctx, [feb.album.artist,feb.album.title,'2022','02']);
    assert.ok(albumPage.includes(feb.album.plays.toLocaleString('en') + ' recorded plays'));
    for (const track of feb.tracks) {
      assert.ok(albumPage.includes(`#/demo/song/${encodeURIComponent(feb.album.artist)}/${encodeURIComponent(track.title)}`));
    }
  }
});

test('month snapshots handle partial years, plays without album titles, different editions and filtered skips', () => {
  const play = (month, day, artist, album, track, ms = 60_000) => ({
    t:new Date(2020,month-1,day).getTime(), artist, album, track, ms,
  });
  const rows = [
    play(2,4,'A','Live','One'), play(2,6,'A','Live','One'), play(2,10,'A','Live','Two'),
    play(2,12,'B','Live','Other artist'), play(2,13,'A','Live (remaster)','Different edition'),
    play(2,14,'A','Live','Skip',29_999), play(2,16,'B','','Without an album',null),
    play(3,1,'B','','No album'),
  ];
  const {coverYears:[year],sampleSequences} = buildSamplePreview(rows,[2020],[]);
  assert.equal(year.plays,7);
  assert.deepEqual(year.artists,[{name:'A',plays:4},{name:'B',plays:3}]);
  // The second and third tracks tie; the earlier play ranks first as in the Library.
  assert.deepEqual(year.tracks,[
    {title:'One',artist:'A',album:'Live',plays:2},
    {title:'Two',artist:'A',album:'Live',plays:1},
    {title:'Other artist',artist:'B',album:'Live',plays:1},
  ]);
  assert.deepEqual(year.artistPlays,{A:4,B:3});
  assert.equal(year.months.length,12);
  assert.deepEqual(year.months[0],{month:1,plays:0,album:null,tracks:[]});
  assert.deepEqual(year.months[1],{month:2,plays:6,album:{title:'Live',artist:'A',plays:3},
    tracks:[{title:'One',plays:2},{title:'Two',plays:1}]});
  assert.deepEqual(year.months[2],{month:3,plays:1,album:null,tracks:[]});
  assert.deepEqual(sampleSequences,[]);
});

test('ranked tracks with a shared title keep their artist and never borrow cover art', () => {
  const rows = ['A','B','Skip'].map((artist,i) => ({
    t:new Date(2021,0,1,i).getTime(), artist, album:i===0?'Record':null,
    track:'Title', ms:i===2?29999:30000,
  }));
  const {coverYears:[year,empty]} = buildSamplePreview(rows,[2021,2022],[]);
  assert.deepEqual(year.tracks,[
    {title:'Title',artist:'A',album:'Record',plays:1},
    {title:'Title',artist:'B',album:null,plays:1},
  ]);
  assert.deepEqual(empty.tracks,[]);
  assert.deepEqual(empty.artists,[]);
});

test('the sequence evidence counts separate listening dates and actual album-track plays within the stated year', async () => {
  const { sampleArchive } = await import('../js/sources/demo.js');
  const rows = analyze(sampleArchive()).rows;
  for (const example of sampleSequences) {
    const period = rows.filter(r => new Date(r.t).getFullYear() === example.year);
    const dates = new Set();
    for (let i = 1; i < period.length; i++) {
      const before = period[i-1], after = period[i];
      if (before.artist !== example.source || after.artist !== example.artist || after.album !== example.album) continue;
      if (period[i-2]?.t === before.t || after.t === period[i+1]?.t) continue;
      const gap = after.t - before.t;
      if (gap > 0 && gap <= example.withinMinutes * 60000) dates.add(new Date(after.t).toDateString());
    }
    assert.equal(example.days,dates.size);
    assert.equal(example.trackPlays,period.filter(r => r.artist === example.artist && r.album === example.album && r.track === example.track).length);
  }
});
