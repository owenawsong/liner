import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.window = { LINER_CONFIG: { lastfmApiKey: 'test-fixture' } };
globalThis.location = { protocol: 'http:', hostname: 'localhost' };
const { lookup, recent, importAll, searchArtists, checkConnection } = await import('../js/sources/lastfm.js');
const { idb } = await import('../js/ui.js');
const { mountLookup } = await import('../js/views/connect.js');
const { leave } = await import('../js/core.js');

test('setup checks access once without transmitting a username and rechecks a replacement key', async t => {
  const config = window.LINER_CONFIG;
  const previous = config.lastfmApiKey;
  t.after(() => { config.lastfmApiKey = previous; });
  const requests = [];
  t.mock.method(globalThis, 'fetch', async url => {
    requests.push(url);
    assert.equal(url.searchParams.has('user'), false);
    return requests.length === 1 ? Response.json({error:33}, {status:403}) : Response.json({artists:[]});
  });
  config.lastfmApiKey = 'check-blocked';
  assert.deepEqual(await Promise.all([checkConnection(),checkConnection()]), ['pro-required','pro-required']);
  config.lastfmApiKey = 'check-working';
  assert.equal(await checkConnection(), 'ready');
  assert.equal(requests.length, 2);
});

test('a valid username with a blocked API key gets working alternate routes, not an account error', async t => {
  t.mock.method(globalThis, 'fetch', async url => {
    const info = url.searchParams.get('method') === 'user.getinfo';
    return Response.json(info ? { user: { name: 'fixture' } } : { error: '33', message: 'Pro Required' }, { status: info ? 200 : 403 });
  });
  await assert.rejects(lookup('fixture'), error => error.code === 33 && /owner of the API key/.test(error.message));
  const control = { addEventListener() {}, setAttribute() {} };
  let finish;
  const errorMarkup = new Promise(resolve => { finish = resolve; });
  const out = { set innerHTML(html) { if (html.includes('lookup__msg--bad')) finish(html); } };
  const root = { querySelector(selector) { return selector === '.lookup__out' ? out : control; } };
  try {
    mountLookup(root, { initial: 'fixture', id: 'fixture', onConfirm() { assert.fail('Unavailable history confirmed'); } });
    const html = await errorMarkup;
    for (const href of ['#/start/file', '#/demo/history', '#/settings']) assert.ok(html.includes(`href="${href}"`));
    assert.doesNotMatch(html, /set up an account/);
  } finally { leave(); }
});

test('a Pro restriction stops requests for that key across accounts and catalogue calls until its cooldown expires', async t => {
  const config = window.LINER_CONFIG;
  const initialKey = config.lastfmApiKey;
  t.after(() => { config.lastfmApiKey = initialKey; });
  let time = Date.now();
  t.mock.method(Date, 'now', () => time);
  const requests = [];
  t.mock.method(globalThis, 'fetch', async url => {
    const key = url.searchParams.get('api_key');
    requests.push(key);
    if (requests.length === 1) return Response.json({ error: 33 }, { status: 403 });
    return Response.json({ recenttracks: { track: [] } });
  });
  config.lastfmApiKey = 'circuit-test-A';
  await assert.rejects(recent('first', 1), { code: 33 });
  await assert.rejects(recent('second', 1), { code: 33 });
  await assert.rejects(searchArtists('Fixture artist'), { code: 33 });
  config.lastfmApiKey = 'circuit-test-B';
  assert.deepEqual(await recent('first', 1), []);
  config.lastfmApiKey = 'circuit-test-A';
  await assert.rejects(recent('first', 1), { code: 33 });
  time += 5 * 60 * 1000;
  assert.deepEqual(await recent('first', 1), []);
  assert.deepEqual(requests, ['circuit-test-A', 'circuit-test-B', 'circuit-test-A']);
});

test('a paged import preserves its checkpoint and skips retry delays for access or account errors', async t => {
  const pid = 'fixture-checkpoint';
  const key = `sync:lastfm:${pid}`;
  const initialKey = window.LINER_CONFIG.lastfmApiKey;
  t.after(() => { window.LINER_CONFIG.lastfmApiKey = initialKey; });
  const checkpoint = { name: 'fixture', since: 0, to: 42, pages: 2, total: 2, next: 2, count: 1, created: Date.now() };
  const saved = new Map([[key, structuredClone(checkpoint)], [`${key}:page:1`, [{ t: 1000, track: 'First' }]]]);
  t.mock.method(idb, 'get', async k => structuredClone(saved.get(k)));
  t.mock.method(idb, 'set', async (k, value) => saved.set(k, structuredClone(value)));
  let errorCode;
  let requests = 0;
  t.mock.method(globalThis, 'fetch', async url => {
    requests++;
    assert.equal(url.searchParams.get('page'), '2');
    assert.equal(url.searchParams.get('to'), '42');
    if (errorCode) return Response.json({ error: errorCode, message: 'Unavailable' }, { status: 403 });
    return Response.json({ recenttracks: { track: [{ name: 'Second', date: { uts: '2' }, artist: { '#text': 'Artist' } }] } });
  });
  const actualTimeout = globalThis.setTimeout;
  t.mock.method(globalThis, 'setTimeout', (callback, delay, ...args) => {
    assert.ok(delay !== 1200, 'Access errors should never enter retry backoff');
    return actualTimeout(callback, delay, ...args);
  });
  for (const [code, expected] of [[10, 10], [26, 26], [6, 'notfound'], [17, 'hidden'], [33, 33]]) {
    errorCode = code;
    window.LINER_CONFIG.lastfmApiKey = `checkpoint-fixture-${code}`;
    const before = requests;
    await assert.rejects(importAll('fixture', { pid }), { code: expected });
    assert.equal(requests, before + 1);
    assert.deepEqual(saved.get(key), checkpoint);
  }
  errorCode = null;
  window.LINER_CONFIG.lastfmApiKey = 'checkpoint-working-key';
  const rows = await importAll('fixture', { pid });
  assert.deepEqual(rows.map(row => row.track), ['First', 'Second']);
  assert.equal(saved.get(key).next, 3);
});
