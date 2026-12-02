import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSamplePreview } from '../scripts/build-year-covers.mjs';
import { coverYears, sampleSequences } from '../js/cover-years.js';
import { analyze } from '../js/analysis.js';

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
  assert.deepEqual(year.artistPlays,{A:4,B:3});
  assert.equal(year.months.length,12);
  assert.deepEqual(year.months[0],{month:1,plays:0,album:null,tracks:[]});
  assert.deepEqual(year.months[1],{month:2,plays:6,album:{title:'Live',artist:'A',plays:3},
    tracks:[{title:'One',plays:2},{title:'Two',plays:1}]});
  assert.deepEqual(year.months[2],{month:3,plays:1,album:null,tracks:[]});
  assert.deepEqual(sampleSequences,[]);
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
