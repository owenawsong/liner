import test from 'node:test';
import assert from 'node:assert/strict';
import { underplayedAlbum } from '../js/underplayed.js';
import { tasteKey } from '../js/taste.js';

test('finds a less-played album of a familiar artist using actual archive evidence and respects a pass', () => {
  const record = {
    artists: [{name:'Sable',n:23}, {name:'Unknown',n:1}],
    albums: [{artist:'Sable',album:'Habit',n:21},{artist:'Unknown',album:'Debut',n:1},{artist:'Sable',album:'Live',n:2}],
    rows: [{artist:'Sable',album:'Live',track:'Intro'}, {artist:'Sable',album:'Live',track:'Intro'}],
  };
  const pick = underplayedAlbum(record, {items:{}});
  assert.equal(pick.album.name, 'Live');
  assert.equal(pick.track.plays, 2);
  assert.match(pick.reason, /23 plays of Sable, only 2/);
  assert.equal(underplayedAlbum(record, {items:{[tasteKey('album','Live','Sable')]:{status:'hidden'}}}), null);
  assert.equal(underplayedAlbum({albums:[]}, {items:{}}), null);
});
