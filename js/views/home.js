import { $, esc, icon } from '../ui.js';
import { view, hrefFor, profiles } from '../core.js';
import { coverYears } from '../cover-years.js';

const coverColors = {
  2018: ['#E4DE9A', '#243A30'],
  2020: ['#F26642', '#23231F'],
  2022: ['#B1BCF0', '#292B48'],
  2024: ['#D7DF82', '#26361D'],
  2025: ['#DFABBE', '#3C2933'],
};
const initialYear = 2020;
let lastYear = initialYear;

function printForYear(days) {
  const peak = Math.max(...days);
  const segment = Math.PI * 2 / days.length;
  const point = (radius, angle) =>
    [140 + radius * Math.cos(angle), 140 + radius * Math.sin(angle)].map(n => n.toFixed(1)).join(' ');
  // A ring begins at midnight on January 1. Every stroke is a calendar day.
  const strokes = days.map((plays, day) => {
    if (!plays) return '';
    const angle = day * segment - Math.PI / 2;
    return 'M' + point(33, angle) + 'L' + point(33 + 100 * plays / peak, angle);
  }).join('');
  return `<svg class="sleeve-year__print" viewBox="0 0 280 280" aria-hidden="true" focusable="false">
    <path d="${strokes}" fill="none" stroke="currentColor" stroke-width="1.35"/>
    <circle cx="140" cy="140" r="29" fill="currentColor"/>
    <circle cx="140" cy="140" r="4" fill="var(--print-paper)"/>
  </svg>`;
}

function featuredYear(record) {
  const { year, days, artists } = record;
  const [paper, ink] = coverColors[year];
  const route = '#/demo/history/' + year;
  const plays = days.reduce((sum, n) => sum + n, 0).toLocaleString('en');
  return `<div class="sleeve-year" style="--print-paper:${paper};--print-ink:${ink}">
    <div class="sleeve-year__artwork">
      <div class="sleeve-disc" aria-hidden="true"></div>
      <a class="sleeve-year__jacket" href="${route}" aria-label="Explore the ${year} sample history">
        <span class="sleeve-year__imprint">Sleeve <i>Open year ↗</i></span>
        <strong class="sleeve-year__number">${year}</strong>
        ${printForYear(days)}
        <span class="sleeve-year__credit">January — December <i>${days.length} days</i></span>
      </a>
    </div>
    <div class="sleeve-year__caption"><div><span class="sleeve-type">Highest rotation</span>
      <p>${artists.map(esc).join(' · ')}</p></div><a class="sleeve-year__open" href="${route}">Explore ${year} ${icon.arrow}</a></div>
    <p class="sr">${plays} plays in this sample year. Each stroke on the cover represents one day. Longer strokes indicate more plays.</p>
  </div>`;
}

function yearPicker() {
  const selected = coverYears.find(record => record.year === lastYear) ?? coverYears[0];
  return `<section class="sleeve-sampler" aria-labelledby="sleeve-sample-heading">
    <div class="sleeve-sampler__top"><h2 id="sleeve-sample-heading">Try a sample year</h2></div>
    <div class="sleeve-sampler__years" role="group" aria-label="Choose a sample year">${coverYears.map(({year}) =>
      `<button type="button" aria-pressed="${year === selected.year}" data-preview-year="${year}">${year}</button>`).join('')}</div>
    <div class="sleeve-sampler__selection" id="year-selection" aria-live="polite" aria-atomic="true">${featuredYear(selected)}</div>
    <p class="sleeve-sampler__legend"><span aria-hidden="true">↻</span> One stroke per day. Longer strokes mean more plays.</p>
  </section>`;
}

function savedRecords(records) {
  if (!records.length) return '';
  return `<nav class="sleeve-saved" aria-label="Saved listening records"><span class="sleeve-type">Continue on this device</span>
    ${records.map(record => `<a href="${hrefFor(record.pid)}">${esc(record.display || 'My listening record')} ${icon.arrow}</a>`).join('')}</nav>`;
}

export function renderHome() {
  const returning = profiles.list().filter(record => record.pid !== 'demo');
  view().innerHTML = `<div class="sleeve-home wrap">
    <div class="sleeve-front">
      <header class="sleeve-intro">
        ${savedRecords(returning)}
        <h1>Your years<br><em>in music.</em></h1>
        <p>Find the album that carried a summer, the artist you played for years, and the songs you haven’t heard since.</p>
        <div class="sleeve-intro__actions"><a class="btn btn--ink" href="#/start">Get started ${icon.arrow}</a><a class="sleeve-textlink" href="#/" data-scroll="sources">How it works</a></div>
        <p class="sleeve-intro__format">Bring your Last.fm username or Spotify history file.<br>No Sleeve account required.</p>
      </header>
      ${yearPicker()}
    </div>
    <section class="sleeve-index" id="features" aria-labelledby="sleeve-index-heading">
      <h2 id="sleeve-index-heading">Inside your record</h2>
      <div class="sleeve-index__pages">
        <a href="#/demo/history/${initialYear}"><h3>History</h3><p>Open a month and trace its albums back to the tracks you played.</p>${icon.arrow}</a>
        <a href="#/demo/top"><h3>Library</h3><p>Find when an artist first showed up, peaked, and came back around.</p>${icon.arrow}</a>
        <a href="#/demo/discover"><h3>Discover</h3><p>Revisit something you wore out or find a record connected to a favorite.</p>${icon.arrow}</a>
      </div>
    </section>
    <section class="sleeve-inputs" id="sources" aria-labelledby="sleeve-inputs-heading">
      <header><h2 id="sleeve-inputs-heading">Bring your listening history.</h2><p>Sleeve builds your record from plays you’ve already saved.</p></header>
      <div class="sleeve-inputs__choices"><div><h3>Last.fm</h3><p>Enter your username to import the songs your account has scrobbled.</p><a class="sleeve-textlink" href="#/start/lastfm">Use my username ${icon.arrow}</a></div>
      <div><h3>Spotify history</h3><p>Open the original history ZIP from Spotify. Sleeve reads it in your browser.</p><a class="sleeve-textlink" href="#/start/file">Choose a file ${icon.arrow}</a></div></div>
    </section>
    <section class="sleeve-questions" id="faq"><h2>Before you start</h2><div>
      <details><summary>What if I’ve never used Last.fm?</summary><p>You can request a listening history export from Spotify, or start scrobbling future plays with Last.fm. A new Last.fm account starts with the songs you play after connecting. <a href="#/start/none">Start tracking</a></p></details>
      <details><summary>Where does my history go?</summary><p>Your imported plays stay in this browser. Artwork and catalogue lookups contact music services. Optional AI liner notes send a compact summary to a writing provider. <a href="#/privacy">Read the privacy details</a></p></details>
      <details><summary>Can I try Sleeve before importing?</summary><p>The sample years above use real music and generated listening histories. Select a year and explore its months, artists, albums, and songs. <a href="#/demo/history/${initialYear}">Explore the sample history</a></p></details>
    </div></section>
  </div>`;
  const group = $('.sleeve-sampler__years', view());
  group.addEventListener('click', event => {
    const button = event.target.closest('button[data-preview-year]');
    if (!button || button.getAttribute('aria-pressed') === 'true') return;
    const record = coverYears.find(item => item.year === Number(button.dataset.previewYear));
    if (!record) return;
    lastYear = record.year;
    for (const option of group.querySelectorAll('button')) option.setAttribute('aria-pressed', String(option === button));
    $('#year-selection', view()).innerHTML = featuredYear(record);
  });
}
