import { hrefFor } from '../core.js';
import { lowerBound, topIn } from '../analysis.js';
import { esc, fullDate, num, plural, sleeve, store } from '../ui.js';
import { write, facts } from '../ai.js';

const months = Array.from({ length: 12 }, (_, i) =>
  new Date(2020, i, 1).toLocaleDateString('en', { month: 'long' }));
const pad = n => String(n).padStart(2, '0');
const enc = encodeURIComponent;

function periodOf(year, month) {
  if (!/^\d{4}$/.test(String(year)) || Number(year) < 1000) return null;
  const y = Number(year);
  const hasMonth = month !== undefined;
  if (hasMonth && (!/^\d{1,2}$/.test(String(month)) || Number(month) < 1 || Number(month) > 12)) return null;
  const m = hasMonth ? Number(month) : null;
  return {
    y, m, label: m ? `${months[m - 1]} ${y}` : String(y),
    path: m ? `${y}/${pad(m)}` : String(y),
    from: new Date(y, m ? m - 1 : 0, 1).getTime(),
    to: new Date(m ? y : y + 1, m || 0, 1).getTime(),
  };
}

export function albumHref(pid, artist, album, year, month) {
  const period = periodOf(year, month ?? undefined);
  return hrefFor(pid, `album/${enc(artist)}/${enc(album)}${period ? '/' + period.path : ''}`);
}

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

function cover(item, size = 140) {
  return sleeve(item.name, item.artist || item.name, { size, kind: item.artist ? 'album' : 'artist' });
}

function empty(ctx, title, copy, period) {
  return `<section class="history-page history-empty"><h2>${esc(title)}</h2><p>${esc(copy)}</p>
    <a href="${period ? historyHref(ctx.pid, period) : hrefFor(ctx.pid, 'data')}">${period ? 'Open ' + esc(period.label) : 'View your listening sources'} →</a></section>`;
}

function yearNav(ctx, current) {
  return `<nav class="history-years" aria-label="Years in your listening history">
    ${ctx.A.years.map(({ y }) => `<a href="${historyHref(ctx.pid, periodOf(y))}"${y === current.y ? ' aria-current="date"' : ''}>${y}</a>`).join('')}
  </nav>`;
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

function periodHero(ctx, period, albums, artists, plays) {
  const picks = albums.length ? albums.slice(0, 3) : artists.slice(0, 3);
  const first = picks[0];
  const label = period.m ? months[period.m - 1] : String(period.y);
  const returnLink = period.m
    ? `<a class="history-back" href="${historyHref(ctx.pid, periodOf(period.y))}">← ${period.y} in music</a>`
    : '<span class="history-kicker">Listening history</span>';
  const href = item => item.artist ? albumHref(ctx.pid, item.artist, item.name, period.y, period.m) : artistHref(ctx.pid, item.name);
  const named = first.artist ? 'album' : 'artist';
  return `<header class="history-lead">
    <div class="history-lead-copy">${returnLink}<h2>${label}<span class="history-mark" aria-hidden="true">.</span></h2>
      <p class="history-totals">${plural(plays, 'recorded play')} · ${plural(artists.length, 'artist')}</p>
      <p class="history-summary"><a href="${href(first)}">${esc(first.name)}</a>${first.artist ? ` by ${esc(first.artist)}` : ''} had ${plural(first.plays, 'play')} in ${period.label}.</p>
      <a class="history-text-link" href="${href(first)}">Open ${named} <span aria-hidden="true">↗</span></a>
    </div>
    <a class="history-stack" href="${href(first)}" aria-label="Open ${esc(first.name)}">
      ${picks.slice().reverse().map((item, i) => `<span class="history-jacket" style="--layer:${picks.length - 1 - i}">${cover(item, 280)}</span>`).join('')}
    </a></header>`;
}

function monthShelf(ctx, period) {
  const { A, pid } = ctx;
  const dataMonths = A.months.filter(m => m.y === period.y);
  return `<section class="history-chapters"><header class="history-section-head"><h3>Month by month</h3><span>${period.y}</span></header>
    <ol class="history-months">${months.map((month, idx) => {
      const m = dataMonths.find(item => item.m === idx);
      const range = periodOf(period.y, idx + 1);
      if (!m?.n) {
        const outside = range.to <= A.from || range.from > A.to;
        return `<li class="history-month history-month-empty"><b>${month.slice(0, 3)}</b><span>${outside ? 'Outside saved dates' : 'No saved plays'}</span></li>`;
      }
      const item = topIn(A, 'albums', range.from, range.to, 1)[0] || { name: m.topArtist };
      return `<li><a class="history-month" href="${historyHref(pid, range)}" aria-label="Open ${range.label}, ${plural(m.n, 'recorded play')}">
        <span class="history-month-date">${month.slice(0, 3)}<span aria-hidden="true">↗</span></span>
        ${cover(item, 130)}<b>${esc(item.name)}</b><small>${plural(m.n, 'play')}</small></a></li>`;
    }).join('')}</ol></section>`;
}

function recordShelf(pid, period, albums) {
  if (!albums.length) return '<p class="history-footnote">These plays have no album titles attached. You can still open the songs below.</p>';
  const item = album => `<li><a href="${albumHref(pid, album.artist, album.name, period.y, period.m)}">
    ${cover(album)}<b>${esc(album.name)}</b><span>${esc(album.artist)}</span><small>${plural(album.plays, 'play')}</small></a></li>`;
  return `<section class="history-records"><header class="history-section-head"><h3>Records in rotation</h3><span>${esc(period.label)}</span></header>
    <ul class="history-shelf">${albums.slice(0, 6).map(item).join('')}</ul></section>`;
}

function songRows(pid, tracks, showArtist = true) {
  const row = (track, i) => `<li><a href="${trackHref(pid, track.name, track.artist)}">
    <small>${pad(i + 1)}</small><span><b>${esc(track.name)}</b>${showArtist ? `<em>${esc(track.artist)}</em>` : ''}</span>
    <span class="history-row-count">${plural(track.plays, 'play')}</span><i aria-hidden="true">↗</i></a></li>`;
  return `<ol class="history-tracks">${tracks.map(row).join('')}</ol>`;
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
    const left = topIn(A, 'artists', selected.from, selected.to, Infinity);
    const right = topIn(A, 'artists', current.from, current.to, Infinity);
    const byName = series => new Map(series.map(item => [item.name, item.plays]));
    const l = byName(left), r = byName(right);
    const names = [...new Set([...l.keys(), ...r.keys()])].sort((a,b) =>
      ((r.get(b)||0) + (l.get(b)||0)) - ((r.get(a)||0) + (l.get(a)||0))).slice(0,6);
    const lt = listeningCount(A, selected), rt = listeningCount(A,current);
    const cell = (n, total) => `<td>${num(n)} <small>(${((n/total)*100).toFixed(1)}%)</small></td>`;
    rows = `<div class="history-comparison"><table><caption>Recorded plays and share of each period</caption><thead><tr><th scope="col">Artist</th><th scope="col">${selected.label}</th><th scope="col">${current.label}</th></tr></thead>
      <tbody>${names.map(name => `<tr><th scope="row"><a href="${artistHref(pid,name)}">${esc(name)}</a></th>${cell(l.get(name)||0,lt)}${cell(r.get(name)||0,rt)}</tr>`).join('')}</tbody>
      <tfoot><tr><th scope="row">All plays</th><td>${num(lt)}</td><td>${num(rt)}</td></tr></tfoot></table></div>`;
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
    link = 'Read the year in detail';
  } else if (firstInPeriod) {
    note = `Your earliest saved play of ${firstInPeriod.name} falls in ${period.label}. You recorded ${plural(firstInPeriod.plays, 'play')} of their music that ${period.m ? 'month' : 'year'}.`;
    href = artistHref(ctx.pid,firstInPeriod.name);
    link = 'Open ' + firstInPeriod.name;
  } else {
    note = `“${top.name}” by ${top.artist} had ${plural(top.plays, 'recorded play')} in ${period.label}.`;
    href = trackHref(ctx.pid, top.name, top.artist);
    link = 'Open ' + top.name;
  }
  return `<aside class="history-liner" data-history-note><span class="history-kicker">Liner note · ${period.label}</span>
    <p>${esc(note)}</p><small>${prepared ? 'AI note from your recorded plays' : 'From your recorded plays'}</small>
    <a href="${href}">${esc(link)} ↗</a></aside>`;
}

export function renderHistory(ctx, args = ctx.args || []) {
  const { A, pid } = ctx;
  if (!A?.rows?.length) return empty(ctx, 'Your listening history', 'Your saved plays will appear here, sorted by month and year.');
  const { period, compare } = selectedRange(args, A);
  if (!period) return empty(ctx, 'Choose a year from your history', 'This date could not be opened.', periodOf(A.years.at(-1).y));
  const count = listeningCount(A, period);
  const nav = yearNav(ctx, period);
  if (!count) return `<div class="history-page">${nav}${empty(ctx, period.label, 'There are no saved plays for this period.', periodOf((A.years.find(y=>y.y===period.y)||A.years.at(-1)).y))}</div>`;
  const albums = topIn(A, 'albums', period.from, period.to, 6);
  const artists = topIn(A, 'artists', period.from, period.to, Infinity);
  const tracks = topIn(A, 'tracks', period.from, period.to, 10);
  const dated = A.rows[lowerBound(A.rows,period.from)].t;
  const last = A.rows[lowerBound(A.rows,period.to)-1].t;
  return `<article class="history-page">${nav}${periodHero(ctx,period,albums,artists,count)}
    ${period.m ? adjacentMonths(ctx,period) : monthShelf(ctx,period)}
    ${recordShelf(pid,period,albums)}
    <div class="history-evidence"><section><header class="history-section-head"><h3>Songs on repeat</h3></header>${songRows(pid,tracks)}</section>
    <div>${periodNote(ctx,period,artists,tracks)}<p class="history-footnote">Saved plays in this period run from ${fullDate(dated)} to ${fullDate(last)}. Gaps in the source can leave plays out.</p></div></div>
    ${comparison(ctx,period,compare)}</article>`;
}

export function bindHistory(ctx) {
  const root = document.querySelector('#tab .history-page');
  if (!root) return;
  const form = root.querySelector('[data-history-compare]');
  if (root.querySelector('.history-comparison')) requestAnimationFrame(() => {
    if (!root.isConnected) return;
    const title = root.querySelector('.history-compare h3');
    title.focus({ preventScroll: true });
    title.scrollIntoView({ block: 'start' });
  });
  form?.addEventListener('submit', event => {
    event.preventDefault();
    location.hash = form.getAttribute('action') + '/vs/' + form.elements.period.value;
  });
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
    box.querySelector('small').textContent = 'AI note from your recorded plays';
    const anchor = box.querySelector('a');
    anchor.href = artistHref(ctx.pid,artists[0].name);
    anchor.textContent = 'Open ' + artists[0].name + ' ↗';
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
  const tracks = [...counts].sort((a,b)=>b[1]-a[1]).map(([name,n])=>({name,artist,plays:n}));
  return `<article class="history-page history-album">
    <a class="history-back" href="${back}">← ${period?.label ?? 'Library'}</a>
    <header class="history-album-hero">${cover({name:album,artist},240)}
    <div><span class="history-kicker">Album · ${period?.label ?? 'All saved listening'}</span>
      <h2>${esc(album)}</h2><a class="history-album-artist" href="${artistHref(pid,artist)}">${esc(artist)}</a>
      <p>${plural(plays.length,'recorded play')} · ${plural(tracks.length,'track')}</p>
      <a class="history-text-link" href="https://open.spotify.com/search/${enc(artist+' '+album)}" target="_blank" rel="noopener">Find on Spotify ↗</a>
    </div></header>
    <div class="history-evidence"><section><header class="history-section-head"><h3>Tracks you played</h3></header>${songRows(pid,tracks,false)}</section>
    <aside class="history-liner"><span class="history-kicker">Recorded listening</span><dl><dt>First play ${period ? 'this period' : 'in your history'}</dt><dd>${fullDate(plays[0].t)}</dd>
      <dt>Latest play ${period ? 'this period' : 'in your history'}</dt><dd>${fullDate(plays.at(-1).t)}</dd></dl>
      ${period ? `<a href="${albumHref(pid,artist,album)}">All plays of this album ↗</a>` : ''}</aside></div></article>`;
}
