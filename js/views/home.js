import { $, esc, icon, num, sleeve, store } from '../ui.js';
import { view, hrefFor, profiles, SOURCES, onLeave } from '../core.js';
import { coverYears, sampleSequences } from '../cover-years.js';
import { homeComparisonHTML, bindHomeComparison } from '../home-compare.js';
import { albumHref } from '../history-links.js';

let selectedYear = coverYears[0].year;
const chartTypes = {albums:'Albums', artists:'Artists', tracks:'Tracks'};
let selectedChart = 'artists';
let selectedMonth = null;
let selectedSequence = 0;
const monthNames = ['January','February','March','April','May','June','July','August','September','October','November','December'];
const monthHref = (year, month) => hrefFor('demo', 'history/' + year + '/' + String(month).padStart(2, '0'));
const songHref = (artist, title) => hrefFor('demo', 'song/' + encodeURIComponent(artist) + '/' + encodeURIComponent(title));
const playCount = count => num(count) + (count === 1 ? ' play' : ' plays');

function focusMonth(record) {
  return record.months.find(item => item.month === selectedMonth) ||
    record.months.reduce((peak, month) => month.plays > peak.plays ? month : peak);
}

function monthDetail(year, month) {
  const label = monthNames[month.month - 1] + ' ' + year;
  const album = month.album;
  return `<div class="front-month__stamp"><b>${label}</b><span>${playCount(month.plays)}</span></div>
    ${album ? `<a class="front-month__album" href="${albumHref('demo', album.artist, album.title, year, month.month)}">
      ${sleeve(album.title, album.artist, {kind:'album',size:140})}
      <span><small>Most-played album</small><strong>${esc(album.title)}</strong><span>${esc(album.artist)} · ${playCount(album.plays)}</span></span></a>
      ${month.tracks.length ? `<ol class="front-month__tracks" aria-label="Top tracks from this album">${month.tracks.slice(0,2).map(track =>
        `<li><a href="${songHref(album.artist,track.title)}">${esc(track.title)}</a><span>${playCount(track.plays)}</span></li>`).join('')}</ol>` : ''}` : '<p>No album titles in this month.</p>'}
    <a class="front-text-link" href="${monthHref(year,month.month)}">Open ${label} ${icon.arrow}</a>`;
}

export function monthChartHTML(record, month = focusMonth(record)) {
  const maximum = Math.max(1, ...record.months.map(item => item.plays));
  const step = maximum > 1000 ? 500 : maximum > 400 ? 200 : maximum > 100 ? 50 : 10;
  const scale = Math.ceil(maximum / step) * step;
  return `<div class="front-chart__plot"><div class="front-chart__count"><strong>${num(record.plays)}</strong><span>plays in <a href="#/demo/history/${record.year}">${record.year}</a></span></div>
    <div class="front-chart__body"><div class="front-chart__axis" aria-hidden="true"><span>${num(scale)}</span><span>${num(scale/2)}</span><span>0</span></div>
      <div class="front-chart__bars" role="group" aria-label="Choose a month in ${record.year}" aria-describedby="front-month-keys">${record.months.map(item => {
        const label = monthNames[item.month-1];
        const current = item.month === month.month;
        return `<button type="button" data-sample-month="${item.month}" aria-pressed="${current}" tabindex="${current ? 0 : -1}" aria-controls="front-month-detail"
          aria-label="${label} ${record.year}, ${playCount(item.plays)}" title="${label} · ${playCount(item.plays)}" style="--bar-height:${item.plays/scale*100}%">
          <span class="front-chart__column" aria-hidden="true"><i></i></span><span aria-hidden="true">${label.slice(0,3)}</span></button>`;
      }).join('')}</div></div></div>
    <div id="front-month-detail" class="front-month">${monthDetail(record.year,month)}</div>`;
}

export function sequenceHTML(pick) {
  const albumURL = albumHref('demo', pick.artist, pick.album, pick.year);
  return `<div class="front-pair__cover"><a href="${albumURL}" aria-label="Open ${esc(pick.album)} in ${pick.year}">${sleeve(pick.album,pick.artist,{kind:'album',size:420})}</a></div>
    <div class="front-pair__detail"><div class="front-pair__artist">${sleeve(pick.source,pick.source,{kind:'artist',round:true,size:46})}<span>After <b>${esc(pick.source)}</b></span></div>
      <h3><a href="${albumURL}">${esc(pick.album)}</a></h3><p class="front-pair__by">${esc(pick.artist)}</p>
      <p class="front-pair__evidence">On <strong>${num(pick.days)} different days</strong> in ${pick.year}, the next recorded play after ${esc(pick.source)} came from this album within ${pick.withinMinutes} minutes.</p>
      <div class="front-pair__track"><span>A track from that sequence</span><a href="${songHref(pick.artist,pick.track)}">${esc(pick.track)} ${icon.arrow}</a></div>
      <a class="front-text-link" href="${albumURL}">See the album in ${pick.year} ${icon.arrow}</a></div>`;
}

export function sampleShelf(record, type = 'albums', eager = true) {
  return record[type].map((item, index) => {
    const artistChart = type === 'artists';
    const title = artistChart ? item.name : item.title;
    const artist = artistChart ? item.name : item.artist;
    const track = type === 'tracks';
    const href = artistChart ? hrefFor('demo','artist/'+encodeURIComponent(artist))
      : track ? songHref(artist,title) : albumHref('demo',artist,title,record.year);
    const image = sleeve(track ? item.album || title : title, artist, {
      kind: artistChart ? 'artist' : track && !item.album ? 'track' : 'album',
      size: 360, eager, priority: eager && index === 0,
    });
    return `<li><a class="shelf-record" href="${href}">
      <span class="shelf-record__image">${image}</span>
      <span class="shelf-record__caption"><span class="shelf-record__name"><strong>${esc(title)}</strong>${artistChart?'':'<span>'+esc(artist)+'</span>'}</span>
        <span class="shelf-record__count">${playCount(item.plays)}</span></span>
    </a></li>`;
  }).join('');
}

export function recordOfTheYear(record) {
  const album = record.albums[0];
  const url = albumHref('demo', album.artist, album.title, record.year);
  return `<a class="edition-art" data-year="${record.year}" href="${url}" aria-label="Explore ${esc(album.title)} by ${esc(album.artist)} in ${record.year}">
      <span class="edition-spine" aria-hidden="true">Sample library <b>${record.year}</b></span>
      ${sleeve(album.title,album.artist,{kind:'album',size:500,priority:true,eager:true})}
    </a>
    <div class="edition-caption"><div><span>Most-played album · ${record.year} sample</span><a href="${url}">${esc(album.title)} <i>by ${esc(album.artist)}</i></a></div>
      <b>${playCount(album.plays)}</b></div>`;
}

function savedRecords(records) {
  const library = store.get('liner.savedLibrary') === '1';
  if (!records.length && !library) return '';
  return `<nav class="saved-history" aria-label="Saved music"><span>On this device</span>${records.map(record =>
    `<a href="${hrefFor(record.pid)}">${esc(record.display || 'My listening history')} ${icon.arrow}</a>`).join('')}${library ? `<a href="#/library">My saved songs ${icon.arrow}</a>` : ''}</nav>`;
}

function showSourceAvailability(description) {
  const check = async () => {
    const state = await SOURCES.lastfm.checkConnection();
    if (!description.isConnected) return;
    if (state === 'pro-required' || state === 'unconfigured') {
      description.textContent = 'Live imports are paused. See connection options.';
    } else if (state === 'ready') {
      description.textContent = 'Look up scrobbles from a public profile.';
    }
  };
  if (!window.IntersectionObserver) {
    void check();
    return;
  }
  const observer = new IntersectionObserver(entries => {
    if (entries.some(entry => entry.isIntersecting)) {
      observer.disconnect();
      void check();
    }
  }, { rootMargin: '160px' });
  observer.observe(description);
  onLeave(() => observer.disconnect());
}

export function renderHome() {
  const root = view();
  const record = coverYears.find(item => item.year === selectedYear) || coverYears[0];
  const saved = profiles.list().filter(item => item.pid !== 'demo');
  root.innerHTML = `<div class="wrap archive-front">
    <header class="archive-front__intro">
      <div class="front-title"><h1>Music stats.<em>Free &amp; <br>open source.</em></h1>
        <p>Open your Spotify history. Find the albums you had on repeat, the month an artist took over, and the song you always played next.</p>
        <div class="front-actions"><a class="btn btn--ink" href="#/start">Get started ${icon.arrow}</a>
          <a class="front-demo-link" href="#/demo">Explore the demo ${icon.arrow}</a></div></div>
      <div class="edition"><div id="edition-record">${recordOfTheYear(record)}</div>
        <div class="edition-years" role="group" aria-label="Browse sample records by year">${coverYears.map(item =>
          `<button type="button" aria-pressed="${item.year === record.year}" data-edition-year="${item.year}">${item.year}</button>`).join('')}</div></div>
    </header>
    ${savedRecords(saved)}
    <section class="front-included" id="included" aria-labelledby="included-title">
      <div><h2 id="included-title">Your full history,<br><em>at no charge.</em></h2>
        <a class="front-text-link" href="https://github.com/owenawsong/liner">Read the source on GitHub ${icon.out}</a></div>
      <div class="included-points"><div><h3>Every year in your file</h3><p>Compare any two years, open a particular month, or follow one artist from your first play to your latest.</p></div>
        <div><h3>Your files stay on your device</h3><p>Open your Spotify listening history or a CSV of your saved songs in this browser. You can come back to either without a Sleeve account.</p></div></div>
    </section>
    <section id="features" class="front-shelf" aria-labelledby="shelf-title">
      <header class="shelf-heading"><h2 id="shelf-title">Inside a listening year</h2><p>Try the charts with a sample history. Choose a year, then open an artist, album, or track.</p></header>
      <div class="front-shelf__head"><div class="front-shelf__choice">
        <div class="shelf-types" role="group" aria-label="Rank by category">${Object.entries(chartTypes).map(([key,label]) =>
          `<button type="button" data-chart-type="${key}" aria-pressed="${key===selectedChart}" aria-controls="year-selection">${label}</button>`).join('')}</div></div>
        <div class="front-shelf__years" role="group" aria-label="Sample listening year">${coverYears.map(item =>
          `<button type="button" aria-pressed="${item.year === record.year}" data-preview-year="${item.year}">${item.year}</button>`).join('')}</div></div>
      <div id="year-selection">
        <ol class="front-shelf__albums" aria-label="Top three ${selectedChart} of ${record.year}">${sampleShelf(record,selectedChart,false)}</ol>
        <div class="front-shelf__foot"><p id="shelf-announcement" role="status">Top three ${selectedChart} from ${playCount(record.plays)} in the ${record.year} sample.</p><a class="shelf-year-link" href="#/demo/top/${selectedChart}/in/y${record.year}">See all ${selectedChart} in ${record.year} ${icon.arrow}</a></div>
      </div>
    </section>
    <nav class="front-contents" aria-label="More from the sample history">
      <a href="#/" data-scroll="front-months">Months</a><a href="#/" data-scroll="front-compare">Compare years</a><a href="#/" data-scroll="front-discover">Discover</a><a href="#/" data-scroll="front-tools">More tools</a>
    </nav>
    <section id="front-months" class="front-chapter" aria-labelledby="front-months-title">
      <header class="front-chapter__head"><div><h2 id="front-months-title">Month by month</h2><p>Pick a month to see the records behind the total.</p></div>
        <label class="front-select">Sample year <select id="front-chart-year">${coverYears.map(y=>`<option value="${y.year}"${y.year===record.year?' selected':''}>${y.year}</option>`).join('')}</select></label></header>
      <p class="sr" id="front-month-keys">Use the left and right arrow keys to move between months.</p>
      <div class="front-chart" id="front-chart">${monthChartHTML(record)}</div>
      <p class="sr" role="status" id="front-month-status"></p>
    </section>
    <div id="front-compare">${homeComparisonHTML(coverYears,globalThis.history?.state?.compareYears)}</div>
    <section id="front-discover" class="front-chapter front-pair" aria-labelledby="front-discover-title">
      <header class="front-chapter__head"><div><h2 id="front-discover-title">What played next?</h2><p>Pick an artist to see an album that often followed them in the sample history.</p></div><a class="front-text-link" href="#/demo/discover">Open Discover ${icon.arrow}</a></header>
      <div class="front-pair__artists" role="group" aria-label="Choose a starting artist">${sampleSequences.map((item,i)=>`<button type="button" data-pair="${i}" aria-pressed="${i===selectedSequence}">${esc(item.source)}</button>`).join('')}</div>
      <div class="front-pair__record" id="front-pair-record">${sequenceHTML(sampleSequences[selectedSequence])}</div>
      <p class="sr" id="pair-announcement" role="status"></p>
    </section>
    <section id="front-tools" class="front-chapter front-tools" aria-labelledby="front-tools-title">
      <header class="front-chapter__head"><div><h2 id="front-tools-title">Dig into the details</h2></div></header>
      <div class="front-tools__body"><div class="front-tools__search"><h3>Find a track</h3>
        <form id="front-library-search" role="search" aria-label="Search the sample track library"><label class="sr" for="front-query">Artist or track</label>
        <input type="search" id="front-query" maxlength="120" placeholder="Artist or track" required><button type="submit">Search ${icon.arrow}</button></form>
        <p>Try <a href="#/demo/top/tracks/search/Billie%20Eilish">Billie Eilish</a> or <a href="#/demo/top/tracks/search/Nights">Nights</a> in the sample library.</p></div>
      <div class="front-tools__links"><a href="#/demo/clock/6/22"><span><small>Listening clock</small><b>What was on at 10 pm on Sundays?</b></span>${icon.arrow}</a>
        <a href="#/demo/timeline"><span><small>Listening eras</small><b>Which artist defined each stretch?</b></span>${icon.arrow}</a>
        <a href="#/demo/patterns/sound"><span><small>Tempo &amp; key</small><b>Which recordings have sound analysis?</b></span>${icon.arrow}</a>
        <a href="#/demo/insights"><span><small>Listening insights</small><b>Which discoveries stuck around?</b></span>${icon.arrow}</a></div></div>
    </section>
    <section id="sources" class="front-sources" aria-labelledby="source-title">
      <div><h2 id="source-title">Open your own music</h2><p class="front-sources__note">Choose what you have on hand. A listening history and a collection of saved songs tell different stories.</p></div>
      <div class="front-sources__choices">
        <a href="#/start/file"><span><strong>Listening history</strong><small>Spotify ZIP or JSON · play counts, eras and comparisons.</small></span>${icon.arrow}</a>
        <a href="#/start/library"><span><strong>Saved songs &amp; playlists</strong><small>Exportify CSV · browse the tracks you kept and when you added them.</small></span>${icon.arrow}</a>
        <a href="#/start/lastfm"><span><strong>Last.fm</strong><small id="front-lastfm-status">Check live import availability.</small></span>${icon.arrow}</a>
      </div>
    </section>
    <section class="front-faq" id="faq" aria-labelledby="faq-title"><h2 id="faq-title">Questions</h2><div>
      <details><summary>What’s included for free?</summary><p>Every chart, your full imported history, and Discover. Sleeve’s code is MIT-licensed, and you can <a href="https://github.com/owenawsong/liner#run-it-yourself">run your own copy</a>. Optional AI liner notes use a shared daily allowance.</p></details>
      <details><summary>Can I start without a history file?</summary><p>Yes. Export a Spotify playlist or Liked Songs with Exportify and <a href="#/start/library">open the CSV</a> to explore what you saved. For play counts and listening dates, <a href="#/start/file">use your Spotify listening history</a>.</p></details>
      <details><summary>Who can see my listening history?</summary><p>Imported plays stay in this browser. Artwork lookups send album or artist names to music services. Optional AI notes send a listening summary. <a href="#/privacy">Privacy details</a></p></details>
      <details><summary>Where does the sample music come from?</summary><p>The albums are real. Their play counts come from a generated listening history. The sample shelf counts plays of 30 seconds or more.</p></details>
    </div></section>
  </div>`;
  bindHomeComparison(root,coverYears);
  showSourceAvailability($('#front-lastfm-status',root));
  const years = $('.front-shelf__years',root);
  const chart = $('#front-chart',root);
  const yearSelect = $('#front-chart-year',root);
  const categories = $('.shelf-types',root);
  function updateShelf(next) {
    const list = $('.front-shelf__albums',root);
    list.innerHTML = sampleShelf(next,selectedChart,false);
    list.setAttribute('aria-label',`Top three ${selectedChart} of ${next.year}`);
    list.scrollLeft = 0;
    $('#shelf-announcement',root).textContent = `Top three ${selectedChart} from ${playCount(next.plays)} in the ${next.year} sample.`;
    const fullChart = $('.shelf-year-link',root);
    fullChart.href = hrefFor('demo',`top/${selectedChart}/in/y${next.year}`);
    fullChart.innerHTML = `See all ${selectedChart} in ${next.year} ${icon.arrow}`;
  }
  categories.addEventListener('click',event => {
    const button = event.target.closest('[data-chart-type]');
    if (!button || selectedChart === button.dataset.chartType) return;
    selectedChart = button.dataset.chartType;
    for (const option of categories.querySelectorAll('button')) option.setAttribute('aria-pressed',String(option===button));
    updateShelf(coverYears.find(item => item.year === selectedYear));
  });
  function chooseYear(year) {
    const next = coverYears.find(item => item.year === year);
    if (!next || next.year === selectedYear) return;
    selectedYear = next.year;
    selectedMonth = null;
    $('#edition-record',root).innerHTML = recordOfTheYear(next);
    for (const option of root.querySelectorAll('[data-edition-year]')) option.setAttribute('aria-pressed',String(Number(option.dataset.editionYear) === year));
    for (const option of years.querySelectorAll('button')) option.setAttribute('aria-pressed', String(Number(option.dataset.previewYear) === year));
    updateShelf(next);
    yearSelect.value = String(year);
    chart.innerHTML = monthChartHTML(next);
  }
  years.addEventListener('click', event => {
    const button = event.target.closest('[data-preview-year]');
    if (button) chooseYear(Number(button.dataset.previewYear));
  });
  $('.edition-years',root).addEventListener('click',event => {
    const button = event.target.closest('[data-edition-year]');
    if (button) chooseYear(Number(button.dataset.editionYear));
  });
  yearSelect.addEventListener('change', () => chooseYear(Number(yearSelect.value)));
  function chooseMonth(button) {
    if (!button) return;
    const year = coverYears.find(item=>item.year===selectedYear);
    const month = year.months.find(item=>item.month===Number(button.dataset.sampleMonth));
    if (!month) return;
    selectedMonth = month.month;
    for (const item of chart.querySelectorAll('[data-sample-month]')) {
      item.setAttribute('aria-pressed',String(item===button));
      item.tabIndex = item===button ? 0 : -1;
    }
    $('#front-month-detail',chart).innerHTML = monthDetail(year.year,month);
    $('#front-month-status',root).textContent = month.album
      ? `Most-played album in ${monthNames[month.month-1]}: ${month.album.title} by ${month.album.artist}, ${playCount(month.album.plays)}.`
      : `No recorded albums in ${monthNames[month.month-1]}.`;
  }
  chart.addEventListener('click',event=>chooseMonth(event.target.closest('[data-sample-month]')));
  chart.addEventListener('keydown',event=>{
    const button = event.target.closest('[data-sample-month]');
    if (!button) return;
    const month = Number(button.dataset.sampleMonth);
    const next = {ArrowLeft:(month+10)%12+1,ArrowRight:month%12+1,Home:1,End:12}[event.key];
    if (!next) return;
    event.preventDefault();
    const target = chart.querySelector(`[data-sample-month="${next}"]`);
    chooseMonth(target);
    target.focus();
  });
  const sequencePicker = $('.front-pair__artists',root);
  sequencePicker.addEventListener('click',event=>{
    const button = event.target.closest('[data-pair]');
    if (!button || button.getAttribute('aria-pressed')==='true') return;
    selectedSequence = Number(button.dataset.pair);
    const pick = sampleSequences[selectedSequence];
    for (const option of sequencePicker.querySelectorAll('button')) option.setAttribute('aria-pressed',String(option===button));
    $('#front-pair-record',root).innerHTML=sequenceHTML(pick);
    $('#pair-announcement',root).textContent=`${pick.album} by ${pick.artist} followed ${pick.source} on ${num(pick.days)} days in ${pick.year}.`;
  });
  $('#front-library-search',root).addEventListener('submit',event=>{
    event.preventDefault();
    const input = $('#front-query',root);
    const query = input.value.trim();
    if (!query) { input.value=''; input.reportValidity(); return; }
    location.hash = hrefFor('demo','top/tracks/search/'+encodeURIComponent(query));
  });
}
