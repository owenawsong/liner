import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.location = {protocol:'http:', hostname:'localhost'};
globalThis.window = {};
const {candidatePool} = await import('../js/discovery.js');
const {buildRecommendations, savedRecommendations} = await import('../js/recommendations.js');
const {idb} = await import('../js/ui.js');

test('a cached empty seed cannot hide a blocked Last.fm catalogue or trigger later batches', async t => {
  t.mock.method(idb, 'get', async key => key.endsWith(':cached') ? {at:Date.now(), value:[]} : null);
  t.mock.method(globalThis, 'fetch', async () => Response.json({error:'33'}));
  window.LINER_CONFIG = {lastfmApiKey:'candidate-test'};
  const progress = [];
  const seeds = ['Cached', 'Blocked', 'Later'].map(name => ({name}));
  await assert.rejects(candidatePool({artists:[]}, seeds, undefined, done => progress.push(done)),
    error => error.code === 33);
  assert.deepEqual(progress, []);
  assert.equal(globalThis.fetch.mock.callCount(), 1);
});

test('a provider restriction leaves a measured revisit available and can recover with another key', async t => {
  t.mock.method(idb, 'get', async () => null);
  t.mock.method(idb, 'set', async () => true);
  t.mock.method(globalThis, 'fetch', async url => {
    assert.equal(url.searchParams.get('method'), 'artist.getsimilar');
    return Response.json(url.searchParams.get('api_key') === 'working-test'
      ? {similarartists:{artist:[]}} : {error:33});
  });
  window.LINER_CONFIG = {lastfmApiKey:'board-test'};
  const to = Date.UTC(2026, 8, 30), from = to - 200 * 864e5;
  const rows = Array.from({length:15}, (_, i) => ({t:from + i, artist:'Earlier', album:'Home', track:'Intro'}));
  rows.push({t:to, artist:'Current', album:'Today', track:'Now'});
  const A = {from, to, plays:rows.length, rows, artists:[{name:'Earlier', n:15}, {name:'Current', n:1}],
    albums:[{artist:'Earlier', album:'Home', n:15}, {artist:'Current', album:'Today', n:1}]};
  const ctx = {pid:'provider-test', A, taste:{items:{}}, source:'file'};
  const board = await buildRecommendations(ctx);
  assert.match(board.warning, /outside your listening history.*Last\.fm.*owner/);
  assert.equal(board.starts.current, null);
  assert.equal(board.starts.explore, null);
  assert.equal(board.starts.revisit.album.name, 'Home');
  assert.equal(board.starts.revisit.album.plays, 15);
  assert.equal(await savedRecommendations(ctx.pid, A, ctx.taste), null);

  window.LINER_CONFIG = {lastfmApiKey:'working-test'};
  const recovered = await buildRecommendations(ctx);
  assert.match(recovered.warning, /No unheard artists matched/);
  assert.equal(recovered.starts.revisit.album.name, 'Home');
});
