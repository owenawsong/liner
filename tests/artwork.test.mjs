import test from 'node:test';
import assert from 'node:assert/strict';
import { CATALOG } from '../js/sources/demo.js';
import { cataloguePicture, catalogueSource, noteImageFailure, releaseArt, thumbnailSources, usableImage } from '../js/release-art.js';
import { sleeve, trackSleeve } from '../js/ui.js';

globalThis.window = {};
globalThis.location = {protocol: 'https:', hostname: 'example.org'};
const { art, artKey, retryArtwork, storeArtwork } = await import('../js/meta.js');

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
  assert.match(sleeve(name,name,{kind:'artist'}), /<img/);
  assert.equal(await art('artist',name,name), portrait);
  assert.deepEqual(requests, [[['artist',name,'']]]);
});

test('small covers request a suitable rendition and keep the catalogue original as fallback', () => {
  const source = releaseArt('Ctrl','SZA');
  const sources = thumbnailSources(source,48);
  assert.match(sources, /120x120-.* 120w,/);
  assert.match(sources, /250x250-.* 250w,/);
  assert.ok(sources.endsWith(source + ' 500w'));
  assert.equal(thumbnailSources(source,420),'');
  assert.equal(thumbnailSources('https://example.org/signed-cover.jpg',48),'');
  const html = sleeve('Ctrl','SZA',{size:48});
  assert.ok(html.includes('sizes="48px"') && html.includes('srcset=') && html.includes(`src="${source}"`));
  const attrs = new Set(['srcset','sizes']);
  const holder = {dataset:{}};
  const img = {src:source,currentSrc:source.replace('500x500','120x120'),
    closest:()=>holder,hasAttribute:key=>attrs.has(key),removeAttribute:key=>attrs.delete(key)};
  assert.equal(retryArtwork(img),true);
  assert.equal(attrs.size,0);
  assert.equal(usableImage(source),true);
});

test('an identified provider cover from one track is shared only with the same release', async () => {
  const song = {name:'Imported Song', artist:'Album Artist',album:'Imported record',image:'https://i.scdn.co/image/test-cover'};
  assert.ok(trackSleeve(song).includes(song.image));
  assert.ok(sleeve(song.album,song.artist).includes(song.image));
  assert.equal(await art('album',song.album,song.artist),song.image);
  assert.ok(!sleeve(song.album,'Different artist').includes(song.image));
  const unknown = 'https://unrelated.example/cover.jpg';
  sleeve('Another record',song.artist,{img:unknown});
  assert.ok(!sleeve('Another record',song.artist).includes(unknown));
});

test('an onscreen request overtakes waiting background lookups and can paint before the next wave', async t => {
  const batches = [];
  let completeFirst;
  const firstBatch = new Promise(resolve => { completeFirst = resolve; });
  let firstRequested;
  const sawRequest = new Promise(resolve => { firstRequested = resolve; });
  const photo = 'https://cdn-images.dzcdn.net/images/artist/queue-test.jpg';
  t.mock.method(globalThis,'fetch', async url => {
    const items = JSON.parse(new URL(url,'https://example.org').searchParams.get('q'));
    batches.push(items.map(item=>item[1]));
    if (batches.length === 1) { firstRequested(); await firstBatch; }
    return Response.json({results:items.map(()=>photo)});
  });
  const names = Array.from({length:10},(_,i)=>`Queue artist ${i}`);
  const background = names.map(name=>art('artist',name));
  await sawRequest;
  assert.deepEqual(batches,[names.slice(0,4)]);
  const urgent = art('artist',names[9],names[9],true);
  // An imported outlier must never invalidate a whole batch.
  assert.equal(await art('artist','x'.repeat(201)),'');
  completeFirst();
  assert.equal(await urgent,photo);
  assert.equal(batches.length,2);
  assert.equal(batches[1][0],names[9]);
  await Promise.all(background);
  assert.deepEqual(batches.map(batch=>batch.length),[4,4,2]);
});

test('an interrupted primary lookup stays eligible for a fresh lookup when Apple has no match', async t => {
  const cover = releaseArt('Ctrl','SZA');
  let requests = 0;
  t.mock.method(globalThis,'fetch',async url => {
    if (String(url).startsWith('https://itunes.apple.com/')) return Response.json({results:[]});
    requests++;
    return Response.json({results:[requests === 1 ? null : cover]});
  });
  const lookup = () => art('album','A present-day obscure record','New artist');
  assert.equal(await lookup(),null);
  assert.equal(await lookup(),cover);
  assert.equal(requests,2);
});
