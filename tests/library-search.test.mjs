import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.window = {};
globalThis.location = {protocol:'http:',hostname:'localhost'};
const {libraryArgs,libraryOptions,librarySearchIndex,findLibraryMatches,albumGrid} = await import('../js/views/profile.js');
const {topIn} = await import('../js/analysis.js');
const {linker} = await import('../js/views/detail.js');

test('a shared search round-trips punctuation, inclusive dates and ranking metric', () => {
  const options = {query:'AC/DC #1',period:'custom',from:'2024-02-01',to:'2024-02-29',metric:'minutes',mode:'live'};
  const path = libraryArgs('tracks',options).map(encodeURIComponent).join('/');
  assert.equal(path,'tracks/search/AC%2FDC%20%231/in/custom/from/2024-02-01/to/2024-02-29/by/minutes/source/live');
  assert.deepEqual(libraryOptions(path.split('/').map(decodeURIComponent)),options);
  assert.deepEqual(libraryArgs('genres',{query:'AC/DC',metric:'minutes',period:'y2024'}),['genres','in','y2024']);
});

test('a low-ranked song is searchable by artist and title inside the selected period', () => {
  const archive = {rows:Array.from({length:102},(_,i)=>({t:i,track:'Song '+i,artist:'Singer',ms:90000}))};
  archive.rows.push({t:102,track:'Oceán',artist:'Band / B',ms:120000});
  const ranked = topIn(archive,'tracks',0,103,Infinity,'minutes');
  const result = findLibraryMatches(librarySearchIndex(ranked),'b ocean');
  assert.deepEqual(result.map(row=>[row.item.name,row.item.artist,row.item.plays,row.item.unit]),[['Oceán','Band / B',2,'min']]);
  const plays = librarySearchIndex(topIn(archive,'tracks',0,103,Infinity));
  assert.equal(findLibraryMatches(plays,'ocean')[0].rank,103);
  assert.deepEqual(findLibraryMatches(librarySearchIndex(topIn(archive,'tracks',0,102,Infinity)),'ocean'),[]);
});

test('albums sharing a title retain their separate artist routes, original ranks and pagination', () => {
  const ranked = [{name:'Home',artist:'First'},{name:'$$$',artist:'Other'},{name:'Home',artist:'A/B'}];
  const matches = findLibraryMatches(librarySearchIndex(ranked),'home');
  const albums = matches.map(({item,rank})=>({...item,libraryRank:rank}));
  const html = albumGrid(albums,linker('demo',{}).rank);
  assert.match(html,/#\/demo\/album\/First\/Home/);
  assert.match(html,/#\/demo\/album\/A%2FB\/Home/);
  assert.match(html,/class="library-rank">03</);
  assert.match(albumGrid(albums.slice(0,1),null,1,2),/Show 1 more/);
  assert.equal(findLibraryMatches(librarySearchIndex(ranked),'$$$')[0].rank,2);
});
