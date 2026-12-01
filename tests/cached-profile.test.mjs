import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.window = {};
globalThis.location = { protocol: 'http:', hostname: 'localhost' };
const { SOURCES } = await import('../js/core.js');
const { initialProfile } = await import('../js/views/profile.js');

test('a saved Last.fm record opens recent local tracks even when the provider is unreachable', async () => {
  const previous = SOURCES.lastfm;
  let requests = 0;
  SOURCES.lastfm = { profile: async () => { requests++; throw new Error('Offline'); } };
  try {
    const rows = [{ t: Date.UTC(2021, 4, 10), artist: 'Example', track: 'Last known play' }];
    const input = { pid: 'lastfm:listener', name: 'Listener', source: 'lastfm', archive: { live: { rows } }, A: { rows, from: rows[0].t } };
    const profile = await initialProfile(input);
    assert.equal(profile.saved, true);
    assert.equal(profile.recent[0].name, 'Last known play');
    assert.equal(requests, 0);
    // A completely filtered record must also remain accessible for changing settings.
    assert.deepEqual((await initialProfile({ ...input, A: null })).recent, []);
    assert.equal(requests, 0);
    await assert.rejects(initialProfile({ ...input, archive: {}, A: null }), /Offline/);
    assert.equal(requests, 1);
  } finally { SOURCES.lastfm = previous; }
});
