import test from 'node:test';
import assert from 'node:assert/strict';
import { underplayedAlbum, pairedRecord } from '../js/underplayed.js';
import { tasteKey } from '../js/taste.js';
import { analyze } from '../js/analysis.js';
import { sampleArchive } from '../js/sources/demo.js';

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

const base = Date.UTC(2026, 2, 1, 12);
const play = (day, minute, artist, album = 'Seed LP', track = 'Seed track') =>
  ({t:base + day * 864e5 + minute * 6e4, artist, album, track});
const noOpinions = {items:{}};
const recordOf = rows => ({rows, to:rows.at(-1)?.t});

test('a sequence uses distinct dates and its starting track count includes listens elsewhere on the album', () => {
  const record = recordOf([
    play(0, 0, 'Seed'), play(0, 30, 'First', 'Debut', 'Entrance'),
    play(0, 70, 'Seed'), play(0, 84, 'First', 'Debut', 'Entrance'),
    play(1, 0, 'Seed'), play(1, 3, 'First', 'Debut', 'B-side'),
    play(1, 80, 'First', 'Debut', 'Entrance'),
    play(2, 0, 'Seed'), play(2, 8, 'Other', 'Second', 'Opening'),
    play(3, 0, 'Seed'), play(3, 8, 'Other', 'Second', 'Opening'),
  ]);
  const pick = pairedRecord(record, noOpinions);
  assert.equal(pick.artist, 'First');
  assert.equal(pick.dates, 2);
  assert.equal(pick.album.plays, 4);
  assert.deepEqual(pick.track, {name:'Entrance', artist:'First', plays:3, recorded:true});
  assert.match(pick.reason, /2 different days.*after Seed.*within 30 minutes/);
  assert.equal(pairedRecord(record, noOpinions, 1).artist, 'Other');
  assert.equal(pairedRecord(record, noOpinions, 2).artist, 'First');
  assert.equal(pairedRecord(record, noOpinions, 0, pick.album).artist, 'Other');
  assert.equal(pairedRecord(record, noOpinions, 0, pick).artist, 'Other');
  for (const key of [tasteKey('artist','First'), tasteKey('album','Debut','First')]) {
    for (const feedback of [{status:'hidden'}, {rating:2}])
      assert.equal(pairedRecord(record, {items:{[key]:feedback}}).artist, 'Other');
  }
  assert.equal(pairedRecord(record, {items:{[tasteKey('artist','Seed')]:{rating:1}}}), null);
});

test('single-day repeats, long gaps, ties and intervening plays do not establish a recurring sequence', () => {
  const record = recordOf([
    play(0, 0, 'Seed'), play(0, 10, 'Guest', 'Guest LP', 'Intro'),
    play(0, 90, 'Seed'), play(0, 95, 'Guest', 'Guest LP', 'Intro'),
    play(1, 0, 'Seed'), play(1, 31, 'Guest', 'Guest LP', 'Intro'),
    play(2, 0, 'Seed'), play(2, 0, 'Tied'), play(2, 5, 'Guest', 'Guest LP', 'Intro'),
    play(3, 0, 'Seed'), play(3, 5, 'Guest', 'Guest LP', 'Intro'), play(3, 5, 'Tied'),
    play(4, 0, 'Seed'), play(4, 2, 'Intervening'), play(4, 5, 'Guest', 'Guest LP', 'Intro'),
  ]);
  assert.equal(pairedRecord(record, noOpinions), null);
});

test('the demo offers multiple source-backed album sequences independently of live catalogue access', () => {
  const record = analyze(sampleArchive());
  const excluded = {artist:'Frank Ocean', name:'Blonde'};
  const first = pairedRecord(record, noOpinions, 0, excluded);
  const second = pairedRecord(record, noOpinions, 1, excluded);
  for (const pick of [first, second]) {
    assert.ok(pick?.dates >= 2);
    assert.notEqual(pick.artist, pick.source.name);
    assert.notEqual(pick.album.name, excluded.name);
    const plays = record.rows.filter(row => row.artist === pick.artist && row.album === pick.album.name);
    assert.equal(plays.length, pick.album.plays);
    assert.equal(plays.filter(row => row.track === pick.track.name).length, pick.track.plays);
  }
  assert.notDeepEqual(first.album, second.album);
});

test('a repeated transition needs an artist who is still a recent favorite', () => {
  const rows = [
    play(0, 0, 'Seed'), play(0, 5, 'Guest', 'Guest LP', 'Intro'),
    play(1, 0, 'Seed'), play(1, 5, 'Guest', 'Guest LP', 'Intro'),
    play(200, 0, 'Now'), play(200, 4, 'Now'),
  ];
  assert.equal(pairedRecord(recordOf(rows), noOpinions), null);
  rows.push(play(201, 0, 'Seed'), play(201, 6, 'Seed'));
  assert.equal(pairedRecord(recordOf(rows), noOpinions).dates, 2);
});
