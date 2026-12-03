import { $, $$, esc, avatar, sleeve, trackSleeve, num, monthYear, longMonth, fullDate, ago, icon, eq, toast, store, idb } from '../ui.js';
import { SOURCES, state, view, onLeave, go, rerender, hrefFor, profiles, getArchive, updateArchive, hasArchive, clearArchive, prepareAnalysis, setMinMs } from '../core.js';
import { topIn, monthDetail, monthStory, lowerBound } from '../analysis.js';
import { health, healthLine, trackRows, rankList, statStrip, timeline, bindTimeline, insightCard, dropzone, bindDrops, sourceBadge } from '../components.js';
import { clockPage, bindClock } from '../listening-clock.js';
import { handleFiles, keepSpotifyPlays } from '../actions.js';
import { autoSync, startSync, cancelSync, cancelAllSync, watchSync } from '../sync.js';
import { linker, artistPage, songPage, yearPage, bindYear, onThisDay, mountSearch, genres, genresHTML } from './detail.js';
import { hydrate, art, cachedArtist, artistInfo, clearMetadata } from '../meta.js';
import { palette, paint } from '../color.js';
import { mainstreamPanel, bindMainstream, milestonesPanel } from './mainstream.js';
import { notesPanel, bindNotes, askPanel, bindAsk, nameEras, yearNotes, bindYearNotes, listeningRead, findingHTML } from './aiviews.js';
import { evolutionView } from './evolution.js';
import { patternsView } from './patterns.js';
import { discoverView } from './discover.js';
import { evolution } from '../evolution.js';
import { pairedRecord, underplayedAlbum } from '../underplayed.js';
import { revisitRecord } from '../discovery.js';
import * as lastfm from '../sources/lastfm.js';
import * as spotify from '../sources/spotify.js';
import { preparedProfile, startPreparation, watchPreparation, preparationStatus } from '../preparation.js';
import { recordEvidence, selectFindings } from '../dossier.js';
import { getTaste } from '../taste.js';
import { artIdentity } from '../release-art.js';
import { savedStartingRecords } from '../recommendations.js';
import { exclusionPanelHTML, bindExclusions, bindDetailExclusions } from './filters.js';
import { audioPanelHTML, bindAudioPanel, cancelAllAudioAudits } from './audio.js';
import { profileNavHTML } from '../profile-nav.js';
import { renderHistory, renderAlbum, bindHistory, albumHref } from './history.js';
import { preparationSetupState } from '../setup-presentation.js';

const TABS = [['overview', 'Overview'], ['discover', 'Discover'], ['top', 'Top'], ['timeline', 'Timeline'], ['evolution', 'Evolution'], ['patterns', 'Deep dive'], ['insights', 'Insights'], ['clock', 'Clock'], ['data', 'Data']];
const LABEL = { lastfm: 'Last.fm', listenbrainz: 'ListenBrainz', spotify: 'Spotify', file: 'Spotify export', demo: 'Demo' };
const DAY = 864e5;
let overviewPick = -1;

// Cache the live profile between tab switches so switching tabs is instant.
let live = { pid: null, p: null, at: 0 };

const DETAIL = { artist: 'top', song: 'top', year: 'year', history: 'history', album: 'top' };

export async function renderProfile({ pid, source, name, tab = 'overview', args = [] }) {
  if (!TABS.some(([t]) => t === tab) && !Object.hasOwn(DETAIL, tab)) tab = 'overview';
  state.pid = pid;
  onLeave(() => { state.pid = null; });
  const ctrl = new AbortController();
  onLeave(() => ctrl.abort());
  const fresh = live.pid === pid && Date.now() - live.at < 60000;
  if (!fresh) view().innerHTML = skeleton();

  let p, archive, A;
  try {
    archive = await getArchive(pid);
    if (source === 'file' && !archive.export) return go('#/connect/file');
    if (!fresh && (archive.export?.rows?.length || archive.live?.rows?.length)) await new Promise((resolve) => setTimeout(resolve, 0));
    if (ctrl.signal.aborted) return;
    A = await prepareAnalysis(pid, archive, ctrl.signal);
    if (ctrl.signal.aborted) return;
    if (source === 'spotify' && !hasArchive(archive) && !spotify.isConnected()) return go('#/connect/spotify');
    p = fresh ? live.p : await initialProfile({ pid, name, source, A, archive, signal: ctrl.signal });
  } catch (e) {
    if (e.name === 'AbortError') return;
    return renderError(e, source, name);
  }
  if (ctrl.signal.aborted) return;
  if (!p.saved) live = { pid, p, at: fresh ? live.at : Date.now() };
  if (source === 'spotify' && p.recentRows) {
    await keepSpotifyPlays(p.recentRows);
    archive = await getArchive(pid);
    A = await prepareAnalysis(pid, archive, ctrl.signal);
  }
  if (source !== 'demo') profiles.remember({ pid, source, display: p.user.display, image: p.user.image });

  const ctx = { pid, source, name, tab, args, p, archive, A, L: linker(pid, A), signal: ctrl.signal };
  ctx.prepared = A ? await preparedProfile(pid,A) : null;
  if (ctrl.signal.aborted) return;
  if (A && !ctx.prepared) startPreparation(ctx);
  const current = tab === 'album' && args[2] ? 'history' : DETAIL[tab] || tab;
  const detailView = ['album','artist','song','year'].includes(tab) || (tab === 'history' && args.length > 0);
  view().innerHTML = `
    ${detailView ? `<div class="wrap record-context"><a href="${hrefFor(pid)}">${esc(p.user.display)}</a></div>` : `<div class="wrap">${header(ctx)}</div>`}
    ${profileNavHTML(pid,current,!detailView)}
    ${p.saved ? '<div class="wrap" id="profile-freshness" role="status"></div>' : ''}
    <div class="wrap" id="sync-banner" aria-live="polite"></div>
    <div class="wrap fade-in" id="tab" data-view="${esc(tab)}"></div>`;
  ({ overview, discover: discoverTab, top, history: historyTab, album: albumTab, timeline: timelineTab, evolution: evolutionTab, patterns: patternsTab, insights: insightsTab, clock, data, artist: detail, song: detail, year: detail })[tab](ctx);
  bindSyncBanner(ctx);
  if (!p.saved) autoSync(ctx);
  const toolsButton = $('#record-tools-button');
  if (toolsButton) {
    const utility = $('#record-tools');
    const show = open => {
      utility.toggleAttribute('data-open',open);
      toolsButton.setAttribute('aria-expanded',String(open));
    };
    toolsButton.addEventListener('click',()=>show(!utility.hasAttribute('data-open')));
    document.addEventListener('keydown', event => {
      if (!toolsButton.offsetWidth) return;
      if (event.key === '/' && !event.ctrlKey && !event.metaKey && !event.altKey && !event.target.closest?.('input,textarea,select,[contenteditable="true"]') && $('#search:not([hidden])')) show(true);
      if (event.key === 'Escape' && utility.contains(event.target)) {
        show(false);
        toolsButton.focus();
      }
    },{signal:ctrl.signal});
  }
  mountSearch($('#search'), A, ctx.L);
  paintHeader(ctx);
  if (p.saved) refreshSaved(ctx);
  else if (source !== 'file') startPolling(ctx);
}

/* ---------- Profile sources ---------- */
export function initialProfile({ pid, name, source, A, archive, signal }) {
  if (source === 'demo') return demoProfile(A);
  if (source === 'file') return fileProfile(archive);
  if (hasArchive(archive) && (source === 'lastfm' || (source === 'spotify' && !spotify.isConnected()))) {
    return savedListeningProfile(name, A, profiles.list().find(entry => entry.pid === pid), source);
  }
  return SOURCES[source].profile(name, signal);
}

function savedListeningProfile(name, A, saved, source) {
  const rows = A?.rows || [];
  const recent = rows.slice(-20).reverse().map(r => ({ name: r.track, artist: r.artist, album: r.album, t: r.t }));
  return { source, saved: true, recent,
    user: { name, display: saved?.display || name || 'Spotify', image: saved?.image || '', playcount: rows.length, since: A?.from || 0 },
    today: rows.length - lowerBound(rows, new Date().setHours(0, 0, 0, 0)),
    week: rows.length - lowerBound(rows, Date.now() - 7 * DAY),
  };
}

async function refreshSaved(ctx) {
  const status = $('#profile-freshness');
  const latest = ctx.archive.live?.synced || ctx.archive.export?.added;
  const stamp = latest ? `Saved on ${fullDate(latest)}.` : 'Showing your saved listening.';
  const detail = document.createElement('p');
  detail.className = 'profile-demo-note';
  status.append(detail);
  if (ctx.source === 'spotify') {
    detail.textContent = `${stamp} Reconnect Spotify in Settings for new plays.`;
    return;
  }
  detail.textContent = `${stamp} Checking Last.fm…`;
  try {
    const p = await SOURCES.lastfm.profile(ctx.name, ctx.signal);
    if (ctx.signal.aborted) return;
    ctx.p = p;
    live = { pid: ctx.pid, p, at: Date.now() };
    profiles.remember({ pid: ctx.pid, source: ctx.source, display: p.user.display, image: p.user.image });
    const recent = $('#recent'), now = $('#now'), badge = $('#pill');
    if (recent) { recent.innerHTML = trackRows(p.recent, 10, ctx.L?.track); hydrate(recent); }
    if (now) { now.innerHTML = nowHTML(p); hydrate(now); }
    if (badge) badge.innerHTML = pill(p);
    const label = $('#recent-period');
    if (label) label.textContent = 'Live';
    detail.textContent = p.hidden ? `${stamp} Recent listening is private on Last.fm.` : stamp;
    autoSync(ctx);
    startPolling(ctx);
  } catch (error) {
    if (ctx.signal.aborted) return;
    if (error.code === 33) {
      detail.innerHTML = `${esc(stamp)} Last.fm requires Pro for this installation’s API key owner. Your saved plays are available. New plays and Last.fm catalogue details are paused. <a href="${esc(hrefFor(ctx.pid, 'data'))}">Add a Spotify history file</a> or <a href="#/settings">change the Last.fm key</a>.`;
      return;
    }
    detail.textContent = `${stamp} Last.fm is unavailable. `;
    const retry = document.createElement('button');
    retry.type = 'button';
    retry.className = 'link';
    retry.textContent = 'Check again';
    retry.onclick = () => { status.replaceChildren(); refreshSaved(ctx); };
    detail.append(retry);
  }
}
function demoProfile(A) {
  const now = Date.now();
  const rows=A?.rows||[];
  const today = rows.length - lowerBound(rows, new Date().setHours(0, 0, 0, 0));
  const week = rows.length - lowerBound(rows, now - 7 * DAY);
  const recent = rows.slice(-20).reverse().map(r => ({name:r.track, artist:r.artist, album:r.album, t:r.t}));
  return { source:'demo', simulated:false, user:{name:'sample', display:'Sample library', image:'', since:A?.from, playcount:rows.length}, recent, today, week };
}
function fileProfile(archive) {
  const ex = archive.export;
  return { source: 'file', simulated: false, user: { name: 'export', display: 'Your Spotify history', image: '', playcount: ex?.rows.length || 0, since: ex?.from || 0 }, recent: [], today: 0, week: 0 };
}

function skeleton() {
  return `<div class="wrap"><div class="phead"><div class="skel" style="padding:0;gap:18px;width:100%"><i style="width:64px;height:64px;border-radius:50%"></i><span style="flex:1;display:grid;gap:10px"><i style="width:min(300px,60%);height:30px"></i><i style="width:min(420px,80%);height:12px"></i></span></div></div></div>`;
}

function renderError(e, source, name) {
  const nf = e.code === 'notfound';
  view().innerHTML = `<div class="wrap"><div class="flow">
    <span class="label">${nf ? 'Not found' : 'Something went wrong'}</span>
    <h1>${nf ? `No one called ${esc(name)} on ${LABEL[source]}` : "We couldn't load this profile"}</h1>
    <p class="flow__lede">${nf ? 'Check the spelling, or set up a new account to start recording your plays.' : esc(e.message)}</p>
    <div class="flow__actions">${nf ? `<a class="btn btn--ink" href="#/connect/${source}">Set up ${LABEL[source]}</a>` : '<button type="button" class="btn btn--ink" id="retry">Try again</button>'}<a class="btn btn--line" href="#/">Back to start</a></div>
  </div></div>`;
  $('#retry')?.addEventListener('click', rerender);
}

/* ---------- Header ---------- */
function header({ p, A, source, pid }) {
  const u = p.user;
  const bits = [];
  if (source === 'lastfm' || source === 'listenbrainz') bits.push(`<span class="mono">@${esc(u.name)}</span>`);
  const total = A ? A.plays : u.playcount;
  if (total) bits.push(`<span>${num(total)} plays</span>`);
  const since = A?.from || u.since;
  if (since) bits.push(`<span>${new Date(since).getFullYear()}${A && new Date(A.to).getFullYear() !== new Date(since).getFullYear() ? `—${new Date(A.to).getFullYear()}` : ''}</span>`);
  if (source !== 'demo') bits.push(sourceBadge(p));
  return `<header class="phead profile-identity" id="phead">
    ${source === 'demo' ? '' : avatar(u.display, store.get(`liner.avatar:${pid}`) || u.image, 40)}
    <div class="phead__body"><h1>${esc(u.display)}</h1><div class="phead__meta">${bits.join('')}</div></div>
    <button id="record-tools-button" class="record-tools-button" aria-expanded="false" aria-controls="record-tools" type="button">Tools</button>
    <div class="phead__side" id="record-tools"><a class="record-data-link" href="${hrefFor(pid, 'data')}">Data settings</a><span id="pill">${pill(p)}</span>${source === 'lastfm' || source === 'listenbrainz' ? `<a class="btn btn--line btn--sm" href="#/compare/${source}/${encodeURIComponent(p.user.name)}">Compare</a>` : ''}${A ? '<div id="search"></div>' : ''}</div>
  </header>`;
}
const pill = (p) => (p.recent?.[0]?.nowPlaying ? `<span class="chip chip--good"><span class="dot dot--live"></span>Listening now</span>` : '');

function banner({ p, source }) {
  if (source === 'demo') return '';
  if (p.simulated) return `<div class="banner banner--warn"><span>Last.fm is in simulated mode, so these numbers are made up. Add a free API key in Settings for ${esc(p.user.name)}'s real stats.</span><button type="button" class="link" data-settings>Open Settings</button></div>`;
  if (p.hidden) return `<div class="banner banner--warn"><span>This profile hides its recent listening, so live stats are off. Turn off "Hide recent listening" in <a href="https://www.last.fm/settings/privacy" target="_blank" rel="noopener">Last.fm privacy settings</a>.</span></div>`;
  return '';
}

/* ---------- Overview ---------- */
export function overviewHTML(ctx) {
  const { p, A, pid, source } = ctx;
  const liveSource = source !== 'file' && source !== 'demo';
  const parts = [];
  if (A && !ctx.preview) {
    parts.push(`<div class="overview-guide c-12">${rotationHTML(ctx)}</div>`);
  } else if (liveSource) {
    parts.push(`<section class="panel c-7" id="now">${nowHTML(p)}</section>`);
    parts.push(`<section class="panel c-5">${countsHTML(p, A)}</section>`);
  }
  const topLabel = p.saved || source === 'demo' ? 'Last 7 recorded days' : source === 'file' ? 'All time' : source === 'spotify' ? 'Last 4 weeks' : 'Last 7 days';
  if (A && !ctx.preview) parts.push(overviewOpening(ctx), listeningPaths(ctx));
  parts.push(`<section class="panel c-5"><div class="panel__head"><h2>Top 10 artists</h2><span class="label" id="top-label">${topLabel}</span></div><div id="top-artists">${ctx.topArtists ? rankList(ctx.topArtists.slice(0, 10), { link: ctx.L?.rank }) : loadingRows()}</div></section>`);
  if (liveSource) parts.push(`<section class="panel c-7"><div class="panel__head"><h2>Latest 10 songs</h2><span class="label" id="recent-period">${p.saved ? 'Saved plays' : source === 'listenbrainz' ? 'Updates every few minutes' : 'Live'}</span></div><div id="recent">${trackRows(p.recent, 10, ctx.L?.track)}</div></section>`);
  else parts.push(`<section class="panel c-7"><div class="panel__head"><h2>Latest 10 songs</h2><span class="label">Saved plays</span></div>${trackRows((A?.rows || []).slice(-10).reverse().map(r => ({...r,name:r.track})),10,ctx.L?.track)}</section>`);
  if (A && !ctx.preview) {
    if (liveSource) parts.push(`<div class="overview-live c-12"><section class="panel" id="now">${nowHTML(p)}</section><section class="panel">${countsHTML(p,A)}</section></div>`);
  }
  if (A) {
    parts.push(`<div class="c-12">${statStrip(A)}</div>`);
    if(!ctx.preview)parts.push(notesPanel(A,source==='demo'));
    parts.push(`<section class="panel c-12"><div class="panel__head"><h2>Month by month</h2><a class="link link--quiet" href="${hrefFor(pid, 'history')}">Browse history ${icon.arrow}</a></div>${timeline(A, { height: 140, fit: true })}</section>`);
  } else if (!ctx.preview) {
    parts.push(ctx.archive?.export?.rows?.length||ctx.archive?.live?.rows?.length ? `<section class="panel c-12"><h2>No plays match your counting settings</h2><p class="muted" style="margin-top:10px">Your original history is saved. Restore excluded listening or change the minimum play length to include it in your statistics.</p><a class="link" href="${hrefFor(pid,'data')}" style="margin-top:16px">Review counting settings ↗</a></section>` : source === 'lastfm' && !p.user.playcount ? firstPlayCTA() : importCTA(ctx));
  }
  if (source === 'spotify' && !p.saved) parts.push(`<section class="panel c-12" id="watch">${watchHTML()}</section>`);
  if (A && ctx.L?.song) parts.push(onThisDay(A, ctx.L));
  if(A&&!ctx.preview)parts.push(`<details class="overview-deeper c-12"><summary>Your listening eras <span>＋</span></summary><div class="grid">${storyPanel(ctx)}</div></details>`);
  if (A?.insights.length) {
    parts.push(`<details class="overview-deeper c-12"><summary>More listening stats <span>＋</span></summary><a class="link link--quiet" href="${hrefFor(pid, 'insights')}">Explore all ${A.insights.length} findings ${icon.arrow}</a>
      <div class="insights">${A.insights.slice(0, 3).map((x) => insightCard(x, false)).join('')}</div></details>`);
  }
  return `${ctx.preview ? '' : banner(ctx)}<div class="grid overview-page">${parts.join('')}</div>`;
}

export function rotationHTML(ctx) {
  const { A, L, pid } = ctx;
  const end = A.to + 1;
  const from = Math.max(A.from, end - 30 * DAY);
  const albums = topIn(A, 'albums', from, end, 4);
  const leader = albums[0] || topIn(A, 'artists', from, end, 1)[0];
  if (!leader) return '';
  const isAlbum = albums.length > 0;
  const artist = isAlbum ? leader.artist : leader.name;
  const url = isAlbum ? albumHref(pid, artist, leader.name) : L.artist(artist);
  const tracks = new Map();
  for (let i = lowerBound(A.rows, from); i < A.rows.length; i++) {
    const row = A.rows[i];
    if (row.artist === artist && (!isAlbum || row.album === leader.name)) {
      tracks.set(row.track, (tracks.get(row.track) || 0) + 1);
    }
  }
  const favorites = [...tracks].sort((a,b) => b[1] - a[1]).slice(0,3);
  const date = new Intl.DateTimeFormat('en', { year:'numeric', month:'short', day:'numeric' });
  const dates = date.formatRange(new Date(from), new Date(A.to));
  const other = albums.slice(1);
  return `<section class="rotation-feature" aria-labelledby="rotation-title">
    <header class="rotation-heading"><h2 id="rotation-title">In rotation</h2><span>${esc(dates)}</span></header>
    <div class="rotation-layout">
      <a class="rotation-cover" aria-label="${esc(leader.name)}" href="${url}">${sleeve(leader.name,artist,{kind:isAlbum?'album':'artist',size:400,priority:true})}</a>
      <div class="rotation-credit"><p class="rotation-count">Most-played ${isAlbum?'album':'artist'} · ${num(leader.plays)} ${leader.plays===1?'play':'plays'}</p>
        <h3><a href="${url}">${esc(leader.name)}</a></h3>
        ${isAlbum ? `<a class="rotation-by" href="${L.artist(artist)}">${esc(artist)}</a>` : ''}
        <a class="rotation-open" href="${url}">Explore ${isAlbum?'album':'artist'} <span aria-hidden="true">→</span></a>
      </div>
      ${favorites.length ? `<div class="rotation-songs"><h4>Most-played tracks</h4><ol class="rotation-cuts">${favorites.map(([name, plays]) => `<li><a href="${L.song(name,artist)}">${esc(name)}</a><small>${num(plays)}×</small></li>`).join('')}</ol></div>` : ''}
    </div>
    ${other.length ? `<aside class="rotation-others"><header><h3>Also on repeat</h3><a class="rotation-all" href="${hrefFor(pid,'top/albums')}">All albums →</a></header><ol>${other.map(album=>`<li><a href="${albumHref(pid,album.artist,album.name)}">${sleeve(album.name,album.artist,{kind:'album',size:88})}<span><b>${esc(album.name)}</b><small>${esc(album.artist)}</small></span></a></li>`).join('')}</ol></aside>` : ''}
    </section>`;
}

function listeningPaths({A,pid}) {
  const peak = A.months.reduce((best,m) => m.n > best.n ? m : best, A.months[0]);
  const links = [
    ['history', 'By month', peak ? `${longMonth(peak.start)} was your busiest` : 'Browse your recorded dates'],
    ['timeline', 'Listening eras', 'See which artists defined each stretch'],
    ['evolution', 'Taste changes', 'Compare artists across two periods'],
    ['patterns', 'Charts & sound', 'Explore genres, repeats and audio data'],
    ['insights', 'Listening insights', 'Read the findings behind your numbers'],
    ['clock', 'Listening clock', 'Find your busiest hours and weekdays'],
  ];
  return `<section class="record-paths c-12" aria-labelledby="record-paths-title"><h2 id="record-paths-title">Explore your history</h2><div>${links.map(([route,title,hint])=>`<a href="${hrefFor(pid,route)}"><b>${title}</b><span aria-hidden="true">↗</span><small>${esc(hint)}</small></a>`).join('')}</div></section>`;
}

export function shiftHTML(ctx) {
  const E=evolution(ctx.A,ctx.A.to+1),supported=E.total>=30&&E.previous>=30&&ctx.A.to-ctx.A.from>=178*DAY;
  if(!supported){
    const recent=topIn(ctx.A,'artists',E.from,E.now+1,3);
    return `<section class="guide-change" id="overview-change"><div class="opening-caption"><span>Recent artists</span><a href="${hrefFor(ctx.pid,'top')}">Your top music ↗</a></div><h2 tabindex="-1">Most played recently</h2><p>Recorded plays in the latest period.</p><ol class="guide-recent-artists">${recent.map(a=>`<li><a href="${ctx.L.artist(a.name)}">${sleeve(a.name,a.name,{size:32,kind:'artist',round:true})}<b>${esc(a.name)}</b><span>${num(a.plays)} plays</span></a></li>`).join('')}</ol><details class="guide-method"><summary>When does a comparison become available?</summary><p>We need history covering two 90-day periods, with at least 30 counted plays in each. A missing earlier period is not counted as zero listening.</p></details></section>`;
  }
  const rows=E.rising.slice(0,3),lead=rows[0];
  if(!lead)return `<section class="guide-change" id="overview-change"><div class="opening-caption"><span>Your listening over time</span><a href="${hrefFor(ctx.pid,'evolution')}">Compare the periods ↗</a></div><h2 tabindex="-1">Artist shares held steady</h2><p>No artist with at least five plays increased their listening share across these two 90-day periods.</p><span class="change-snapshot__basis">${num(E.previous)} total plays before, ${num(E.total)} lately · ending ${fullDate(ctx.A.to)}</span></section>`;
  const max=Math.max(.01,...rows.flatMap(r=>[r.share,r.priorShare]));
  return `<section class="guide-change" id="overview-change"><div class="opening-caption"><span>Listening share</span><a href="${hrefFor(ctx.pid,'evolution')}">Your taste over time ↗</a></div><div class="guide-change__title">${lead?sleeve(lead.name,lead.name,{size:44,kind:'artist',round:true}):''}<h2 tabindex="-1">${lead?`${esc(lead.name)}`:'Your next chapter is taking shape.'}</h2></div>
    ${lead?`<p>A larger share of your plays went to this artist.</p><div class="change-snapshot" aria-label="${esc(lead.name)} share and plays across two equal 90-day periods"><div><span>Previous 90 days</span><b>${(lead.priorShare*100).toFixed(1)}<small>%</small></b><i><em style="width:${lead.priorShare*100}%"></em></i><strong>${num(lead.before)} plays</strong></div><span class="change-snapshot__arrow" aria-hidden="true">→</span><div><span>Latest 90 days</span><b>${(lead.share*100).toFixed(1)}<small>%</small></b><i><em style="width:${lead.share*100}%"></em></i><strong>${num(lead.plays)} plays</strong></div></div><span class="change-snapshot__basis">Share of all your listening in each period</span>
      <details class="guide-change__more"><summary>The comparison & other rising artists <span>＋</span></summary><p>Two equal 90-day periods ending ${fullDate(ctx.A.to)}: ${num(E.previous)} total plays before, ${num(E.total)} lately. Percentages account for how much you listened in each period.</p><div class="shift-legend"><span><i></i>Previous 90 days</span><span><i></i>Latest 90 days</span></div><div class="shift-artists">${rows.map(r=>`<a class="shift-artist" href="${ctx.L.artist(r.name)}">${sleeve(r.name,r.name,{size:32,kind:'artist',round:true})}<div><b>${esc(r.name)}</b><span><i style="width:${r.priorShare/max*100}%"></i><small>${(r.priorShare*100).toFixed(1)}%</small></span><span><i style="width:${r.share/max*100}%"></i><small>${(r.share*100).toFixed(1)}%</small></span></div></a>`).join('')}</div></details>`:'<p>Keep listening to build two comparable periods. Changes use the plays you have saved, rather than guessed moods.</p>'}</section>`;
}

function overviewOpening(ctx) {
  const E=evolution(ctx.A,ctx.A.to+1);
  const interesting=selectFindings(recordEvidence(ctx.A),{limit:1,excludeArtists:E.rising.slice(0,3).map(a=>a.name),excludeFamilies:['personal-change']})[0];
  return `<div class="overview-guide c-12"><div class="guide-next">${shiftHTML(ctx)}<section class="opening-pick" id="overview-pick"><div class="opening-caption"><span>Your next listen</span></div><p class="faint">Loading your pick…</p><a href="${hrefFor(ctx.pid,'discover')}">Browse Discover ↗</a></section></div>${interesting?`<details class="guide-closer"><summary><span>Another finding</span><b>${esc(interesting.title.replace('supported years','years of listening'))}</b><i>＋</i></summary>${findingHTML(ctx,interesting,{compact:true})}</details>`:''}</div>`;
}

async function bindStartingRecord(ctx) {
  const root=$('#overview-pick');if(!root)return;
  try {
    const taste=await getTaste(ctx.pid),edition=Number(store.get(`liner.discover.edition:${ctx.pid}`)||0);
    const starts=await savedStartingRecords(ctx.pid,ctx.A,taste,edition);
    if(!root.isConnected||ctx.signal?.aborted)return;
    const start=starts?.current || starts?.explore || starts?.revisit || revisitRecord(ctx.A,taste) || underplayedAlbum(ctx.A,taste,edition) || pairedRecord(ctx.A,taste,edition);
    if(!start){root.innerHTML=`<div class="opening-caption"><span>WHAT TO PLAY NEXT</span></div><h3>No pick yet</h3><p>Try another selection in Discover.</p><a href="${hrefFor(ctx.pid,'discover')}">Open Discover ↗</a>`;return;}
    const record=start.album||start.track,name=record?.name||start.artist;
    const query=`${start.artist} ${record?.name||''}`;
    root.innerHTML=`<div class="opening-caption"><span>${start.recorded?'FROM YOUR LIBRARY':'WHAT TO PLAY NEXT'}</span><a href="${hrefFor(ctx.pid,'discover')}">More picks ↗</a></div><div class="opening-pick__record">${sleeve(name,start.artist,{size:100,kind:start.album?'album':start.track?'track':'artist'})}<div><h3>${esc(name)}</h3><span>${esc(start.artist)}</span><a class="link" href="https://open.spotify.com/search/${encodeURIComponent(query)}" target="_blank" rel="noopener">Find on Spotify ↗</a></div></div><p>${esc(start.reason)}</p>${start.track&&start.album?`<small>Or try “${esc(start.track.name)}”</small>`:''}`;
    hydrate(root);
  }catch{if(root.isConnected)root.innerHTML=`<div class="opening-caption"><span>WHAT TO PLAY NEXT</span></div><h3>Choose your next record</h3><a href="${hrefFor(ctx.pid,'discover')}">Open Discover ↗</a>`;}
}

function overview(ctx) {
  const { A, source, name } = ctx;
  if (ctx.p.saved) {
    ctx.topArtists = A ? topIn(A, 'artists', A.to + 1 - 7 * DAY, A.to + 1) : [];
  } else if (source === 'demo' || source === 'file') {
    ctx.topArtists = A ? source === 'demo' ? topIn(A, 'artists', A.to + 1 - 7 * DAY, A.to + 1) : topIn(A, 'artists') : [];
  }
  $('#tab').innerHTML = overviewHTML(ctx);
  if(A)bindStartingRecord(ctx);
  $$('[data-guide-jump]',$('#tab')).forEach(button=>button.addEventListener('click',()=>{const target=$(`#${button.dataset.guideJump}`);target?.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'start'});$('h2',target)?.focus({preventScroll:true});}));
  bindCommon(ctx);
  if (A) bindTimeline($('#tab'), A, i => { const m=A.months[i]; go(hrefFor(ctx.pid, `history/${m.y}/${String(m.m+1).padStart(2,'0')}`)); });
  $$('[data-story-month]', $('#tab')).forEach((button) => button.addEventListener('click', () => { overviewPick = Number(button.dataset.storyMonth); go(hrefFor(ctx.pid, 'timeline')); }));
  if (!ctx.topArtists) {
    const src = SOURCES[source];
    // Fall back to longer periods when the short one is empty or not calculated yet.
    (async () => {
      for (const per of src.periods.slice(0, source === 'spotify' ? 1 : 4)) {
        const items = await src.top(name, per.id, 'artists', ctx.signal);
        if (items?.length) return [items, per.label];
      }
      return [null];
    })().then(([items, label]) => {
      const el = $('#top-artists');
      if (!el) return;
      if (items) { el.innerHTML = rankList(items.slice(0, 10), { link: ctx.L?.rank }); hydrate(el); $('#top-label').textContent = label === 'All time' ? label : `Last ${label.toLowerCase().replace(/^last /, '')}`; }
      else el.innerHTML = `<p class="empty">${source === 'listenbrainz' ? 'ListenBrainz works out top lists once a day. Check back tomorrow.' : 'Nothing played recently.'}</p>`;
    }).catch((e) => {
      if (e.name === 'AbortError') return;
      const el = $('#top-artists');
      if (el) el.innerHTML = `<p class="empty">${esc(e.message)}</p>`;
    });
  }
  if (source === 'spotify' && !ctx.p.saved) startWatch();
  if (source !== 'spotify') bindNotes(ctx);
  else $('#ai-notes')?.remove();
}

function nowHTML(p) {
  const t = p.recent?.[0];
  const head = `<div class="panel__head"><h2>${p.saved ? 'Last saved play' : 'Right now'}</h2><span class="label">${p.saved ? 'Saved on this device' : p.source === 'listenbrainz' ? 'Checks every 30 s' : 'Checks every 15 s'}</span></div>`;
  if (!t) return `${head}<p class="empty">${p.hidden ? 'This profile hides its listening.' : 'Nothing played yet. Play something on Spotify and it shows up here.'}</p>`;
  return `${head}<div class="now">
    ${trackSleeve(t, {img:t.image, size:156})}
    <div class="now__body">
      <span class="now__state${t.nowPlaying ? ' now__state--live' : ''}">${t.nowPlaying ? `${eq} Playing now` : `Last played ${ago(t.t)}`}</span>
      <p class="now__title">${esc(t.name)}</p>
      <p class="now__artist">${esc(t.artist)}</p>
      ${t.album ? `<p class="now__album">${esc(t.album)}</p>` : ''}
      ${t.progress != null && t.duration ? `<div class="progress"><i style="width:${(t.progress / t.duration) * 100}%"></i></div>` : ''}
    </div>
  </div>`;
}

function countsHTML(p, A) {
  let summary = '';
  if (A) summary = `You've played ${num(A.plays)} songs since ${monthYear(A.from)}.`;
  else if (p.user.playcount) summary = `${num(p.user.playcount)} plays in total${p.user.since ? ` since ${monthYear(p.user.since)}` : ''}.`;
  return `<div class="panel__head"><h2>${p.saved ? 'Your saved listening' : 'Your listening'}</h2>${p.capped ? '<span class="label">From your last 50 plays</span>' : ''}</div>
    <div class="pair">
      <div class="big"><b>${num(p.today)}</b><span>songs today</span></div>
      <div class="big"><b>${p.weekCapped ? '1k+' : num(p.week)}</b><span>in the last 7 days</span></div>
    </div>
    ${summary ? `<p class="muted" style="font-size:14.5px;margin-top:auto">${summary}</p>` : ''}`;
}

const loadingRows = () => `<div class="skel" style="flex-direction:column;align-items:stretch;padding:0;gap:14px">${Array.from({ length: 6 }, () => '<i style="height:34px"></i>').join('')}</div>`;

function firstPlayCTA() {
  return `<section class="panel c-12"><div class="cta"><div><span class="label">Your first play</span><h2 style="margin-top:8px">Your record starts with the next song.</h2><p>Connect Spotify in Last.fm, then play something. Your Last.fm account starts empty and will grow from there. Sleeve checks for new plays while this page is open.</p></div><div class="cta__actions"><a class="btn btn--ink" href="#/connect/lastfm/2">Check Spotify connection ${icon.arrow}</a><a class="btn btn--line" href="#/demo">Explore the demo</a></div></div><p class="muted" style="margin-top:18px;font-size:14px">Want your older plays too? <a href="#/connect/file">Spotify can email you an optional history file</a>.</p></section>`;
}

function preparationSetup(ctx) {
  const {pid,A,p}=ctx;
  const days=Math.max(1,Math.ceil((A.to-A.from)/DAY));
  const stages=[['metadata','Artists & artwork','Match the artists and covers in your record.'],['notes','Listening notes','Put supported changes and discoveries into words.'],['recommendations','Your next records','Follow artist connections and verify albums to start with.']];
  const shelf=A.albums.length?A.albums.slice(0,4).map(al=>`<div>${sleeve(al.album,al.artist,{size:82,kind:'album'})}<span><b>${esc(al.album)}</b><small>${esc(al.artist)} · ${num(al.n)} plays</small></span></div>`).join(''):A.artists.slice(0,4).map(artist=>`<div>${sleeve(artist.name,artist.name,{size:82,kind:'artist'})}<span><b>${esc(artist.name)}</b><small>${num(artist.n)} recorded plays</small></span></div>`).join('');
  view().innerHTML=`<div class="wrap prep-wrap"><ol class="welcome-steps" aria-label="Profile setup"><li class="is-done"><span>01</span>Connect</li><li aria-current="step"><span>02</span>Prepare</li><li><span>03</span>Explore</li></ol><section class="prep-screen" aria-labelledby="prep-title">
    <header class="prep-screen__head"><span class="label">YOUR HISTORY IS SAVED</span><h1 id="prep-title">Now, the interesting part.</h1><p>${esc(p.user.display)} · ${num(A.plays)} counted plays · ${num(A.artists.length)} artists</p><p class="prep-screen__context">${days<180?'This record covers a shorter stretch. We will show what it supports today; longer-term comparisons grow with your history.':'Your rankings and listening charts are ready. Sleeve is checking the context that helps you explore them.'}</p></header>
    <div class="prep-screen__layout"><div><ol class="prep-stages">${stages.map(([id,label,detail])=>`<li data-prep-stage="${id}"><span class="prep-stages__state" aria-hidden="true"></span><div><b>${label}</b><p>${detail}</p><small data-prep-label>Queued</small><span class="prep-stages__detail" data-prep-detail></span></div></li>`).join('')}</ol>
    <div class="prep-screen__live" role="status" aria-live="polite"><b id="prep-detail">0 of 3 steps finished</b><span id="prep-resumed" hidden>Continuing from your saved preparation.</span></div><div class="prep-screen__completion" aria-hidden="true"><i></i><i></i><i></i></div><p class="prep-screen__elapsed" id="prep-elapsed"></p>
    <button class="btn btn--ink" type="button" id="prep-open">Explore my listening now ${icon.arrow}</button><p class="prep-screen__foot">You can open your profile now. The remaining checks continue while this tab stays open; saved preparation can resume after a reload. Extra writing or artwork being unavailable does not change your listening statistics.</p></div>
    <aside class="prep-screen__shelf"><span class="label">ALREADY PART OF YOUR RECORD</span>${shelf}</aside></div></section></div>`;
  const off=watchPreparation(pid,job=>{
    if(!job||!$('#prep-detail'))return;
    const presentation=preparationSetupState(job);
    $('#prep-detail').textContent=presentation.summary;
    $('#prep-resumed').hidden=!presentation.resumed;
    $$('[data-prep-stage]').forEach(row=>{const stage=presentation.stages.find(stage=>stage.id===row.dataset.prepStage);row.dataset.state=stage.status;$('[data-prep-label]',row).textContent=stage.label;$('[data-prep-detail]',row).textContent=stage.detail;});
    $$('.prep-screen__completion i').forEach((mark,i)=>mark.dataset.complete=String(i<presentation.completed));
  });
  const started=preparationStatus(pid)?.started||Date.now();
  const timer=setInterval(()=>{const el=$('#prep-elapsed'),seconds=Math.floor((Date.now()-started)/1000);if(el)el.textContent=seconds<30?`${seconds}s elapsed · checks finish independently`:'Still checking external services. You can explore your listening now.';},1000);
  onLeave(()=>{off();clearInterval(timer);});
  $('#prep-open').onclick=()=>{store.set(`liner.setup.preview:${pid}`,'1');rerender();};
  hydrate(view());
}

function storyPanel(ctx) {
  const { A, L } = ctx;
  const first = A.rows[0];
  const peak = A.months.reduce((best, month, i) => month.n > best.month.n ? { month, i } : best, { month: A.months[0], i: 0 });
  const latest = topIn(A, 'artists', A.to - 90 * DAY, A.to + 1, 1)[0];
  const E = evolution(A, A.to + 1);
  return `<section class="panel c-12 story"><div class="panel__head"><div><span class="label">A record in chapters</span><h2>Your story so far</h2></div><a class="link link--quiet" href="${hrefFor(ctx.pid, 'evolution')}">See what changed ${icon.arrow}</a></div>
    <div class="story__chapters">
      <article class="story__chapter"><span class="story__no">01 / THE FIRST PLAY</span>${trackSleeve(first, { size: 70 })}<h3><a href="${L.song(first.track, first.artist)}">${esc(first.track)}</a></h3><p>${esc(first.artist)} · ${fullDate(first.t)}</p><small>The earliest song in this record.</small></article>
      <article class="story__chapter"><span class="story__no">02 / THE BIGGEST MONTH</span>${sleeve(peak.month.topArtist || 'Your music', peak.month.topArtist || 'Your music', { size: 70, round: true, kind: 'artist' })}<h3><button type="button" data-story-month="${peak.i}">${monthYear(peak.month.start)}</button></h3><p>${num(peak.month.n)} plays${peak.month.topArtist ? ` · led by ${esc(peak.month.topArtist)}` : ''}</p><small>Your busiest recorded month. Open it on the timeline.</small></article>
      <article class="story__chapter"><span class="story__no">03 / THE LATEST CHAPTER</span>${sleeve(latest?.name || 'Your music', latest?.name || 'Your music', { size: 70, round: true, kind: 'artist' })}<h3>${latest ? `<a href="${L.artist(latest.name)}">${esc(latest.name)}</a>` : 'Still taking shape'}</h3><p>${latest ? `${num(latest.plays)} plays in your latest recorded 90 days` : 'No recent plays in this record'}</p><small>${E.newArtists ? `${num(E.newArtists)} artists first heard in that stretch.` : 'A chapter built from the plays you have.'}</small></article>
    </div></section>`;
}

function bindSyncBanner(ctx) {
  const el = $('#sync-banner');
  const off = watchSync(ctx.pid, (job) => {
    if (!el.isConnected) return;
    const importButton = $('[data-import]');
    if (importButton) { importButton.disabled = job?.state === 'running'; importButton.textContent = job?.state === 'running' ? 'Setting up your record…' : 'Import my history'; }
    if (!job || job.state === 'done') { el.innerHTML = ''; return; }
    if (job.state === 'cancelled') {
      el.innerHTML = '<div class="sync-note"><div><b>History setup cancelled</b><span>Your live profile still works. Resume whenever you like.</span></div><button class="btn btn--line btn--sm" type="button" data-sync-retry>Resume</button></div>';
      $('[data-sync-retry]', el).onclick = () => startSync(ctx.pid, ctx.source, ctx.name);
      return;
    }
    if (job.state === 'error') {
      el.innerHTML = `<div class="sync-note sync-note--error"><div><b>History setup paused</b><span>${esc(job.error)} Your available listening stays open.</span></div><button class="btn btn--line btn--sm" type="button" data-sync-retry>Try again</button></div>`;
      $('[data-sync-retry]', el).onclick = () => startSync(ctx.pid, ctx.source, ctx.name);
      return;
    }
    const pct = job.total ? Math.min(100, Math.round(job.done / job.total * 100)) : 0;
    el.innerHTML = `<div class="sync-note"><div><b>${job.phase === 'saving' ? 'Saving your listening record' : job.phase === 'resuming' ? 'Resuming your history setup' : ctx.A ? 'Updating your listening history' : 'Setting up your listening record'}</b><span>${job.phase === 'saving' ? `Putting ${num(job.done)} plays in this browser…` : job.total ? `${num(job.done)} of ${num(job.total)} plays · ${pct}%${job.phase === 'resuming' ? ' · saved from your last visit' : ''}` : 'Finding your plays…'} You can explore while this runs.</span></div><div class="sync-note__side"><div class="bar" role="progressbar" aria-label="Listening history setup" ${job.total ? `aria-valuenow="${pct}"` : ''} aria-valuemin="0" aria-valuemax="100"><i style="width:${pct}%"></i></div><button type="button" class="link link--quiet" data-sync-cancel>Cancel</button></div></div>`;
    $('[data-sync-cancel]', el).onclick = () => cancelSync(ctx.pid);
  });
  onLeave(off);
}

function estimate(sec) {
  if (sec < 60) return `${Math.max(10, Math.round(sec / 10) * 10)} seconds`;
  const m = Math.round(sec / 60);
  return `${m} minute${m === 1 ? '' : 's'}`;
}

function importCTA({ p, source }) {
  if (source === 'file' || source === 'demo') return `<section class="panel c-12"><div class="cta"><div><span class="label">Your listening history</span><h2>Your record needs some plays</h2><p>${source === 'file' ? 'This file has no listening that can be counted. Add a Spotify history file with song plays to explore your record.' : 'The demo has no counted plays available. Review its counting settings, or connect your own listening history.'}</p></div><div class="cta__actions"><a class="btn btn--line" href="${source === 'file' ? '#/connect/file' : '#/start'}">${source === 'file' ? 'Choose a history file' : 'Get started'} ↗</a></div></div></section>`;
  const exportDrop = `<div style="border-top:1px solid var(--line);padding-top:18px">${dropzone({ title: source === 'spotify' ? 'Drop your Spotify export' : 'Or drop your Spotify export', sub: 'For exact listening time and skips. Read on your device, never uploaded.' })}</div>`;
  if (source === 'spotify') {
    return `<section class="panel c-12"><div class="cta"><div><span class="label">Your full history</span><h2 style="margin-top:8px">Spotify only shares your last 50 plays</h2><p>Sleeve keeps every batch it sees, so your history grows each time you visit. For everything since day one, add your Spotify export.</p></div><div class="cta__actions"><a class="btn btn--line" href="#/connect/file">How to get it</a></div></div>${exportDrop}</section>`;
  }
  const src = SOURCES[source];
  if (source === 'lastfm' && !lastfm.isLive()) {
    return `<section class="panel c-12"><div class="cta"><div><span class="label">Your full history</span><h2 style="margin-top:8px">Build your timeline</h2><p>Importing a whole Last.fm history needs a free API key. Add one in Settings, or see what the timeline looks like on the demo profile.</p></div><div class="cta__actions"><button type="button" class="btn btn--ink" data-settings>Add an API key</button><a class="btn btn--line" href="#/demo/timeline">See the demo</a></div></div>${exportDrop}</section>`;
  }
  const count = p.user.playcount;
  const bigLB = source === 'listenbrainz' && count > 40000;
  return `<section class="panel c-12" id="import">
    <div class="cta"><div><span class="label">Your full history</span><h2 style="margin-top:8px">${source === 'lastfm' ? 'Setting up your record' : 'Build your timeline'}</h2>
      <p>Sleeve ${source === 'lastfm' ? 'starts reading' : 'can read'} ${count ? `all ${num(count)} of your` : 'your'} ${src.label} plays ${source === 'lastfm' ? 'automatically' : ''} in about ${estimate(src.estimateImport(count || 1000))}. You can keep exploring while it builds your eras, timeline and insights. The result is saved in this browser.${bigLB ? " With a history this big, ListenBrainz's own export is faster: in ListenBrainz settings choose Export, then drop the file below." : ''}</p></div>
      ${source === 'lastfm' ? '' : `<div class="cta__actions"><button type="button" class="btn btn--ink" data-import>Import my history ${icon.arrow}</button></div>`}</div>
    ${exportDrop}
  </section>`;
}

function bindCommon(ctx) {
  const root = $('#tab');
  bindDrops(root, handleFiles);
  $$('[data-settings]', root).forEach((b) => b.addEventListener('click', () => (location.hash = '#/settings')));
  const go_ = $('[data-import]', root);
  if (!go_) return;
  go_.addEventListener('click', () => startSync(ctx.pid, ctx.source, ctx.name));
}

/* ---------- Spotify skip watcher ---------- */
function watchHTML() {
  const log = spotify.watchLog();
  const today = log.filter((r) => r.t >= new Date().setHours(0, 0, 0, 0));
  const skipped = today.filter((r) => r.skipped).length;
  return `<div class="panel__head"><h2>Skip tracker</h2><span class="chip chip--good"><span class="dot dot--live"></span>Watching while this tab is open</span></div>
    <p class="muted" style="font-size:14.5px">Spotify doesn't report skips, so Sleeve checks what's playing every few seconds and notes how long each song actually played. Today: <b>${num(today.length)}</b> songs, <b>${num(skipped)}</b> skipped.</p>
    ${log.length ? `<ol class="rows">${log.slice(-6).reverse().map((r) => `<li class="row">${trackSleeve({name:r.track,artist:r.artist,album:r.album}, {size:36})}<span class="row__t"><b>${esc(r.track)}</b><span>${esc(r.artist)}</span></span><span class="row__meta">${r.skipped ? '<span class="chip chip--warn">Skipped</span>' : ''} ${Math.floor(r.ms / 60000)}:${String(Math.floor((r.ms % 60000) / 1000)).padStart(2, '0')}</span></li>`).join('')}</ol>` : '<p class="empty">Play something on Spotify. Each song is logged here when it ends or you skip it.</p>'}`;
}
function startWatch() {
  const stop = spotify.watch(() => { const el = $('#watch'); if (el) el.innerHTML = watchHTML(); });
  onLeave(stop);
}

/* ---------- Polling for what's playing ---------- */
function startPolling(ctx) {
  if (ctx.source === 'demo' || ctx.p.hidden) return;
  const every = ctx.source === 'listenbrainz' ? 30000 : 15000;
  let timer = 0, running = false, lastPaint = Date.now();
  const signature = (rows) => (rows || []).slice(0, 10).map((t) => `${t.artist}|${t.name}|${t.nowPlaying ? 'now' : t.t}`).join('\n');
  let lastSignature = signature(ctx.p.recent);
  const schedule = () => { clearTimeout(timer); if (!ctx.signal.aborted && !document.hidden) timer = setTimeout(run, every); };
  const run = async () => {
    if (running || ctx.signal.aborted || document.hidden) return;
    running = true;
    try {
      const rec = await SOURCES[ctx.source].recent(ctx.name, 20, ctx.signal);
      if (ctx.signal.aborted) return;
      ctx.p.recent = rec;
      live.p = ctx.p;
      const nextSignature = signature(rec);
      if (nextSignature !== lastSignature || Date.now() - lastPaint > 60000) {
        lastSignature = nextSignature; lastPaint = Date.now();
        const now = $('#now'), recent = $('#recent'), pl = $('#pill');
        if (now) { now.innerHTML = nowHTML(ctx.p); hydrate(now); }
        if (recent) { recent.innerHTML = trackRows(rec, 10, ctx.L?.track); hydrate(recent); }
        if (pl) pl.innerHTML = pill(ctx.p);
      }
    } catch (e) { if (e.name === 'AbortError') return; }
    finally { running = false; schedule(); }
  };
  const visibility = () => { if (!document.hidden) { clearTimeout(timer); run(); } else clearTimeout(timer); };
  document.addEventListener('visibilitychange', visibility);
  schedule();
  onLeave(() => { clearTimeout(timer); document.removeEventListener('visibilitychange', visibility); });
}

/* ---------- Top ---------- */
let topRequest = 0;
const isoDay = (t) => new Date(t - new Date(t).getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
const libraryKinds = [['albums','Albums'], ['artists','Artists'], ['tracks','Songs'], ['genres','Genres']];
const libraryStep = 24;

export function libraryArgs(kind, { query = '', period, mode, metric, from, to } = {}) {
  const args = [kind];
  if (query.trim() && kind !== 'genres') args.push('search', query.trim());
  if (period && period !== 'all') args.push('in', period);
  if (period === 'custom' && from && to) args.push('from', from, 'to', to);
  if (metric === 'minutes' && kind !== 'genres') args.push('by', metric);
  if (mode === 'live') args.push('source', mode);
  return args;
}

export function libraryOptions(args = []) {
  const values = new Map();
  for (let i = 1; i + 1 < args.length; i += 2) values.set(args[i], args[i + 1]);
  return { query: values.get('search') || '', period: values.get('in'), mode: values.get('source'),
    metric: values.get('by') === 'minutes' ? 'minutes' : 'plays', from: values.get('from'), to: values.get('to') };
}

const libraryHref = (pid, kind, options) => hrefFor(pid, 'top/' + libraryArgs(kind, options).map(encodeURIComponent).join('/'));

export function librarySearchIndex(items) {
  return items.map((item, index) => ({ item, rank:index + 1, text:artIdentity([item.name,item.artist].filter(Boolean).join(' ')) }));
}

export function findLibraryMatches(index, query) {
  const words = artIdentity(query).split(' ').filter(Boolean);
  if (!words.length && query.trim()) {
    const literal = query.trim().toLowerCase();
    return index.filter(({item}) => (item.name + ' ' + (item.artist || '')).toLowerCase().includes(literal));
  }
  return index.filter(row => words.every(word => row.text.includes(word)));
}

function nextDay(date) {
  const value = new Date(date);
  value.setDate(value.getDate()+1);
  return value.getTime();
}

function top(ctx) {
  const request = ++topRequest;
  const { A, source } = ctx;
  const src = SOURCES[source];
  const hasLive = !!src;
  const topState = libraryOptions(ctx.args);
  topState.mode = hasLive && (!A || topState.mode === 'live') ? 'live' : 'archive';
  const archive = topState.mode === 'archive';
  if ((!archive && !src) || (archive && !A)) return needArchive(ctx, 'timeline');
  const periods = archive
    ? [{ id: '4w', label: '4 weeks' }, { id: '6m', label: '6 months' }, { id: '12m', label: '12 months' }, { id: 'all', label: 'All time' }, ...[...A.years].reverse().map((y) => ({ id: `y${y.y}`, label: String(y.y) })), { id: 'custom', label: 'Custom…' }]
    : src.periods;
  if (!periods.some((x) => x.id === topState.period)) topState.period = periods[archive ? 3 : 0].id;
  if (!archive || !A.hasMs) topState.metric = 'plays';
  const kinds = libraryKinds;
  const requestedKind = ctx.args?.[0];
  const selectedKind = kinds.some(([id]) => id === requestedKind) ? requestedKind : (A?.albums.length ? 'albums' : 'artists');
  topState.kind = selectedKind;
  if (selectedKind === 'genres') topState.query = '';
  const parseDay = value => /^\d{4}-\d{2}-\d{2}$/.test(value || '') ? new Date(value + 'T00:00').getTime() : NaN;
  let custom = [parseDay(topState.from), parseDay(topState.to)];
  if (!custom.every(Number.isFinite) || custom[1] < custom[0]) custom = [A ? Math.max(A.from, A.to - 90 * DAY) : 0, A ? A.to : 0];
  topState.from = isoDay(custom[0]); topState.to = isoDay(custom[1]);
  custom = [parseDay(topState.from), parseDay(topState.to)];
  const searchable = selectedKind !== 'genres';
  const globalSearch = $('#search');
  if (globalSearch) globalSearch.hidden = searchable;
  if (!ctx.libraryShortcut) {
    ctx.libraryShortcut = event => {
      if (event.key !== '/' || event.ctrlKey || event.altKey || event.metaKey || event.target.closest?.('input, textarea, select, [contenteditable="true"]')) return;
      const field = $('#library-filter');
      if (field) { event.preventDefault(); field.focus(); }
    };
    document.addEventListener('keydown', ctx.libraryShortcut, {signal:ctx.signal});
  }
  const typeLabel = kinds.find(([id]) => id === selectedKind)[1].toLowerCase();
  const nonDefaultFilters = topState.period !== (archive ? 'all' : periods[0].id) || topState.metric === 'minutes';
  const prompt = selectedKind === 'albums' ? 'Album or artist' : selectedKind === 'tracks' ? 'Song or artist' : 'Artist name';
  const href = kind => libraryHref(ctx.pid, kind, topState);
  let shown = history.state?.libraryHash === location.hash ? Math.max(libraryStep, history.state.libraryShown || 0) : libraryStep;
  $('#tab').innerHTML = `${banner(ctx)}
    <header class="record-title library-heading"><h2>Library</h2></header><div class="toolbar library-tools">
      <nav class="library-kinds" aria-label="Library categories">${kinds.map(([k,l]) => `<a data-library-kind="${k}" href="${href(k)}"${k===topState.kind?' aria-current="page"':''}>${l}</a>`).join('')}</nav>
    </div><div class="library-toolbar">
      ${searchable ? `<form class="library-search" role="search" aria-label="Search this library" id="library-search-form">
        <label for="library-filter" class="sr">Search ${typeLabel} in this period</label>
        <input id="library-filter" type="search" placeholder="Search ${typeLabel}" value="${esc(topState.query)}" autocomplete="off" aria-controls="top-body">
        <button id="library-clear" type="button"${topState.query ? '' : ' hidden'}>Clear</button></form>` : ''}
      <button class="library-filter-toggle" type="button" aria-expanded="${!!ctx.showLibraryFilters}" aria-controls="library-filter-controls">Filters${nonDefaultFilters?' <span class="library-filter-active" aria-label="active"></span>':''}</button>
      <div id="library-filter-controls"${ctx.showLibraryFilters?' data-open':''}><label class="library-period"><span>Period</span><select id="library-period">${periods.map(x=>`<option value="${esc(x.id)}"${x.id===topState.period?' selected':''}>${esc(x.label)}</option>`).join('')}</select></label>
        ${archive && A.hasMs && topState.kind !== 'genres' ? `<div class="seg" role="group" aria-label="Rank by"><button type="button" data-metric="plays" aria-pressed="${topState.metric === 'plays'}">Plays</button><button type="button" data-metric="minutes" aria-pressed="${topState.metric === 'minutes'}">Minutes</button></div>` : ''}
        ${A && hasLive ? `<div class="seg" role="group" aria-label="Data source"><button type="button" data-mode="archive" aria-pressed="${archive}">Your archive</button><button type="button" data-mode="live" aria-pressed="${!archive}">Live from ${src.label}</button></div>` : ''}
      </div>
    </div>

    ${archive && topState.period === 'custom' ? `<form class="range" id="range">
      <label>From <input class="input" type="date" id="range-from" value="${isoDay(custom[0])}" min="${isoDay(A.from)}" max="${isoDay(A.to)}"></label>
      <label>To <input class="input" type="date" id="range-to" value="${isoDay(custom[1])}" min="${isoDay(A.from)}" max="${isoDay(A.to)}"></label>
      <button class="btn btn--ink btn--sm" type="submit">Show</button>
    </form>` : ''}
    ${searchable ? '<p class="library-total" role="status" id="library-match-count"></p>' : ''}
    <div id="top-body">${loadingRows()}</div>`;
  $('.library-filter-toggle').addEventListener('click', event => {
    ctx.showLibraryFilters = !ctx.showLibraryFilters;
    $('#library-filter-controls').toggleAttribute('data-open',ctx.showLibraryFilters);
    event.currentTarget.setAttribute('aria-expanded',String(ctx.showLibraryFilters));
  });
  const storeLocation = () => {
    ctx.args = libraryArgs(selectedKind,topState);
    const url = href(selectedKind);
    history.replaceState({...history.state, libraryHash:url, libraryShown:shown}, '', url);
  };
  const change = (changes, focus) => {
    Object.assign(topState, changes);
    shown = libraryStep;
    storeLocation(); top(ctx);
    $(focus)?.focus({preventScroll:true});
  };
  $('#library-period').addEventListener('change', event => change({period:event.target.value}, '#library-period'));
  $$('[data-mode]',$('#tab')).forEach(b => b.addEventListener('click', () => change({mode:b.dataset.mode,period:null}, `[data-mode="${b.dataset.mode}"]`)));
  $$('[data-metric]',$('#tab')).forEach(b => b.addEventListener('click', () => change({metric:b.dataset.metric}, `[data-metric="${b.dataset.metric}"]`)));
  $('#range')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const from = $('#range-from').value, to = $('#range-to').value;
    if (!from || !to || from > to) { toast('Choose an end date on or after the start date.', 'bad'); return; }
    change({from,to}, '#range-from');
  });
  $('[data-settings]')?.addEventListener('click', () => (location.hash = '#/settings'));
  const periodLabel = topState.period === 'custom'
    ? `${new Date(custom[0]).toLocaleDateString('en', { month: 'short', day: 'numeric', year: 'numeric' })} to ${new Date(custom[1]).toLocaleDateString('en', { month: 'short', day: 'numeric', year: 'numeric' })}`
    : periods.find((x) => x.id === topState.period).label;

  let rankedItems, searchIndex, periodTotal;
  const input = $('#library-filter');
  const clear = $('#library-clear');
  function drawLibrary() {
    if (!rankedItems || ctx.signal.aborted || request !== topRequest) return;
    const el = $('#top-body');
    const query = topState.query.trim();
    const matches = query ? findLibraryMatches(searchIndex, query) : null;
    const count = matches ? matches.length : rankedItems.length;
    const itemLabel = typeLabel === 'artists' ? 'artist' : typeLabel === 'songs' ? 'song' : 'album';
    const scope = archive ? periodLabel : `${src.label} ranking · ${periodLabel}`;
    const allTime = archive && topState.period !== 'all' ? ` <a class="link" href="${libraryHref(ctx.pid,selectedKind,{...topState,period:'all'})}">Search all time</a>` : '';
    $('#library-match-count').textContent = `${num(count)} ${count===1?itemLabel:typeLabel}${query ? ` of ${num(rankedItems.length)}` : ''} · ${scope}${topState.metric==='minutes'?' · ranked by minutes':''}`;
    if (query && !count && rankedItems.length) {
      el.innerHTML = `<div class="library-no-match"><h3>No matches for “${esc(query)}”</h3><p>Try a different ${prompt.toLowerCase()}.${allTime}</p></div>`;
    } else if (!rankedItems.length) {
      el.innerHTML = `<p class="empty">${archive ? `No ${typeLabel} recorded in this period.` : `${esc(src.label)} returned no ranked ${typeLabel} for this period.`}${allTime}</p>`;
    } else if (matches && selectedKind !== 'albums') {
      el.innerHTML = libraryMatchList(matches, selectedKind, shown, ctx.L);
    } else if (matches) {
      const resultAlbums = matches.slice(0,shown).map(({item,rank}) => ({...item, libraryRank:rank}));
      el.innerHTML = albumGrid(resultAlbums, ctx.L.rank, shown, count);
    } else {
      el.innerHTML = topBody(rankedItems, selectedKind, periodLabel, periodTotal, ctx.L, shown);
    }
    $('[data-more]', el)?.addEventListener('click', () => {
      const previous = shown;
      shown += libraryStep;
      storeLocation();
      drawLibrary();
      const links = $$('li > a, .lead h2 > a',el);
      (links[previous] || $('[data-more]',el) || input)?.focus({preventScroll:false});
    });
    hydrate(el);
  }
  if (input) {
    const updateQuery = () => {
      topState.query = input.value;
      shown = libraryStep;
      storeLocation();
      clear.hidden = !input.value;
      $$('[data-library-kind]').forEach(a => a.href = href(a.dataset.libraryKind));
      drawLibrary();
    };
    input.addEventListener('input', updateQuery);
    clear.addEventListener('click', () => { input.value=''; updateQuery(); input.focus(); });
    input.addEventListener('keydown', event => {
      if (event.key === 'Escape' && input.value) { event.preventDefault(); clear.click(); }
    });
    $('#library-search-form').addEventListener('submit', event => {
      event.preventDefault();
      $('#top-body li > a, #top-body .lead h2 > a')?.focus();
    });
  }
  const draw = (items, total) => {
    if (request !== topRequest || ctx.signal.aborted) return;
    const el = $('#top-body');
    if (!el) return;
    if (topState.kind === 'genres') {
      const sum = total || items.reduce((s, x) => s + (x.plays || 0), 0);
      const sample = items.slice(0, 24);
      const pending = sample.filter((a) => !cachedArtist(a.name));
      el.innerHTML = `<section class="panel"><div class="panel__head"><h2>Top genres & styles</h2><span class="label" id="top-genre-status">Checking ${sample.length} artists</span></div><p class="muted">Artist tags are weighted by your plays. The list appears when the scan is complete, so its rankings do not jump around.</p><div class="ms-progress" role="progressbar" aria-label="Checking genre tags" aria-valuenow="0" aria-valuemin="0" aria-valuemax="100"><i></i></div><div id="top-genre-list"></div></section>`;
      (async () => {
        let done = sample.length - pending.length;
        const update = () => {
          if (request !== topRequest || ctx.signal.aborted || !el.isConnected) return;
          const value = sample.length ? Math.round(done / sample.length * 100) : 100;
          $('#top-genre-status', el).textContent = `${done} of ${sample.length} artists checked`;
          const bar = $('.ms-progress', el); bar.setAttribute('aria-valuenow', String(value)); $('i', bar).style.width = `${value}%`;
        };
        update();
        for (const artist of pending) {
          if (request !== topRequest || ctx.signal.aborted) return;
          await artistInfo(artist.name);
          done++; update();
        }
        if (request !== topRequest || ctx.signal.aborted || !el.isConnected) return;
        const g = genres(sample, () => {});
        $('#top-genre-list', el).innerHTML = `<p class="faint" style="font-size:13px;margin-bottom:14px">Tags cover ${sum ? (g.covered / sum * 100).toFixed(1) : '0.0'}% of ${archive ? 'plays in this period' : 'plays represented by these artists'}.</p>${genresHTML(g, sum)}`;
      })();
      return;
    }
    rankedItems = items; periodTotal = total;
    searchIndex = librarySearchIndex(items);
    drawLibrary();
  };
  const fetchKind = topState.kind === 'genres' ? 'artists' : topState.kind;
  const fail = (message) => {
    if (request !== topRequest || ctx.signal.aborted) return;
    const el = $('#top-body');
    if (!el) return;
    el.innerHTML = `<div class="panel"><p class="empty">${esc(message)}</p><button type="button" class="btn btn--line btn--sm" data-top-retry>Try again</button></div>`;
    $('[data-top-retry]', el).addEventListener('click', () => top(ctx));
  };

  if (archive) {
    const end = A.to + 1;
    const range = topState.period === 'custom' ? [custom[0], nextDay(custom[1])] : {
      '4w': [end - 28 * DAY, end], '6m': [end - 182 * DAY, end], '12m': [end - 365 * DAY, end], all: [-Infinity, Infinity],
    }[topState.period] || (() => { const y = Number(topState.period.slice(1)); return [new Date(y, 0, 1).getTime(), new Date(y + 1, 0, 1).getTime()]; })();
    const from = range[0] === -Infinity ? 0 : lowerBound(A.rows, range[0]);
    const to = range[1] === Infinity ? A.rows.length : lowerBound(A.rows, range[1]);
    const metric = topState.kind === 'genres' ? 'plays' : topState.metric;
    draw(topIn(A, fetchKind, range[0], range[1], topState.kind === 'genres' ? 60 : Infinity, metric), metric === 'plays' ? to - from : 0);
  } else {
    src.top(ctx.name, topState.period, fetchKind, ctx.signal, topState.kind === 'genres' ? 60 : 100).then((items) => {
      if (request !== topRequest || ctx.signal.aborted) return;
      if (items) draw(items);
      else fail(source === 'listenbrainz' ? 'ListenBrainz has not calculated top lists for this profile yet. Try again tomorrow.' : 'No top list is available right now.');
    }).catch((e) => { if (e.name !== 'AbortError') fail(e.message || 'Could not load the top list.'); });
  }
}

function moreResults(shown,count) {
  return shown < count ? `<div class="more"><button type="button" class="btn btn--line btn--sm" data-more>Show ${Math.min(libraryStep,count-shown)} more</button></div>` : '';
}

function libraryMatchList(matches, kind, shown, links) {
  return `<ol class="library-match-list" aria-label="Matching ${kind==='tracks'?'songs':'artists'}">${matches.slice(0,shown).map(({item,rank})=>{
    const url = links.rank?.(item,kind);
    const cover = kind === 'artists' ? sleeve(item.name,item.name,{img:item.image,kind:'artist',size:48,round:true}) : trackSleeve(item,{img:item.image,size:48});
    const text = `<span class="library-result-rank" aria-label="Rank ${rank}">#${num(rank)}</span>${cover}<span class="library-result-name"><b>${esc(item.name)}</b>${item.artist?`<small>${esc(item.artist)}</small>`:''}</span>${item.plays!=null?`<small>${num(item.plays)} ${item.unit==='min'?'min':item.plays===1?'play':'plays'}</small>`:''}`;
    return `<li>${url?`<a href="${url}">${text}</a>`:`<div>${text}</div>`}</li>`;
  }).join('')}</ol>${moreResults(shown,matches.length)}`;
}

export function albumGrid(items, link, limit = 24, total = items.length) {
  const visible = items.slice(0,limit);
  return `<ol class="library-albums" aria-label="Albums in ranked order">${visible.map((album,i) => {
    const url = link?.(album,'albums');
    const cover = sleeve(album.name,album.artist,{kind:'album',img:album.image,size:260,priority:i===0});
    const metric = album.plays == null ? '' : `<small>${num(album.plays)} ${album.unit==='min'?'min':album.plays===1?'play':'plays'}</small>`;
    const caption = `<div class="library-caption"><span class="library-rank">${String(album.libraryRank ?? i+1).padStart(2,'0')}</span><div><b>${esc(album.name)}</b><span>${esc(album.artist)}</span>${metric}</div></div>`;
    return `<li>${url ? `<a href="${url}">${cover}${caption}</a>` : `${cover}${caption}`}</li>`;
  }).join('')}</ol>${moreResults(limit,total)}`;
}

function topBody(items, kind, periodLabel, total, L = {}, limit = libraryStep) {
  if (!items?.length) return '<div class="panel"><p class="empty">Nothing played in this period.</p></div>';
  if (kind === 'albums') return albumGrid(items, L.rank, limit);
  const [first, ...restAll] = items;
  const rest = restAll.slice(0, limit-1);
  const noun = { artists: 'artist', tracks: 'song', albums: 'album' }[kind];
  const unit = first.unit === 'min' ? 'minutes' : 'plays';
  return `<div class="grid">
    <section class="panel panel--flush c-12"><div class="lead">
      ${kind === 'artists' ? sleeve(first.name, first.name, { img: first.image, size: 150, round: true, kind: 'artist' }) : kind === 'albums' ? sleeve(first.name, first.artist, { img: first.image, size: 150, kind: 'album' }) : trackSleeve({ name: first.name, artist: first.artist, album: first.album }, { img: first.image, size: 150 })}
      <div><span class="lead__n">Top ${noun} · ${esc(periodLabel)}</span><h2>${L.rank?.(first, kind) ? `<a href="${L.rank(first, kind)}" style="text-decoration:none">${esc(first.name)}</a>` : esc(first.name)}</h2><p>${first.artist ? `${esc(first.artist)}${first.plays != null ? ' · ' : ''}` : ''}${first.plays != null ? `${num(first.plays)} ${unit}` : ''}</p></div>
      ${total && first.plays ? `<div class="lead__share"><b>${((first.plays / total) * 100).toFixed(1)}%</b><span>of your ${num(total)} plays in this period</span></div>` : ''}
    </div></section>
    ${rest.length ? `<section class="panel c-12">${rankList(rest, { kind, start: 1, max: first.plays || undefined, link: L.rank })}
      ${moreResults(limit,items.length)}</section>` : ''}
  </div>`;
}

/* ---------- Timeline ---------- */
function needArchive(ctx, what) {
  $('#tab').innerHTML = archiveNeededHTML(ctx, what);
  bindCommon(ctx);
}

export function archiveNeededHTML(ctx, what) {
  if (ctx.archive?.export?.rows?.length || ctx.archive?.live?.rows?.length) return `${banner(ctx)}<section class="panel"><h2>No plays match your counting settings</h2><p class="muted" style="margin-top:10px">Your original history is saved. Restore excluded listening or change the minimum play length to see your ${what === 'patterns' ? 'charts' : what === 'evolution' ? 'taste changes' : what === 'discover' ? 'recommendations' : what}.</p><a class="btn btn--line btn--sm" style="margin-top:16px" href="${hrefFor(ctx.pid,'data')}">Review counting settings ↗</a></section>`;
  const empty = ctx.source === 'lastfm' && !ctx.p.user.playcount;
  const preparing = ctx.source === 'lastfm' && !empty;
  const copy = (empty ? {
    timeline: ['Your timeline starts with your first song', 'Connect Spotify in Last.fm, then listen. Your months and eras will take shape as your record grows.'],
    discover: ['Discovery starts with your first song', 'Connect Spotify in Last.fm, then listen. Sleeve will use your record and your ratings to find new artists and albums.'],
    evolution: ['Your taste changes from the first song', 'Connect Spotify in Last.fm, then listen. Once you have history, Sleeve can compare your recent chapters.'],
    patterns: ['Your deeper charts start with the first song', 'Connect Spotify in Last.fm, then listen. Activity, discovery and genre charts will grow with your record.'],
    insights: ['Insights grow from your listening', 'Connect Spotify in Last.fm, then listen. Sleeve will find patterns as more plays arrive.'],
    clock: ['Your listening clock starts with your first song', 'Connect Spotify in Last.fm, then listen. Sleeve will map when you play music.'],
  } : preparing ? {
    timeline: ['Your timeline is being prepared', 'Sleeve is reading your Last.fm history in the background. You can explore while it works.'],
    discover: ['Your recommendations are being prepared', 'Sleeve is reading your Last.fm history to understand what you already know.'],
    evolution: ['Your taste evolution is being prepared', 'Sleeve is reading your Last.fm history so it can compare your recent listening with earlier periods.'],
    patterns: ['Your deeper charts are being prepared', 'Sleeve is reading your Last.fm history to build month-by-month activity and discovery charts.'],
    insights: ['Your insights are being prepared', 'Sleeve is reading your Last.fm history to find patterns across your record.'],
    clock: ['Your listening clock is being prepared', 'Sleeve is reading your Last.fm history to map when you listen.'],
  } : {
    timeline: ['Your timeline needs your full history', 'Import it once and Sleeve lays out every month you have listened, finds your eras, and sums up each year.'],
    discover: ['Discovery needs your listening history', 'Import your plays so Sleeve can find new artists and albums connected to your taste.'],
    evolution: ['Taste evolution needs your listening history', 'Sleeve compares equal periods to find discoveries, rising artists, fading favorites and comebacks.'],
    patterns: ['Deeper charts need your listening history', 'Import your plays to see month-by-month activity, discovery, breadth and genres.'],
    insights: ['Insights need your full history', 'Import it once and Sleeve looks for obsessions, comebacks, streaks, late nights and more.'],
    clock: ['Your listening clock needs your full history', 'Import it once and Sleeve maps when you listen, hour by hour, across the week.'],
  })[what];
  return `${banner(ctx)}<div class="grid">
    <div class="c-12 subhead" style="margin-top:0"><div><h2>${copy[0]}</h2><p class="muted" style="margin-top:6px">${copy[1]} <a href="${hrefFor('demo', what)}">See it on the demo profile</a>.</p></div></div>
    ${empty ? firstPlayCTA() : importCTA(ctx)}
  </div>`;
}

function timelineTab(ctx) {
  const { A } = ctx;
  if (!A) return needArchive(ctx, 'timeline');
  let sel = overviewPick >= 0 && overviewPick < A.months.length ? overviewPick : A.months.length - 1;
  overviewPick = -1;
  while (sel > 0 && !A.months[sel].n) sel--;
  $('#tab').innerHTML = `${banner(ctx)}
    <section class="panel">
      <div class="panel__head"><h2>Month by month</h2><span class="label">${monthYear(A.from)} to ${monthYear(A.to)} · pick a bar or use the month controls</span></div>
      <div id="tl">${timeline(A, { height: 240, selected: sel })}</div>
      <div id="month"></div>
    </section>
    ${A.eras.length ? `<div class="subhead"><div><h2>Your eras</h2><p class="muted">Stretches of at least two months when one artist led your listening.</p></div></div>
    <div class="eras">${A.eras.map((e) => {
      const total = A.months.slice(e.start, e.end + 1).reduce((s, m) => s + m.n, 0);
      return `<a class="era" data-artist="${esc(e.artist)}" href="${ctx.L.artist(e.artist)}" style="--era:var(--c${e.color})"><span class="label">${monthYear(e.from)} to ${monthYear(e.to)} · ${e.months} months</span><h3>The ${esc(e.artist)} era</h3><p>${num(e.plays)} of your ${num(total)} plays in that stretch.</p></a>`;
    }).join('')}</div>` : ''}
    <div class="subhead"><div><h2>Year by year</h2></div></div>
    <div class="years">${[...A.years].reverse().map((y) => `
      <a class="year" href="${ctx.L.year(y.y)}">
        <div class="year__y"><h3>${y.y}</h3><span class="mono faint" style="font-size:12.5px">${num(y.n)} plays</span></div>
        <dl>
          <div><dt>Top artist</dt><dd>${esc(y.topArtist)}</dd></div>
          <div><dt>Top song</dt><dd>${esc(y.topTrack?.[0] || '')}</dd></div>
          <div><dt>New artists</dt><dd>${num(y.newArtists)}</dd></div>
        </dl>
      </a>`).join('')}</div>`;
  const pick = (i) => {
    sel = i;
    $$('.tl__bar').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.i) === i)));
    $('#month').innerHTML = monthHTML(A, i, ctx.L);
    $$('[data-month-step]', $('#month')).forEach((button) => button.addEventListener('click', () => {
      const next = sel + Number(button.dataset.monthStep);
      if (next < 0 || next >= A.months.length) return;
      pick(next);
      $(`.tl__bar[data-i="${next}"]`, $('#tl'))?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'nearest', inline: 'center' });
      $('#month h3')?.focus();
    }));
    hydrate($('#month'));
  };
  bindTimeline($('#tl'), A, pick);
  pick(sel);
  if (ctx.source !== 'spotify') nameEras(ctx);
}

function evolutionTab(ctx) {
  if (!ctx.A) return needArchive(ctx, 'evolution');
  evolutionView(ctx, banner(ctx));
}

function discoverTab(ctx) {
  if (!ctx.A) return needArchive(ctx, 'discover');
  discoverView(ctx, banner(ctx));
}

function patternsTab(ctx) {
  if (!ctx.A) return needArchive(ctx, 'patterns');
  patternsView(ctx, banner(ctx));
}

function monthHTML(A, i, L = {}) {
  const d = monthDetail(A, i);
  const s = monthStory(A, i), m = d.month;
  const comparisons = [s.previous && { label: 'Previous month', value: s.previous.n, name: longMonth(s.previous.start) }, { label: 'Selected month', value: m.n, name: longMonth(m.start) }, s.yearAgo && { label: 'A year earlier', value: s.yearAgo.n, name: longMonth(s.yearAgo.start) }].filter(Boolean);
  const max = Math.max(1, ...comparisons.map((c) => c.value));
  const headline = m.n ? `${m.topArtist} led with ${num(m.topN)} of ${num(m.n)} plays.` : 'No plays were recorded in this month.';
  return `<section class="month-record" aria-label="${longMonth(m.start)} listening detail">
    <div class="month-record__head"><div><span class="label">MONTH ${i + 1} / ${A.months.length}${s.current ? ' · STILL IN PROGRESS' : ''}</span><h3 tabindex="-1">${longMonth(m.start)}</h3><p>${esc(headline)}${m.n && s.newArtists ? ` You first heard ${num(s.newArtists)} ${s.newArtists === 1 ? 'artist' : 'artists'} in this record that month.` : ''}</p></div><div class="month-record__nav"><button type="button" class="btn btn--line btn--sm" data-month-step="-1" aria-label="Previous month"${i === 0 ? ' disabled' : ''}>← Previous</button><button type="button" class="btn btn--line btn--sm" data-month-step="1" aria-label="Next month"${i === A.months.length - 1 ? ' disabled' : ''}>Next →</button></div></div>
    <div class="month-record__facts"><div><b>${num(m.n)}</b><span>plays</span></div><div><b>${num(s.activeDays)}</b><span>days with music</span></div><div><b>${num(s.newArtists)}</b><span>artists first heard</span></div><div><b>${m.n ? Math.round(m.topN / m.n * 100) : 0}%</b><span>led by the top artist</span></div></div>
    <div class="month-record__compare"><div><span class="label">PUT IT IN CONTEXT</span><p>${s.current ? 'This month is still in progress. Compare its totals with that in mind.' : 'Full calendar months, compared using recorded plays.'}</p></div><div class="month-record__bars">${comparisons.map((c) => `<div class="month-record__bar"><span>${c.label}<small>${c.name}</small></span><i aria-hidden="true"><b style="width:${Math.max(c.value ? 3 : 0, Math.round(c.value / max * 100))}%"></b></i><strong>${num(c.value)}</strong></div>`).join('')}</div></div>
    ${m.n ? `<div class="month-record__lists"><div><span class="label">ARTISTS THAT MONTH</span>${rankList(d.artists, { size: 32, link: L.rank })}</div><div><span class="label">SONGS THAT MONTH</span>${rankList(d.tracks, { kind: 'tracks', size: 32, link: L.rank })}</div></div>` : ''}
  </section>`;
}

/* ---------- Insights ---------- */
function insightsTab(ctx) {
  const { A } = ctx;
  if (!A) return needArchive(ctx, 'insights');
  const firstYear = A.years[0]?.y, lastYear = A.years.at(-1)?.y;
  $('#tab').innerHTML = `${banner(ctx)}
    <div class="insights-page">
      <header class="report-head report-head--compact"><div><h2>Inside your listening</h2><span class="label">${firstYear}${firstYear !== lastYear ? `—${lastYear}` : ''} / ${num(A.plays)} RECORDED PLAYS</span></div><nav class="report-nav" aria-label="Jump through this report"><button type="button" data-insights-jump="ask">Ask a question ↗</button><button type="button" data-insights-jump="mainstream">Audience reach ↗</button><button type="button" data-insights-jump="findings">All findings ↗</button></nav></header>
      ${ctx.prepared?.dossier?.notes && store.get('liner.ai')!=='off' ? `<section class="prepared-commentary" aria-label="Prepared liner notes"><span class="label">${ctx.source==='demo'?'Example AI interpretation':'AI interpretation · prepared for you'}</span><p>${esc(ctx.prepared.dossier.notes)}</p><small>A reading of your measured listening. Check the supporting findings below.</small></section>` : ''}
      ${listeningRead(ctx)}
      <div class="insights-page__section"><span class="label">AUDIENCE REACH</span><p>Where your most-played artists sit in Last.fm's global audience counts.</p></div>
      ${mainstreamPanel()}
      ${askPanel(A)}
      <div class="insights-page__section" id="findings"><span class="label">THE REST OF THE RECORD</span><h2>${A.insights.length} more details</h2><p>Counting ${A.minMs ? 'songs played for 30 seconds or more' : 'every recorded play, however short'}. <a href="${hrefFor(ctx.pid, 'data')}">Change this setting</a>.</p></div>
      ${milestonesPanel(A, ctx.L)}
      <details class="record-details"><summary>Browse all ${A.insights.length} counted findings <span>＋</span></summary><div class="insights insights-page__findings">${A.insights.map((x) => insightCard(x, false)).join('')}</div></details>
    </div>`;
  bindAsk(ctx);
  bindMainstream(A, ctx.L);
  $$('[data-insights-jump]', $('#tab')).forEach((button) => button.addEventListener('click', () => {
    const target=$(`#${button.dataset.insightsJump}`);
    if (!target) return;
    target.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
    const heading=$('h2,h3',target);
    if (heading) { heading.tabIndex=-1; heading.focus({preventScroll:true}); }
  }));
}

/* ---------- Clock ---------- */
function clock(ctx) {
  if (!ctx.A) return needArchive(ctx, 'clock');
  const root = $('#tab');
  root.innerHTML = banner(ctx) + clockPage(ctx);
  bindClock(root,ctx);
}

/* ---------- Data ---------- */
function data(ctx) {
  const { pid, source, p, archive, name } = ctx;
  const src = SOURCES[source];
  const ex = archive.export, lv = archive.live;
  const rows = [];
  if (src) {
    rows.push(`<div class="source-row">
      <span class="source-row__icon">${source === 'spotify' ? icon.spotify : LABEL[source][0]}</span>
      <div><h3>${src.label}${p.simulated ? ' <span class="chip chip--warn">Simulated</span>' : ''}</h3>${source === 'spotify' ? '<p>Signed in with your own Spotify app. Live now playing, last 50 plays and top lists.</p>' : healthLine(health(p.recent, p.hidden), `#/connect/${source}/2`)}</div>
      <div class="source-row__act">${p.user.url ? `<a class="btn btn--line btn--sm" href="${esc(p.user.url)}" target="_blank" rel="noopener">Open profile ${icon.out}</a>` : ''}</div>
    </div>`);
  }
  if (src?.importAll) {
    rows.push(`<div class="source-row">
      <span class="source-row__icon">${icon.refresh}</span>
      <div><h3>Imported history</h3><p>${lv ? `${num(lv.rows.length)} plays, ${monthYear(lv.from)} to ${monthYear(lv.to)}. Last synced ${ago(lv.synced)}.` : source === 'lastfm' ? 'Preparing your full Last.fm history automatically. Progress appears above.' : `Not imported yet. Import your whole ${src.label} history to unlock the timeline, insights and clock.`}</p></div>
      <div class="source-row__act">${lv ? `<button type="button" class="btn btn--line btn--sm" data-sync>Fetch new plays</button><button type="button" class="btn btn--line btn--sm" data-remove="live">Remove</button>` : source === 'lastfm' ? '' : '<button type="button" class="btn btn--ink btn--sm" data-sync>Import</button>'}</div>
    </div>`);
  }
  if (source === 'spotify' && lv) {
    rows.push(`<div class="source-row"><span class="source-row__icon">${icon.refresh}</span><div><h3>Saved plays</h3><p>${num(lv.rows.length)} plays kept from Spotify's recent list since ${monthYear(lv.from)}.</p></div><div class="source-row__act"><button type="button" class="btn btn--line btn--sm" data-remove="live">Remove</button></div></div>`);
  }
  rows.push(`<div class="source-row">
    <span class="source-row__icon">${icon.upload}</span>
    <div><h3>${ex?.kind === 'listenbrainz' ? 'ListenBrainz export' : 'Spotify export'}</h3><p>${ex ? `${ex.sample ? 'Sample data. ' : ''}${{ listenbrainz: 'ListenBrainz export file', basic: 'Spotify account data, about one year' }[ex.kind] || 'Extended streaming history'}: ${num(ex.rows.length)} plays, ${monthYear(ex.from)} to ${monthYear(ex.to)}.${ex.kind === 'basic' ? ' For every play since you joined, request the extended version.' : ''}` : 'Not added. It has exact listening time and skips for every play since you made your account.'}</p></div>
    <div class="source-row__act">${ex && !ex.sample ? '<button type="button" class="btn btn--line btn--sm" data-remove="export">Remove</button>' : ''}<a class="btn btn--line btn--sm" href="#/connect/file">How to get a file</a></div>
  </div>`);

  $('#tab').innerHTML = `${banner(ctx)}
    <div class="grid">
      <section class="panel c-12"><div class="panel__head"><h2>Where your data comes from</h2>${archive.export && archive.live ? '<span class="label">Matching plays use export details. Other plays stay in your record.</span>' : ''}</div><div>${rows.join('')}</div>${ctx.source !== 'demo' ? dropzone({ title: 'Drop a Spotify export', sub: 'Adds it to this profile. Read on your device, never uploaded.' }) : ''}
      </section>
      <section class="panel c-6">
        <div class="panel__head"><h2>What counts as a play</h2></div>
        <div class="seg" role="radiogroup" aria-label="What counts as a play"><button type="button" role="radio" data-min="0" aria-checked="${state.minMs === 0}">Any length</button><button type="button" role="radio" data-min="30000" aria-checked="${state.minMs === 30000}">30 seconds or more</button></div>
        <p class="muted" style="font-size:14.5px">Spotify counts a stream once you've listened for 30 seconds, and that's Sleeve's default. This only changes plays where the listening time is known, which means your Spotify export. Last.fm and ListenBrainz only log songs you mostly finished.</p>
        ${ctx.A?.short ? `<p class="faint" style="font-size:14px">${num(ctx.A.short)} plays are shorter than 30 seconds.</p>` : ''}
      </section>
      ${exclusionPanelHTML(ctx)}
      ${ctx.A ? audioPanelHTML(ctx) : ''}
      <section class="panel c-6">
        <div class="panel__head"><h2>Stored in this browser</h2></div>
        <p class="muted" style="font-size:14.5px">Your listening archive stays in this browser. Sleeve requests live data from ${source === 'spotify' ? 'Spotify' : src ? src.label : 'its music sources'} and artwork or artist tags from public music services. When AI writing is on, a short summary of your stats is sent to Sleeve's writer; raw plays are not sent. You can turn AI off in Settings.</p>
        ${ctx.prepared ? `<div class="prep-summary"><span class="label">PREPARED ${fullDate(ctx.prepared.at)}</span><p>${ctx.prepared.evidence.length} calculated findings${ctx.prepared.dossier?`, ${Object.keys(ctx.prepared.dossier.observations).length} written observations`:''}. Saved for this listening record.</p>${ctx.prepared.errors.map(e=>`<small>${esc(e)}</small>`).join('')}</div>` : '<p class="faint" style="font-size:12px">Preparing your personal report in the background.</p>'}
        <div class="flow__actions" id="danger">
          ${ctx.A ? '<button type="button" class="btn btn--line btn--sm" data-prepare>Prepare fresh notes & recommendations</button>' : ''}
          ${ctx.source !== 'demo' ? '<button type="button" class="btn btn--line btn--sm" data-forget>Remove this profile</button>' : ''}
          <button type="button" class="btn btn--line btn--sm" data-wipe>Clear everything</button>
        </div>
      </section>
    </div>`;

  bindDrops($('#tab'), handleFiles);
  bindExclusions(ctx);
  if (ctx.A) bindAudioPanel(ctx);
  $('[data-prepare]')?.addEventListener('click',()=>{startPreparation(ctx,{fresh:true});preparationSetup(ctx);});
  $$('[data-min]').forEach((b) => b.addEventListener('click', () => { setMinMs(Number(b.dataset.min)); toast(Number(b.dataset.min) ? 'Counting plays of 30 seconds or more.' : 'Counting every play.'); rerender(); }));
  $$('[data-remove]').forEach((b) => b.addEventListener('click', async () => {
    await updateArchive(pid, current => ({ ...current, [b.dataset.remove]: null }));
    toast('Removed.');
    rerender();
  }));
  $('[data-sync]')?.addEventListener('click', () => startSync(pid, source, name));
  confirmButton($('[data-forget]'), 'Remove this profile? Tap again', async () => {
    await cancelSync(pid);
    await clearArchive(pid);
    profiles.forget(pid);
    if (source === 'spotify') spotify.disconnect();
    toast('Profile removed from this browser.');
    go('#/');
  });
  confirmButton($('[data-wipe]'), 'Clear everything? Tap again', async () => {
    await cancelAllSync();
    const { cancelAllPreparation } = await import('../preparation.js');
    await cancelAllPreparation();
    await cancelAllAudioAudits();
    clearMetadata();
    await idb.clear();
    Object.keys(localStorage).filter((k) => k.startsWith('liner.')).forEach((k) => store.set(k, null));
    toast('Everything Sleeve stored in this browser is gone.');
    setTimeout(() => location.assign(location.pathname), 600);
  });
}

// Two-step buttons instead of confirm() dialogs.
function confirmButton(btn, prompt, action) {
  if (!btn) return;
  const original = btn.textContent;
  let armed = false, t = 0;
  btn.addEventListener('click', () => {
    if (armed) { clearTimeout(t); action(); return; }
    armed = true;
    btn.textContent = prompt;
    btn.style.color = 'var(--bad)';
    t = setTimeout(() => { armed = false; btn.textContent = original; btn.style.color = ''; }, 4000);
  });
}

/* ---------- Artist, song and year pages ---------- */
function detail(ctx) {
  const { A, tab, args } = ctx;
  if (!A) return needArchive(ctx, 'timeline');
  let html;
  if (tab === 'artist') html = artistPage(ctx, args[0] || '');
  else if (tab === 'song') html = songPage(ctx, args[0] || '', args[1] || '');
  else html = yearPage(ctx, Number(args[0]) || A.years[A.years.length - 1].y);
  $('#tab').innerHTML = `${banner(ctx)}${html}`;
  bindDetailExclusions(ctx);
  if (tab === 'year') {
    bindYear(ctx);
    if (ctx.source !== 'spotify') {
      $('.recap')?.insertAdjacentHTML('afterend', yearNotes());
      bindYearNotes(ctx, ctx.yearCard?.y);
    }
  }
}

/* ---------- The header takes the colour of your top artist ---------- */
function historyTab(ctx) {
  if (!ctx.A) return needArchive(ctx, 'timeline');
  $('#tab').innerHTML = banner(ctx) + renderHistory(ctx, ctx.args);
  bindHistory(ctx);
}

function albumTab(ctx) {
  if (!ctx.A) return needArchive(ctx, 'timeline');
  $('#tab').innerHTML = banner(ctx) + renderAlbum(ctx, ctx.args);
}

async function paintHeader({ A, p }) {
  const head = $('#phead');
  if (!head) return;
  const lead = A?.artists[0]?.name || p.recent?.[0]?.artist;
  const albums = A ? A.albums.slice(0, 4) : [];
  const firstAlbum = albums[0];
  const url = firstAlbum ? await art('album', firstAlbum.album, firstAlbum.artist) : lead ? await art('artist', lead) : '';
  const pal = await palette(url);
  if (pal && document.body.contains(head)) paint(head, pal);
}
