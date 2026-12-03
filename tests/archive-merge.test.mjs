import test from 'node:test';
import assert from 'node:assert/strict';
import { combineExports, combineListeningRows } from '../js/archive-merge.js';
import { readExport } from '../js/export.js';

const minute = 60_000, start = Date.UTC(2022, 10, 4, 9, 0);
const scrobble = (t, track = 'Pilot') => ({ t, track, artist: 'EVA', ms: null, skipped: null, src: 'lastfm' });
const exported = (t, track = 'Pilot') => ({ ...scrobble(t, track), artist: 'Eva', ms: 3 * minute, skipped: false, src: 'export' });
const pack = rows => ({ rows, extended: true, kind: 'extended', from: rows[0].t, to: rows.at(-1).t });

test('an export replaces only matching scrobbles, preserving older, newer and intervening plays', () => {
  const early = scrobble(Date.UTC(2017, 0, 1)), late = scrobble(Date.UTC(2025, 0, 1));
  const sameMomentOtherSong = scrobble(start, 'On vinyl');
  const betweenFiles = scrobble(start + 4 * 86_400_000);
  const rows = [exported(start + 3 * minute), exported(start + 7 * 86_400_000)];
  const archive = { export: pack(rows), live: { source: 'lastfm', rows: [early, scrobble(start), sameMomentOtherSong, betweenFiles, late] } };
  assert.deepEqual(combineListeningRows(archive), [early, sameMomentOtherSong, rows[0], betweenFiles, rows[1], late]);
});

test('one exported occurrence can match only one scrobble when a song repeats', () => {
  const first = scrobble(start), second = scrobble(start + 30_000);
  const detail = exported(start + 3 * minute);
  assert.deepEqual(combineListeningRows({ export: pack([detail]), live: { source: 'lastfm', rows: [first, second] } }), [second, detail]);
  assert.deepEqual(combineListeningRows({ export: pack([detail]), live: { source: 'spotify', rows: [{ ...first, t: detail.t, src: 'spotify' }] } }), [detail]);
});

test('disjoint exports remain available after a second import and retries are idempotent', () => {
  const earlier = pack([exported(start)]), later = pack([exported(start + 25 * minute)]);
  const joined = combineExports(later, earlier);
  assert.deepEqual(joined.rows, [...earlier.rows, ...later.rows]);
  assert.deepEqual(combineExports(joined, earlier).rows, joined.rows);
});

test('a basic file overlapping detailed exports keeps unmatched songs and dates between the files', async () => {
  const detailed = [0, 10].map(hour => ({
    ts: new Date(start + hour * 3600000).toISOString(), ms_played: 3 * minute,
    master_metadata_track_name: 'Pilot', master_metadata_album_artist_name: 'Eva',
  }));
  const basic = [
    { endTime: '2022-11-04 09:00', msPlayed: 3 * minute, trackName: 'Pilot', artistName: 'Eva' },
    { endTime: '2022-11-04 12:00', msPlayed: minute, trackName: 'Lunch break', artistName: 'Other artist' },
  ];
  const file = (name, rows) => ({ name, text: async () => JSON.stringify(rows) });
  const extendedFiles = detailed.map((r, i) => file(`Streaming_History_Audio_${i}.json`, [r]));
  const basicFile = file('StreamingHistory_music_0.json', basic);
  const all = await readExport([...extendedFiles, basicFile]);
  const separately = combineExports(await readExport([basicFile]), await readExport(extendedFiles));
  assert.deepEqual(all.rows.map(row => row.track), ['Pilot', 'Lunch break', 'Pilot']);
  assert.deepEqual(all.rows, separately.rows);
});
