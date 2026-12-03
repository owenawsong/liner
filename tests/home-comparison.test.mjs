import test from 'node:test';
import assert from 'node:assert/strict';
import { analyze } from '../js/analysis.js';
import { artistChanges, bindHomeComparison, homeComparisonHTML } from '../js/home-compare.js';

globalThis.window ??= {};
globalThis.location ??= {protocol: 'http:', hostname: 'localhost'};
const { renderHistory } = await import('../js/views/history.js');

const first = { year: 2021, plays: 10, artistPlays: { 'A/B & Co': 6, Left: 3, Steady: 1 } };
const second = { year: 2024, plays: 40, artistPlays: { 'A/B & Co': 8, New: 24, Steady: 4, Other: 4 } };
const third = { year: 2026, plays: 5, artistPlays: { Steady: 5 } };

test('orders all artists by absolute change in share across unequal periods, including departures and first appearances', () => {
  const changes = artistChanges(first, second);
  assert.deepEqual(changes.map(row => [row.name, row.change]), [
    ['New', 60], ['A/B & Co', -40], ['Left', -30], ['Other', 10], ['Steady', 0],
  ]);
  assert.deepEqual(changes[1], { name: 'A/B & Co', first: 6, last: 8, firstShare: 60, lastShare: 20, change: -40 });
  assert.equal(changes[0].first, 0);
  assert.equal(changes[2].last, 0);
  const reverse = artistChanges(second, first);
  for (const [i, row] of reverse.entries()) {
    assert.equal(row.name, changes[i].name);
    assert.equal(row.change + changes[i].change, 0);
  }
});

test('comparison ranks ties consistently, including artist names matching object properties', () => {
  const a = { plays: 2, artistPlays: { constructor: 1, First: 1 } };
  const b = { plays: 2, artistPlays: { Beta: 1, Alpha: 1 } };
  const changes = artistChanges(a, b);
  assert.deepEqual(changes.slice(0, 2).map(row => row.name), ['Alpha', 'Beta']);
  assert.deepEqual(changes.find(row => row.name === 'constructor'), {
    name: 'constructor', first: 1, last: 0, firstShare: 50, lastShare: 0, change: -50,
  });
  for (const invalid of [null, { plays: 0, artistPlays: {} }, { plays: 1 }]) {
    assert.deepEqual(artistChanges(invalid, a), []);
    assert.deepEqual(artistChanges(a, invalid), []);
  }
});

test('both year selectors expose every available year and start on distinct choices even if 2024 is first', () => {
  for (const [years, end] of [[[first, second, third], second], [[second, third], third], [[first, third], third]]) {
    const html = homeComparisonHTML(years);
    for (const [name, expected] of [['from', years[0]], ['to', end]]) {
      const select = html.match(new RegExp(`<select data-compare-${name}>([\\s\\S]*?)</select>`))[1];
      assert.deepEqual([...select.matchAll(/<option value="(\d+)"/g)].map(match => Number(match[1])), years.map(row => row.year));
      assert.deepEqual([...select.matchAll(/<option value="(\d+)" selected/g)].map(match => Number(match[1])), [expected.year]);
    }
    assert.ok(html.includes(`href="#/demo/history/${end.year}/vs/${years[0].year}"`));
  }
  assert.equal(homeComparisonHTML([]), '');
  assert.equal(homeComparisonHTML([first]), '');
  const empty = homeComparisonHTML([first, { year: 2025, plays: 0, artistPlays: {} }]);
  assert.match(empty, /too few recorded plays/i);
  assert.doesNotMatch(empty, /NaN|<table/);
});

test('returning to a landing entry restores its selected year pair, including reversed chronology', () => {
  const years = [first,second,third];
  assert.match(homeComparisonHTML(years,{fromYear:2026,toYear:2021}), /href="#\/demo\/history\/2021\/vs\/2026"/);
  for (const selection of [{fromYear:2024,toYear:2024},{fromYear:1990,toYear:2026}]) {
    assert.match(homeComparisonHTML(years,selection), /href="#\/demo\/history\/2024\/vs\/2021"/);
  }
});

test('the default comparison route opens the same ordered changes and denominators in the full History table', () => {
  const home = homeComparisonHTML([first, second, third]);
  const homeRows = home.match(/<tbody>([\s\S]*?)<\/tbody>/)[1];
  const homeLinks = [...homeRows.matchAll(/href="(#\/demo\/artist\/[^"]+)"/g)].map(match => match[1]);
  assert.deepEqual(homeLinks, ['#/demo/artist/New', '#/demo/artist/A%2FB%20%26%20Co', '#/demo/artist/Left', '#/demo/artist/Other']);
  assert.match(homeRows, /A\/B &amp; Co/);
  assert.match(homeRows, /−40\.0<span class="sr"> percentage points<\/span>/);
  assert.match(home, /10 plays in 2021 · 40 plays in 2024/);

  const history = [first, second, third].flatMap(({year, artistPlays}) => {
    const date = new Date(year, 5, 1, 12).getTime();
    return Object.entries(artistPlays).flatMap(([artist, count]) =>
      Array.from({length: count}, () => ({t: date, artist, album: 'Record', track: 'Song'})));
  });
  const href = home.match(/href="(#\/demo\/history\/[^"]+)"/)[1];
  const args = href.split('/').slice(3);
  const full = renderHistory({pid: 'demo', A: analyze(history)}, args);
  const fullRows = full.match(/<tbody data-change-rows>([\s\S]*?)<\/tbody>/)[1];
  const fullLinks = [...fullRows.matchAll(/href="(#\/demo\/artist\/[^"]+)"/g)].map(match => match[1]);
  assert.deepEqual(fullLinks, [...homeLinks, '#/demo/artist/Steady']);
  assert.match(fullRows, /A\/B &amp; Co<\/a><\/th><td>6 <small>\(60\.0%\)<\/small><\/td><td>8 <small>\(20\.0%\)<\/small><\/td><td>−40\.0<\/td>/);
  assert.match(full, /All plays<\/th><td>10<\/td><td>40<\/td>/);
});

test('changing either select refreshes the chart, full link and live status; choosing the opposite year swaps the periods', () => {
  const from = {value: '2021'}, to = {value: '2024'}, results = {}, status = {};
  const nodes = new Map([
    ['[data-compare-from]', from], ['[data-compare-to]', to],
    ['[data-compare-results]', results], ['[data-compare-status]', status],
  ]);
  let change;
  const section = {
    querySelector: selector => nodes.get(selector),
    addEventListener(name, handler) { assert.equal(name, 'change'); change = handler; },
  };
  bindHomeComparison({querySelector: selector => selector === '#compare-years' ? section : null}, [first, second, third]);
  function choose(select, value, start, end) {
    select.value = String(value);
    change({target: select});
    assert.deepEqual([Number(from.value), Number(to.value)], [start, end]);
    assert.equal(status.textContent, `Comparing ${start} with ${end}.`);
    assert.ok(results.innerHTML.includes(`href="#/demo/history/${end}/vs/${start}"`));
  }
  choose(to, 2026, 2021, 2026);
  choose(from, 2026, 2026, 2021);
  assert.match(results.innerHTML, /5 plays in 2026 · 10 plays in 2021/);
  choose(to, 2026, 2021, 2026);
  const previous = results.innerHTML;
  change({target: {value: '2024'}});
  assert.equal(results.innerHTML, previous);
  assert.doesNotThrow(() => bindHomeComparison({querySelector: () => null}, []));
});
