import { $, esc, icon, num, sleeve } from '../ui.js';
import { view, hrefFor, profiles } from '../core.js';
import { coverYears } from '../cover-years.js';
import { albumHref } from './history.js';

let selectedYear = coverYears[0].year;

export function sampleShelf(record) {
  return record.albums.map(({ title, artist, plays }, index) => {
    const href = albumHref('demo', artist, title, record.year);
    const image = sleeve(title, artist, { kind: 'album', size: 420, eager: true, priority: index === 0 });
    return `<li><a class="shelf-record" href="${href}">
      <span class="shelf-record__image">${image}</span>
      <span class="shelf-record__caption"><span class="shelf-record__name"><strong>${esc(title)}</strong><span>${esc(artist)}</span></span>
        <span class="shelf-record__count">${num(plays)} plays</span></span>
    </a></li>`;
  }).join('');
}

function savedRecords(records) {
  if (!records.length) return '';
  return `<nav class="saved-history" aria-label="Saved histories"><span>On this device</span>${records.map(record =>
    `<a href="${hrefFor(record.pid)}">${esc(record.display || 'My listening history')} ${icon.arrow}</a>`).join('')}</nav>`;
}

export function renderHome() {
  const root = view();
  const record = coverYears.find(item => item.year === selectedYear) || coverYears[0];
  const saved = profiles.list().filter(item => item.pid !== 'demo');
  root.innerHTML = `<div class="wrap archive-front">
    <header class="archive-front__intro">
      <h1>Your listening history</h1>
      <div class="archive-front__action"><p>Find the albums you had on repeat. Browse your plays by year, month, artist, and track.</p>
        <a class="btn btn--ink" href="#/start">Get started ${icon.arrow}</a></div>
    </header>
    ${savedRecords(saved)}
    <section id="features" class="front-shelf" aria-labelledby="shelf-title">
      <div class="front-shelf__head"><h2 id="shelf-title">Sample library</h2>
        <div class="front-shelf__years" role="group" aria-label="Sample listening year">${coverYears.map(item =>
          `<button type="button" aria-pressed="${item.year === record.year}" data-preview-year="${item.year}">${item.year}</button>`).join('')}</div></div>
      <div id="year-selection">
        <p class="sr" id="shelf-announcement" role="status">Most played albums of ${record.year} in the sample history.</p>
        <ol class="front-shelf__albums" aria-label="Most played sample albums">${sampleShelf(record)}</ol>
        <a class="shelf-year-link" href="#/demo/history/${record.year}">Explore ${record.year} ${icon.arrow}</a>
      </div>
    </section>
    <section id="sources" class="front-sources" aria-labelledby="source-title">
      <h2 id="source-title">Bring your history</h2>
      <div class="front-sources__choices">
        <a href="#/start/file"><span><strong>Spotify</strong><small>Import your listening history ZIP or JSON files.</small></span>${icon.arrow}</a>
        <a href="#/start/lastfm"><span><strong>Last.fm</strong><small>Look up scrobbles from a public profile.</small></span>${icon.arrow}</a>
      </div>
    </section>
    <section class="front-faq" id="faq" aria-labelledby="faq-title"><h2 id="faq-title">Questions</h2><div>
      <details><summary>Can I start without a history file?</summary><p>Explore the sample library, or connect Spotify to Last.fm to start recording future plays. For past Spotify listening, request a copy of your history. <a href="#/start/none">Set up tracking</a></p></details>
      <details><summary>Who can see my listening history?</summary><p>Imported plays stay in this browser. Artwork lookups send album or artist names to music services. Optional AI notes send a listening summary. <a href="#/privacy">Privacy details</a></p></details>
      <details><summary>Where does the sample music come from?</summary><p>The albums are real. Their play counts come from a generated listening history. The sample shelf counts plays of 30 seconds or more.</p></details>
    </div></section>
  </div>`;
  const years = $('.front-shelf__years', root);
  years.addEventListener('click', event => {
    const button = event.target.closest('[data-preview-year]');
    if (!button || button.getAttribute('aria-pressed') === 'true') return;
    const next = coverYears.find(item => item.year === Number(button.dataset.previewYear));
    if (!next) return;
    selectedYear = next.year;
    for (const option of years.querySelectorAll('button')) option.setAttribute('aria-pressed', String(option === button));
    $('.front-shelf__albums', root).innerHTML = sampleShelf(next);
    $('#shelf-announcement', root).textContent = `Most played albums of ${next.year} in the sample history.`;
    const yearLink = $('.shelf-year-link', root);
    yearLink.href = hrefFor('demo', 'history/' + next.year);
    yearLink.innerHTML = `Explore ${next.year} ${icon.arrow}`;
  });
}
