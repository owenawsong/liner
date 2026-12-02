import test from 'node:test';
import assert from 'node:assert/strict';
import { analyze } from '../js/analysis.js';
import { bindClock, clockPage, clockSelection, slotListening } from '../js/listening-clock.js';

// January 1 and 8, 2024 were Mondays. Construct local times to exercise the
// same weekday/hour convention as the clock on a listener's own device.
function listen(day, hour, minute, artist, track, album, ms = 180_000) {
  return { t: new Date(2024, 0, day, hour, minute).getTime(), artist, track, album, ms };
}

const plays = [
  listen(1, 9, 0, 'A/B', 'Same?', 'I & II'),
  listen(1, 9, 3, 'A/B', 'Same?', 'I & II'),
  listen(1, 9, 6, 'Beta', 'Same?', 'I & II'),
  listen(1, 9, 9, 'Beta', 'Skipped', 'I & II', 1_000),
  listen(1, 10, 0, 'Beta', 'Next hour', 'Another album'),
  listen(7, 23, 59, 'Gamma', 'Sunday', ''),
  listen(8, 9, 5, 'A/B', 'Same?', 'I & II'),
  listen(8, 9, 10, 'Gamma', 'Latest', ''),
];
const ctx = { A: analyze(plays), pid: 'lastfm:my name', args: ['0', '9'] };

test('clock accepts intentional deep links, including empty hours, and sends malformed links to the earliest peak', () => {
  const heat = Array.from({ length: 7 }, () => Array(24).fill(0));
  heat[2][6] = heat[5][11] = 4;
  assert.deepEqual(clockSelection(heat, ['6', '23']), { day: 6, hour: 23 });
  assert.deepEqual(clockSelection(heat, ['0', '00']), { day: 0, hour: 0 });
  for (const args of [[], ['3'], ['0', '24'], ['7', '0'], ['3', '1.5'], ['1', '-1'], ['0', '3', 'other']]) {
    assert.deepEqual(clockSelection(heat, args), { day: 2, hour: 6 });
  }
});

test('each counted play belongs to exactly one slot and rankings keep same-named records separate by artist', () => {
  const { A } = ctx;
  let total = 0;
  for (const [day, hours] of A.heat.entries()) {
    for (const [hour, expected] of hours.entries()) {
      const slot = slotListening(A, day, hour);
      assert.equal(slot.plays, expected);
      total += slot.plays;
    }
  }
  assert.equal(total, 7);
  const monday = slotListening(A, 0, 9);
  assert.equal(monday.dates, 2);
  assert.equal(monday.latest, plays.at(-1));
  assert.deepEqual(monday.album, { title: 'I & II', artist: 'A/B', plays: 3 });
  assert.deepEqual(monday.tracks, [
    { track: 'Same?', artist: 'A/B', plays: 3 },
    { track: 'Same?', artist: 'Beta', plays: 1 },
    { track: 'Latest', artist: 'Gamma', plays: 1 },
  ]);
  assert.equal(slotListening(A, 6, 23).album, undefined);
  assert.equal(slotListening(analyze([]), 0, 9).plays, 0);
});

test('clock page renders the selected hour, a single tab stop, and encoded links into the same profile', () => {
  const html = clockPage(ctx);
  assert.equal((html.match(/data-clock-cell="/g) || []).length, 168);
  assert.equal((html.match(/aria-pressed="true"/g) || []).length, 1);
  assert.equal((html.match(/tabindex="0"/g) || []).length, 1);
  assert.match(html, /data-clock-cell="9"[^>]+aria-pressed="true" tabindex="0"/);
  assert.match(html, /data-clock-day>[\s\S]*?<option value="0" selected>Monday</);
  assert.match(html, /data-clock-hour>[\s\S]*?<option value="9" selected>9 am</);
  assert.match(html, /5 plays across 2 Mondays/);
  assert.ok(html.includes('href="#/u/lastfm/my%20name/album/A%2FB/I%20%26%20II"'));
  assert.ok(html.includes('href="#/u/lastfm/my%20name/song/A%2FB/Same%3F"'));

  for (const A of [ctx.A, analyze([])]) {
    const empty = clockPage({ A, pid: 'demo', args: ['6', '0'] });
    assert.match(empty, /Sundays at 12 am/);
    assert.match(empty, /No plays recorded during this hour/);
    assert.doesNotMatch(empty, /Most-played tracks|Latest play in this hour|NaN/);
  }
});

test('arrows, Home/End, clicks and both selects share one selection and preserve a reloadable hash', (t) => {
  const events = new Map(), daySelect = { value: '0' }, hourSelect = { value: '9' };
  const detail = {}, status = {};
  let focused, url;
  const cells = Array.from({ length: 168 }, (_, id) => ({
    dataset: { clockCell: String(id) }, pressed: id === 9, selectedDay: id < 24, tabIndex: id === 9 ? 0 : -1,
    closest(selector) { return selector === '[data-clock-cell]' ? this : null; },
    setAttribute(name, value) { assert.equal(name, 'aria-pressed'); this.pressed = value === 'true'; },
    toggleAttribute(name, value) { assert.equal(name, 'data-selected-day'); this.selectedDay = value; },
    focus() { focused = this; },
  }));
  const nodes = new Map([
    ['[data-clock-day]', daySelect], ['[data-clock-hour]', hourSelect],
    ['#clock-detail', detail], ['[data-clock-status]', status],
  ]);
  const root = {
    querySelector(selector) {
      return selector === '[data-clock-cell][aria-pressed="true"]' ? cells.find(cell => cell.pressed) : nodes.get(selector);
    },
    querySelectorAll(selector) { assert.equal(selector, '[data-clock-cell]'); return cells; },
    addEventListener(name, callback) { events.set(name, callback); },
  };
  const oldHistory = Object.getOwnPropertyDescriptor(globalThis, 'history');
  const state = { existing: true };
  Object.defineProperty(globalThis, 'history', { configurable: true, value: {
    state, replaceState(preserved, _title, hash) { assert.equal(preserved, state); url = hash; },
  } });
  t.after(() => oldHistory ? Object.defineProperty(globalThis, 'history', oldHistory) : delete globalThis.history);
  bindClock(root, ctx);

  function expectSelection(day, hour) {
    const selected = cells[day * 24 + hour];
    assert.deepEqual(cells.filter(cell => cell.pressed), [selected]);
    assert.deepEqual(cells.filter(cell => cell.tabIndex === 0), [selected]);
    assert.deepEqual(cells.filter(cell => cell.selectedDay), cells.slice(day * 24, (day + 1) * 24));
    assert.deepEqual([Number(daySelect.value), Number(hourSelect.value)], [day, hour]);
    assert.equal(url, `#/u/lastfm/my%20name/clock/${day}/${hour}`);
    assert.deepEqual(clockSelection(ctx.A.heat, url.split('/').slice(-2)), { day, hour });
  }
  function press(key) {
    let prevented = false;
    events.get('keydown')({ target: cells.find(cell => cell.pressed), key, preventDefault() { prevented = true; } });
    assert.equal(prevented, true);
    assert.equal(focused, cells.find(cell => cell.pressed));
  }
  press('ArrowDown'); expectSelection(1, 9);
  assert.match(status.textContent, /Tuesday at 9 am, 0 plays/);
  press('End'); expectSelection(1, 23);
  press('ArrowRight'); expectSelection(1, 23);
  press('Home'); expectSelection(1, 0);
  press('ArrowUp'); expectSelection(0, 0);
  press('ArrowLeft'); expectSelection(0, 0);
  events.get('click')({ target: cells[167] });
  expectSelection(6, 23);
  assert.match(detail.innerHTML, /1 play across 1 Sunday/);
  assert.doesNotMatch(detail.innerHTML, /Most-played album/);
  daySelect.value = '0'; events.get('change')({ target: daySelect });
  expectSelection(0, 23);
  hourSelect.value = '9'; events.get('change')({ target: hourSelect });
  expectSelection(0, 9);
  assert.match(detail.innerHTML, /5 plays across 2 Mondays/);
});
