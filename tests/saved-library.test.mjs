import test from 'node:test';
import assert from 'node:assert/strict';
import { parseSavedCsv, mergeSaved, savedSummary, importSavedFiles, readSavedLibrary, clearSavedLibrary } from '../js/saved-library.js';
import { idb, store } from '../js/ui.js';

const trackId = '4iV5W9uYEdYUVa79Axb7Rh';
const albumId = '0sNOF9WDwhWunNAHPD3Baj';
const image = 'https://i.scdn.co/image/ab67616d0000b273test';
const quote = value => `"${String(value).replaceAll('"','""')}"`;
const csv = rows => '\uFEFF'+rows.map(row => row.map(quote).join(',')).join('\r\n');
const tracks = ['Track URI','Track Name','Artist URI(s)','Artist Name(s)','Album URI','Album Name','Album Artist URI(s)','Album Artist Name(s)','Album Image URL','Disc Number','Album Release Date','Added At'];
const trackRow = ['spotify:track:'+trackId,'A "rare",\ntrack','spotify:artist:one, spotify:artist:two','Tyler\\, The Creator, Arca','spotify:album:'+albumId,'Archive','','',image,'1','1995-06-01','2020-02-29T12:20:25Z'];
const albums = ['Album URI','Album Name','Album Artist URI(s)','Album Artist Name(s)','Album Image URL','Album Release Date','Added At'];
const albumRow = ['https://open.spotify.com/album/'+albumId+'?si=test','Archive','','Arca',image,'1995-06-01','2021-12-11'];

test('real track fields survive BOM, multiline rows, literal artist commas, and RFC quoting',()=>{
  const {items:[item],skipped} = parseSavedCsv(csv([tracks,trackRow]));
  assert.equal(skipped,0);
  assert.deepEqual(item,{key:'track|'+trackId,kind:'track',title:'A "rare",\ntrack',artists:['Tyler, The Creator','Arca'],id:trackId,album:'Archive',image,date:'2020-02-29'});
});

test('saved album exports stay albums and Spotify URI forms resolve to the original record',()=>{
  const {items:[album]} = parseSavedCsv(csv([albums,albumRow]));
  assert.equal(album.kind,'album');
  assert.deepEqual(album.artists,['Arca']);
  assert.equal(album.id,albumId);
  assert.equal(album.date,'2021-12-11');
});

test('localised columns resolve to the same fields, dates are never inferred from releases',()=>{
  const {items} = parseSavedCsv(csv([['Nom du titre',"Nom(s) de l'artiste","Nom de l'album","Date de sortie de l'album",'Ajouté le'],['Écho','Ana','Ciel','1999-05-22','2021-02-29'],['Jour','Ana','Ciel','1999-05-22','']]));
  assert.deepEqual(items.map(v=>[v.title,v.kind,v.date]),[['Écho','track',''],['Jour','track','']]);
  assert.equal(savedSummary(items).undated,2);
});

test('only named rows count, external image endpoints and forged track links are discarded',()=>{
  const bad = [...trackRow]; bad[0]='https://tracker.example/test'; bad[8]='https://i.scdn.co.tracker.example/test';
  const {items:[item],skipped} = parseSavedCsv(csv([tracks,bad,['','No artist'],['','','','No title']]));
  assert.equal(skipped,2); assert.equal(item.id,''); assert.equal(item.image,'');
  for(const value of ['https://i.scdn.co@tracker.example/','data:image/png;base64,test','http://i.scdn.co/image/abc','https://i.scdn.co:7777/x']) {
    const row=[...trackRow]; row[8]=value;
    assert.equal(parseSavedCsv(csv([tracks,row])).items[0].image,'');
  }
});

test('multiple playlists count a saved record once on its earliest known added date',()=>{
  const [track] = parseSavedCsv(csv([tracks,trackRow])).items;
  const [album] = parseSavedCsv(csv([albums,albumRow])).items;
  const first = mergeSaved(null,[{...track,date:'',image:''},album]);
  const next = mergeSaved(first,[{...track,date:'2022-03-02'},track]);
  assert.equal(first.items[0].date,'');
  assert.equal(next.items.length,2);
  assert.equal(next.items[0].image,image);
  assert.equal(next.items[0].date,'2020-02-29');
  assert.deepEqual(mergeSaved(next,[track,album]),next);
  assert.deepEqual(savedSummary(next.items),{tracks:1,albums:1,undated:0,years:[['2020',1],['2021',1]],artists:[['Arca',2],['Tyler, The Creator',1]]});
});

test('legacy rows without Spotify IDs match across repeat imports and keep different releases',()=>{
  const {items} = parseSavedCsv('Track Name,Artist,Album Name\nDawn,Ana,Home\n dawn ,ANA,home\nDawn,Ana,Live');
  assert.equal(mergeSaved(null,items).items.length,2);
});

test('rejects malformed, empty, and unrelated CSV including raw streaming history',()=>{
  for(const source of ['','title,plays\nHi,39','Track Name,Artist Name(s)\n,','Track Name,Artist Name(s)\n"a,closed','Track Name,Artist Name(s)\n"a"X,hi','endTime,artistName,trackName,msPlayed\n2023,Mitski,Love,100']) {
    assert.throws(()=>parseSavedCsv(source));
  }
});

test('multi-file import commits once after parsing, resumes from storage, and preserves prior data on failure',async t=>{
  const database = new Map(), markers = new Map();
  t.mock.method(idb,'update',async (key,fn) => {const value=fn(database.get(key));database.set(key,value);return value;});
  t.mock.method(idb,'get',async key=>database.get(key));
  t.mock.method(store,'set',(key,value)=>value==null?markers.delete(key):markers.set(key,value));
  const file = (name,text)=>({name,text:async()=>text});
  const a = file('Liked Songs.csv',csv([tracks,trackRow])), b = file('Albums.CSV',csv([albums,albumRow]));
  const result = await importSavedFiles([a,b]);
  assert.equal(result.added,2); assert.equal(markers.get('liner.savedLibrary'),'1');
  assert.equal((await importSavedFiles([a,a])).added,0);
  await assert.rejects(importSavedFiles([a,file('bad.csv','bad')]),/bad.csv/);
  await assert.rejects(importSavedFiles([file('saved.zip','')]),/unpack/);
  assert.equal((await readSavedLibrary()).items.length,2);
  assert.equal(idb.update.mock.calls.length,2);
  await clearSavedLibrary();
  assert.equal(markers.has('liner.savedLibrary'),false);
  assert.deepEqual((await readSavedLibrary()).items,[]);
});
