import test from 'node:test';
import assert from 'node:assert/strict';
import { analyze } from '../js/analysis.js';

globalThis.window ??= {};
globalThis.location ??= { protocol: 'http:', hostname: 'localhost' };
const { albumHref, renderAlbum, renderHistory } = await import('../js/views/history.js');
const row = (month,day,artist,album,track) => ({ t: new Date(2024,month-1,day,12).getTime(),artist,album,track });
const history = [
  row(1, 5,'North / South','Home & Away','Same title'),
  row(2, 1,'North / South','Home & Away','Same title'),
  row(2, 3,'North / South','Home & Away','February only'),
  row(2, 4,'Another artist','Home & Away','Another version'),
  row(2, 4,'North / South','Different album','Elsewhere'),
  row(3, 1,'North / South','Home & Away','March only'),
];
const ctx = { pid: 'file', source: 'file', A: analyze(history) };

test('month links preserve artist, album and date; album track counts use only the selected recording and period', () => {
  const month = renderHistory(ctx,['2024','02']);
  assert.ok(month.includes(albumHref('file','North / South','Home & Away',2024,2)));
  assert.match(month,/4 recorded plays/);
  const album = renderAlbum(ctx,['North / South','Home & Away','2024','02']);
  assert.match(album,/#\/file\/history\/2024\/02/);
  assert.match(album,/2 recorded plays · 2 tracks/);
  assert.match(album,/Same title/);
  assert.match(album,/February only/);
  assert.doesNotMatch(album,/Another version|March only|Elsewhere/);
  assert.match(renderAlbum(ctx,['North / South','Home & Away']),/4 recorded plays · 3 tracks/);
});

test('comparisons use both recorded denominators, with no data for an unobserved month', () => {
  const compare = renderHistory(ctx,['2024','02','vs','2024','01']);
  assert.match(compare,/100\.0%/);
  assert.match(compare,/75\.0%/);
  assert.match(compare,/<td>1<\/td><td>4<\/td>/);
  assert.doesNotMatch(renderHistory(ctx,['2024','02','vs','2024','09']),/<table>/);
  assert.match(renderHistory(ctx,['2024','09']),/no saved plays/i);
});

test('missing album metadata retains artist and song routes, and invalid paths have an exit', () => {
  const bare = { ...ctx, A: analyze([row(1,5,'Artist',null,'Track')]) };
  const year = renderHistory(bare,['2024']);
  assert.match(year,/href="#\/file\/artist\/Artist"/);
  assert.match(year,/href="#\/file\/song\/Artist\/Track"/);
  assert.match(year,/no album titles attached/);
  assert.doesNotMatch(year,/href="#\/file\/album\//);
  assert.match(renderHistory(ctx,['2024','13']),/Choose a year/);
  assert.match(renderAlbum(ctx,['A','B','oops']),/Album unavailable/);
});
