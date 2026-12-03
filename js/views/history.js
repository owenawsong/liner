import { hrefFor } from '../core.js';
import { lowerBound, topIn } from '../analysis.js';
import { catalogueSource } from '../release-art.js';
import { esc, fullDate, num, plural, sleeve, store } from '../ui.js';
import { write, facts } from '../ai.js';
import { artistChanges, pointChange } from '../share-changes.js';

import { albumHref, periodOf, months } from '../history-links.js';
export { albumHref };
const pad = n => String(n).padStart(2, '0');
const enc = encodeURIComponent;

function historyHref(pid, period) {
  return hrefFor(pid, period ? `history/${period.path}` : 'history');
}

function trackHref(pid, track, artist) {
  return hrefFor(pid, `song/${enc(artist)}/${enc(track)}`);
}

function artistHref(pid, artist) {
  return hrefFor(pid, `artist/${enc(artist)}`);
}

function listeningCount(A, range) {
  return lowerBound(A.rows, range.to) - lowerBound(A.rows, range.from);
}

function selectedRange(args, A) {
  const split = args.indexOf('vs');
  const parts = split < 0 ? args : args.slice(0, split);
  const other = split < 0 ? [] : args.slice(split + 1);
  return {
    period: parts.length <= 2 ? periodOf(parts[0] ?? A.years.at(-1)?.y, parts[1]) : null,
    compare: other.length > 0 && other.length <= 2 ? periodOf(...other) : null,
  };
}

function cover(item, size = 140, priority = false) {
  return sleeve(item.name, item.artist || item.name, { size, priority, kind: item.artist ? 'album' : 'artist' });
}

function empty(ctx, title, copy, period) {
  return `<section class="history-page history-empty"><h2>${esc(title)}</h2><p>${esc(copy)}</p>
    <a href="${period ? historyHref(ctx.pid, period) : hrefFor(ctx.pid, 'data')}">${period ? 'Open ' + esc(period.label) : 'View your listening sources'} →</a></section>`;
}

function yearNav(ctx, current) {
  return `<label class="history-year-choice"><span>Year</span><select data-history-year aria-label="Choose a year">
    ${ctx.A.years.slice().reverse().map(({y}) => `<option value="${historyHref(ctx.pid,periodOf(y))}"${y === current.y ? ' selected' : ''}>${y}</option>`).join('')}
  </select></label>`;
}

function adjacentMonths(ctx, current) {
  const recorded = ctx.A.months.filter(month => month.n);
  const at = recorded.findIndex(month => month.y === current.y && month.m + 1 === current.m);
  const link = (month, direction) => {
    if (!month) return '';
    const period = periodOf(month.y,month.m + 1);
    return `<a rel="${direction}" href="${historyHref(ctx.pid,period)}">${direction === 'prev' ? '← ' : ''}${period.label}${direction === 'next' ? ' →' : ''}</a>`;
  };
  return `<nav class="history-neighbors" aria-label="Adjacent months with saved plays">${link(recorded[at - 1],'prev')}${link(recorded[at + 1],'next')}</nav>`;
}

function monthNav(ctx, current) {
  const years = new Map();
  for (const month of ctx.A.months) {
    if (!month.n) continue;
    if (!years.has(month.y)) years.set(month.y,[]);
    years.get(month.y).push(periodOf(month.y, month.m + 1));
  }
  return `<label class="history-year-choice"><span>Jump to</span><select data-history-month aria-label="Choose a recorded month">
    ${[...years].reverse().map(([year,periods])=>`<optgroup label="${year}">${periods.map(period=>`<option value="${historyHref(ctx.pid,period)}"${period.path===current.path?' selected':''}>${period.label}</option>`).join('')}</optgroup>`).join('')}
  </select></label>`;
}

function periodHero(ctx, period, artists, plays) {
  const returnLink = period.m
    ? `<a class="history-back" href="${historyHref(ctx.pid, periodOf(period.y))}">← All months</a>` : '';
  return `<header class="history-period"><div class="history-period-tools">${returnLink}${period.m ? monthNav(ctx,period) : yearNav(ctx,period)}</div><div class="history-period-title"><h2>${esc(period.label)}</h2>
    <p>${plural(plays, 'recorded play')} · ${plural(artists.length, 'artist')}</p></div></header>`;
}

function monthShelf(ctx, period) {
  const { A, pid } = ctx;
  const recorded = new Map(A.months.filter(m => m.y === period.y).map(m => [m.m, m.n]));
  const peak = Math.max(1, ...recorded.values());
  const leaders = [...recorded].filter(([,plays])=>plays===peak);
  return `<nav class="history-calendar" aria-label="Months in ${period.y}">
    <header><h3>Plays by month</h3><span>${leaders.length===1 ? `Busiest · ${months[leaders[0][0]]} · ${plural(peak,'play')}` : `Busiest months · ${plural(peak,'play')} each`}</span></header>
    <ol>${months.map((month, idx) => {
      const plays = recorded.get(idx) || 0;
      const range = periodOf(period.y, idx + 1);
      if (!plays) {
        const outside = range.to <= A.from || range.from > A.to;
        const label = outside ? 'Outside saved dates' : 'No saved plays';
        return `<li><span class="history-calendar-empty" aria-label="${month}, ${label}" title="${label}"><b>${month.slice(0,3)}</b><small>—</small></span></li>`;
      }
      return `<li><a href="${historyHref(pid,range)}"${plays===peak?' class="history-calendar-peak"':''} aria-label="Open ${range.label}, ${plural(plays,'recorded play')}">
        <b>${month.slice(0,3)}</b><small>${num(plays)}</small><i aria-hidden="true" style="--fill:${Math.round(plays / peak * 100)}%"></i></a></li>`;
    }).join('')}</ol></nav>`;
}

function recordShelf(pid, period, albums, artists) {
  const hasAlbums = albums.length > 0;
  const entries = hasAlbums ? albums : artists.slice(0,6);
  if (!entries.length) return '';
  const url = entry => hasAlbums ? albumHref(pid,entry.artist,entry.name,period.y,period.m) : artistHref(pid,entry.name);
  const lead = entries[0];
  const periodLabel = period.m ? 'month' : 'year';
  return `<section class="history-records" aria-label="${hasAlbums ? 'Top albums' : 'Top artists'} in ${esc(period.label)}">
    <a class="history-feature" href="${url(lead)}">
      ${cover(lead,400,true)}
      <span class="history-feature-caption"><small>Most-played ${hasAlbums ? 'album' : 'artist'} this ${periodLabel}</small>
        <strong>${esc(lead.name)}</strong><span>${lead.artist ? esc(lead.artist)+' · ' : ''}${plural(lead.plays,'play')}</span></span>
    </a>
    ${entries.length>1 ? `<div class="history-flips"><h3>Also on repeat</h3><ol start="2">${entries.slice(1).map((entry,index) =>
      `<li><a href="${url(entry)}"><small>${index+2}</small>${cover(entry,80)}<span><b>${esc(entry.name)}</b>${entry.artist ? `<em>${esc(entry.artist)}</em>` : ''}</span><span class="history-rank-count">${plural(entry.plays,'play')}</span></a></li>`
    ).join('')}</ol></div>` : ''}
    ${hasAlbums ? '' : '<p class="history-footnote">These plays have no album titles attached.</p>'}</section>`;
}

function songRows(pid, tracks, showArtist = true) {
  const row = (track, i) => `<li><a href="${trackHref(pid, track.name, track.artist)}">
    <small>${pad(i + 1)}</small><span><b>${esc(track.name)}</b>${showArtist ? `<em>${esc(track.artist)}</em>` : ''}</span>
    <span class="history-row-count">${plural(track.plays, 'play')}</span></a></li>`;
  return `<ol class="history-tracks">${tracks.map(row).join('')}</ol>`;
}

function periodArtists(A, period) {
  return {
    plays: listeningCount(A, period),
    artistPlays: Object.fromEntries(topIn(A,'artists',period.from,period.to,Infinity).map(artist => [artist.name,artist.plays])),
  };
}

function changeRows(pid, artists) {
  const cell = (count, share) => `<td>${num(count)} <small>(${share.toFixed(1)}%)</small></td>`;
  return artists.map(row => `<tr><th scope="row"><a href="${artistHref(pid,row.name)}">${esc(row.name)}</a></th>${cell(row.first,row.firstShare)}${cell(row.last,row.lastShare)}<td>${pointChange(row.change)}</td></tr>`).join('');
}

function comparison(ctx, current, other) {
  const { A, pid } = ctx;
  const choices = (current.m ? A.months.filter(m => m.n).map(m => periodOf(m.y, m.m + 1)) : A.years.map(y => periodOf(y.y)))
    .filter(p => p.path !== current.path);
  if (!choices.length) return '';
  const earlier = choices.filter(p => p.from < current.from).at(-1);
  const selected = choices.find(p => p.path === other?.path);
  const suggested = selected || earlier || choices[0];
  let rows = '';
  if (selected) {
    const left = periodArtists(A,selected), right = periodArtists(A,current);
    const changes = artistChanges(left,right);
    rows = `<div class="history-comparison"><table><caption>Artists by change in share of listening. Each percentage is relative to all plays in its period.</caption><thead><tr><th scope="col">Artist</th><th scope="col">${selected.label}</th><th scope="col">${current.label}</th><th scope="col">Change <abbr title="percentage points">pp</abbr></th></tr></thead>
      <tbody data-change-rows>${changeRows(pid,changes.slice(0,10))}</tbody>
      <tfoot><tr><th scope="row">All plays</th><td>${num(left.plays)}</td><td>${num(right.plays)}</td><td>—</td></tr></tfoot></table>
      ${changes.length > 10 ? '<button type="button" class="btn btn--line btn--sm" data-more-changes>Show more artists</button><span class="sr" role="status" data-changes-status></span>' : ''}</div>`;
  }
  return `<section class="history-compare">
    <header class="history-section-head"><h3 tabindex="-1">Compare ${current.m ? 'months' : 'years'}</h3></header>
    <form data-history-compare action="${historyHref(pid,current)}"><label><span>Compare ${current.label} with</span><select name="period">${choices.slice().reverse().map(p => `<option value="${p.path}"${p.path === suggested.path ? ' selected' : ''}>${p.label}</option>`).join('')}</select></label>
    <button class="btn btn--line btn--sm" type="submit">Compare</button></form>${rows}</section>`;
}

function periodNote(ctx, period, artists, tracks) {
  if (!artists.length || !tracks.length) return '';
  const top = tracks[0];
  const prepared = !period.m && store.get('liner.ai') !== 'off' && ctx.prepared?.dossier?.years?.[period.y];
  const firstHeard = new Set(ctx.A.artists.filter(artist =>
    artist.first >= period.from && artist.first < period.to).map(artist => artist.name));
  const firstInPeriod = artists.find(item => firstHeard.has(item.name));
  let note, href, link;
  if (prepared) {
    note = prepared;
    href = hrefFor(ctx.pid, 'year/' + period.y);
    link = 'Year in review';
  } else if (firstInPeriod) {
    note = `You first played ${firstInPeriod.name} in ${period.label}. By the end of the ${period.m ? 'month' : 'year'}, they had ${plural(firstInPeriod.plays, 'play')} in your history.`;
    href = artistHref(ctx.pid,firstInPeriod.name);
    link = firstInPeriod.name;
  } else {
    note = `“${top.name}” by ${top.artist} had ${plural(top.plays, 'recorded play')} in ${period.label}.`;
    href = trackHref(ctx.pid, top.name, top.artist);
    link = top.name;
  }
  return `<aside class="history-liner" data-history-note><span class="history-kicker">Liner note</span>
    <p>${esc(note)}</p><small>${prepared ? 'AI interpretation' : ''}</small>
    <a href="${href}">${esc(link)} ↗</a></aside>`;
}

export function renderHistory(ctx, args = ctx.args || []) {
  const { A, pid } = ctx;
  if (!A?.rows?.length) return empty(ctx, 'Your listening history', 'Your saved plays will appear here, sorted by month and year.');
  const { period, compare } = selectedRange(args, A);
  if (!period) return empty(ctx, 'Choose a year from your history', 'This date could not be opened.', periodOf(A.years.at(-1).y));
  const count = listeningCount(A, period);
  if (!count) return `<div class="history-page">${yearNav(ctx,period)}${empty(ctx, period.label, 'There are no saved plays for this period.', periodOf((A.years.find(y=>y.y===period.y)||A.years.at(-1)).y))}</div>`;
  const albums = topIn(A, 'albums', period.from, period.to, 6);
  const artists = topIn(A, 'artists', period.from, period.to, Infinity);
  const tracks = topIn(A, 'tracks', period.from, period.to, 10);
  const dated = A.rows[lowerBound(A.rows,period.from)].t;
  const last = A.rows[lowerBound(A.rows,period.to)-1].t;
  return `<article class="history-page">${periodHero(ctx,period,artists,count)}
    ${compare ? comparison(ctx,period,compare) : ''}
    ${period.m ? adjacentMonths(ctx,period) : monthShelf(ctx,period)}
    ${recordShelf(pid,period,albums,artists)}
    <div class="history-evidence"><section><header class="history-section-head"><h3>Top tracks</h3></header>${songRows(pid,tracks)}</section>
    <div>${periodNote(ctx,period,artists,tracks)}<p class="history-footnote">First play on file · ${fullDate(dated)}<br>Last play on file · ${fullDate(last)}</p></div></div>
    ${compare ? '' : comparison(ctx,period,compare)}</article>`;
}

export function bindHistory(ctx) {
  const root = document.querySelector('#tab .history-page');
  if (!root) return;
  const picker = root.querySelector('[data-history-year], [data-history-month]');
  picker?.addEventListener('change', () => { location.hash = picker.value; });
  const form = root.querySelector('[data-history-compare]');
  if (root.querySelector('.history-comparison') && history.state?.recordRoute !== location.hash) requestAnimationFrame(() => {
    if (!root.isConnected) return;
    const title = root.querySelector('.history-compare h3');
    title.focus({ preventScroll: true });
    title.scrollIntoView({ block: 'start' });
  });
  form?.addEventListener('submit', event => {
    event.preventDefault();
    location.hash = form.getAttribute('action') + '/vs/' + form.elements.period.value;
  });
  const more = root.querySelector('[data-more-changes]');
  if (more) {
    const body = root.querySelector('[data-change-rows]');
    let changes;
    more.addEventListener('click', () => {
      if (!changes) {
        const { period, compare } = selectedRange(ctx.args || [],ctx.A);
        changes = artistChanges(periodArtists(ctx.A,compare),periodArtists(ctx.A,period));
      }
      const shown = body.rows.length;
      body.insertAdjacentHTML('beforeend',changeRows(ctx.pid,changes.slice(shown,shown+20)));
      body.rows[shown]?.querySelector('a')?.focus({preventScroll:true});
      more.hidden = body.rows.length >= changes.length;
      root.querySelector('[data-changes-status]').textContent = `${body.rows.length} of ${changes.length} artists shown.`;
    });
  }
  const box = root.querySelector('[data-history-note]');
  if (!box || ctx.source === 'demo' || store.get('liner.ai') === 'off') return;
  const { period } = selectedRange(ctx.args || [],ctx.A);
  if (!period || (!period.m && ctx.prepared?.dossier?.years?.[period.y])) return;
  // Retain the measured note until the optional writer has returned usable copy.
  const artists = topIn(ctx.A, 'artists', period.from, period.to, 2);
  if (artists.length < 2) return;
  const sourceFacts = period.m
    ? `Selected calendar month: ${period.label}. Counted plays in ${period.label}: ${artists.map(a=>a.name + ' ('+a.plays+')').join(', ')}. Counts reflect saved listening only.`
    : facts(ctx.A, ctx.p, { year: period.y });
  write(period.m ? 'ask' : 'year', sourceFacts, {
    question: period.m ? 'How do the recorded counts compare for these two artists this month?' : '',
    signal: ctx.signal,
  }).then(note => {
    if (!box.isConnected || ctx.signal?.aborted || !note.trim()) return;
    box.querySelector('p').textContent = note;
    box.querySelector('small').textContent = 'AI interpretation';
    const anchor = box.querySelector('a');
    anchor.href = artistHref(ctx.pid,artists[0].name);
    anchor.textContent = artists[0].name + ' →';
  }).catch(() => {});
}

export function renderAlbum(ctx, args = ctx.args || []) {
  const { A, pid } = ctx;
  const [artist, album, year, month] = args;
  const period = periodOf(year,month);
  if (args.length < 2 || args.length > 4 || (year && !period)) return empty(ctx,'Album unavailable','This album link is incomplete.',A?.years?.length ? periodOf(A.years.at(-1).y) : null);
  const from = period?.from ?? -Infinity, to = period?.to ?? Infinity;
  const rows = A?.rows || [];
  const end = lowerBound(rows,to);
  const plays = [];
  const counts = new Map();
  for (let i = lowerBound(rows,from); i < end; i++) {
    const row = rows[i];
    if (row.artist !== artist || row.album !== album) continue;
    plays.push(row);
    counts.set(row.track, (counts.get(row.track) || 0) + 1);
  }
  const back = period ? historyHref(pid,period) : hrefFor(pid,'top');
  if (!plays.length) return `<section class="history-page history-empty"><h2>${esc(album)}</h2><p>No counted plays of this album by ${esc(artist)}${period ? ' in ' + period.label : ''}.</p><a href="${back}">← ${period?.label ?? 'Library'}</a></section>`;
  const releaseURL = catalogueSource('album',album,artist);
  const tracks = [...counts].sort((a,b)=>b[1]-a[1]).map(([name,n])=>({name,artist,plays:n}));
  return `<article class="history-page history-album">
    <a class="history-back" href="${back}">← ${period?.label ?? 'Library'}</a>
    <header class="history-album-hero">${cover({name:album,artist},480,true)}
    <div>${period ? '' : '<span class="history-kicker">All time</span>'}
      <h2>${esc(album)}</h2><a class="history-album-artist" href="${artistHref(pid,artist)}">${esc(artist)}</a>
      <p>${plural(plays.length,'recorded play')} · ${plural(tracks.length,'track')}</p>
      <div class="history-album-links">${releaseURL ? `<a class="history-text-link" href="${releaseURL}" target="_blank" rel="noopener">Listen on Deezer ↗</a>` : ''}<a class="history-text-link" href="https://open.spotify.com/search/${enc(artist+' '+album)}" target="_blank" rel="noopener">Find on Spotify ↗</a></div>
    </div></header>
    <div class="history-evidence"><section><header class="history-section-head"><h3>Track list</h3></header>${songRows(pid,tracks,false)}</section>
    <aside class="history-liner"><h3>Listening dates</h3><dl><dt>First play</dt><dd>${fullDate(plays[0].t)}</dd>
      <dt>Last play</dt><dd>${fullDate(plays.at(-1).t)}</dd></dl>
      ${period ? `<a href="${albumHref(pid,artist,album)}">See all-time plays →</a>` : ''}</aside></div></article>`;
}
