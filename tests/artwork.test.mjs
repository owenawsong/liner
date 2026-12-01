import test from 'node:test';
import assert from 'node:assert/strict';
import { CATALOG } from '../js/sources/demo.js';
import { cataloguePicture, catalogueSource, noteImageFailure, releaseArt } from '../js/release-art.js';
import { sleeve, trackSleeve } from '../js/ui.js';

globalThis.window = {};
globalThis.location = {protocol: 'https:', hostname: 'example.org'};
const { art, artKey, storeArtwork } = await import('../js/meta.js');

test('each demo release and artist has distinct catalogue art available at first paint', async () => {
  const covers = new Set(), photos = new Set(), albums = new Set();
  for (const [artist, tracks] of Object.entries(CATALOG)) {
    const portrait = cataloguePicture('artist', artist);
    assert.match(portrait, /\/images\/artist\/[0-9a-f]{32}\//);
    photos.add(portrait);
    for (const { album } of tracks) {
      albums.add(JSON.stringify([artist, album]));
      const cover = releaseArt(album, artist);
      assert.match(catalogueSource('album', album, artist), /^https:\/\/www\.deezer\.com\/album\/\d+$/);
      assert.match(cover, /\/images\/cover\/[0-9a-f]{32}\//, album);
      covers.add(cover);
      assert.ok(sleeve(album, artist, {kind:'album', priority:true}).includes(`src="${cover}"`));
      assert.ok(trackSleeve({artist,album,name:'track'}).includes(`src="${cover}"`));
      assert.equal(await art('album',album,artist), cover);
    }
  }
  assert.equal(covers.size, albums.size);
  assert.equal(photos.size, Object.keys(CATALOG).length);
});

test('unknown or differently credited records have a neutral fallback and stay eligible for lookup', () => {
  for (const html of [sleeve('Blonde','Wrong artist'), sleeve('Blonde (Live)','Frank Ocean')]) {
    assert.doesNotMatch(html, /<svg|<img/);
    assert.match(html, /data-art=/);
    assert.match(html, /Cover unavailable/);
  }
  const url = 'https://example.invalid/stale.jpg';
  assert.equal(catalogueSource('album','Ctrl (Live)','SZA'), '');
  noteImageFailure(url);
  assert.ok(!sleeve('Ctrl','SZA',{img:url}).includes(url));
  assert.match(sleeve('Ctrl','SZA',{img:url, priority:true}), /loading="eager".*fetchpriority="high"/);
});

test('store results and browser cache respect the complete title and artist identity', () => {
  const item = {artistName:'Air', collectionName:'First', artworkUrl100:'https://is1-ssl.mzstatic.com/image/100x100bb.jpg'};
  assert.equal(storeArtwork([item], 'album', 'First', 'Air'), 'https://is1-ssl.mzstatic.com/image/400x400bb.jpg');
  assert.equal(storeArtwork([item], 'album', 'First (Live)', 'Air'), '');
  assert.equal(storeArtwork([item], 'album', 'First', 'Airborne'), '');
  assert.equal(storeArtwork([{...item,artworkUrl100:'https://example.org/cover.jpg'}], 'album', 'First', 'Air'), '');
  assert.notEqual(artKey('album','音楽','音'), artKey('album','音楽','楽'));
  assert.notEqual(artKey('album','First (Live)','Air'), artKey('album','First','Air'));
});

test('two identical artist lookups share one request and reuse its cached result', async t => {
  const portrait = 'https://cdn-images.dzcdn.net/images/artist/test.jpg';
  const requests = [];
  t.mock.method(globalThis, 'fetch', async url => {
    requests.push(JSON.parse(new URL(url, 'https://example.org').searchParams.get('q')));
    return Response.json({results:[portrait]});
  });
  const name = 'Previously unheard test artist';
  assert.deepEqual(await Promise.all([art('artist',name), art('artist',name)]), [portrait,portrait]);
  assert.equal(await art('artist',name), portrait);
  assert.deepEqual(requests, [[['artist',name,'']]]);
});
