import { $, esc, icon, store } from '../ui.js';
import { view, go, hrefFor, pidFor, profiles, SOURCES } from '../core.js';
import { mountLookup, lastfmPauseNotice } from './connect.js';
import { dropzone, bindDrops } from '../components.js';
import { handleFiles } from '../actions.js';

const sourceTitles = { library: 'Import saved music', file: 'Import Spotify listening history', lastfm: 'Connect Last.fm', none: 'Start a listening history' };

async function lastfmForm(panel) {
  panel.innerHTML = '<p role="status">Checking Last.fm access…</p><a href="#/start/library">Import saved Spotify music</a>';
  const state = await SOURCES.lastfm.checkConnection();
  if (!panel.isConnected) return;
  if (['unconfigured','pro-required'].includes(state)) { panel.innerHTML = lastfmPauseNotice(state); return; }
  panel.innerHTML = `<div id="start-lookup"></div>
    <p class="source-footnote">${state === 'ready' ? 'Recent plays appear first. Older scrobbles load in the background.' : 'Sleeve couldn’t verify the connection. Try your username or <a href="#/start/library">import saved Spotify music</a>.'}</p>`;
  const lookup = $('#start-lookup', panel);
  mountLookup(lookup, { source: 'lastfm', id: 'start-lastfm', label: 'Public Last.fm username',
    cta: 'Open my history', onConfirm: result => go(hrefFor(pidFor('lastfm', result.user.name))) });
}

export async function renderStart(choice = '') {
  const root = view();
  const active = Object.hasOwn(sourceTitles, choice) ? choice : '';
  const saved = profiles.list().filter(record => record.pid !== 'demo');
  const hasLibrary = store.get('liner.savedLibrary') === '1';
  root.innerHTML = `<div class="wrap source-page">
    <a class="source-back" href="${active ? '#/start' : '#/'}">${icon.back} ${active ? 'All sources' : 'Home'}</a>
    <h1>${sourceTitles[active] || 'Bring your music'}</h1>
    <div id="start-panel" class="source-body"></div>
    <p class="source-privacy">Your imports are stored in this browser. <a href="#/privacy">Privacy</a> · <a href="#/settings">Settings</a></p>
  </div>`;
  const panel = $('#start-panel', root);
  if (active === 'library') {
    const { mountSavedImport } = await import('./saved-library.js');
    if (panel.isConnected) mountSavedImport(panel);
    return;
  }
  if (active === 'lastfm') return lastfmForm(panel);
  if (active === 'file') {
    panel.innerHTML = `<p>Choose the original ZIP from Spotify, or the JSON history files inside it.</p>
      ${dropzone({ big: true, title: 'Choose a history file', sub: 'Or drop a ZIP or JSON file here.' })}
      <p class="source-footnote"><a href="#/connect/file">Request a copy from Spotify</a></p>`;
    bindDrops(panel, handleFiles);
    return;
  }
  if (active === 'none') {
    panel.innerHTML = '<p role="status">Checking Last.fm access…</p><a href="#/start/library">Import saved Spotify music</a>';
    const status = await SOURCES.lastfm.checkConnection();
    if (!panel.isConnected) return;
    const paused = ['unconfigured','pro-required'].includes(status);
    panel.innerHTML = `<p>Last.fm can record what you play on Spotify from today onward.</p>
      ${paused ? lastfmPauseNotice(status) : `<a class="btn btn--ink" href="#/connect/lastfm">Set up Last.fm ${icon.arrow}</a>`}
      ${paused ? '<p class="source-footnote">To start recording on Last.fm itself, <a href="https://www.last.fm/join" target="_blank" rel="noopener noreferrer">create an account</a> and enable Spotify Scrobbling in Applications.</p>' : ''}
      <p class="source-footnote">For earlier listening, <a href="#/connect/file">request your Spotify history</a>.</p>`;
    return;
  }
  panel.innerHTML = `${saved.length || hasLibrary ? `<div class="source-saved"><h2>Saved on this device</h2>${hasLibrary ? `<a href="#/library">Your saved music ${icon.arrow}</a>` : ''}${saved.map(record =>
    `<a href="${hrefFor(record.pid)}">${esc(record.display || 'My listening history')} ${icon.arrow}</a>`).join('')}</div>` : ''}
    <p>Start with the music you saved or the history of what you played.</p>
    <div class="source-options"><a href="#/start/library"><span><strong>Spotify saved music</strong><small>Open Liked Songs, saved albums or playlists from an Exportify CSV.</small></span>${icon.arrow}</a>
      <a href="#/start/file"><span><strong>Spotify listening history</strong><small>See your plays and listening time from Spotify’s ZIP or JSON.</small></span>${icon.arrow}</a>
      <a href="#/start/lastfm"><span><strong>Last.fm</strong><small id="source-lastfm-description">Use your public username.</small></span>${icon.arrow}</a></div>
    <div class="source-alternatives"><a href="#/start/none">Start tracking from today</a><a href="#/demo/history">Browse the sample</a></div>
    <details class="source-help"><summary>Other connections</summary><p>If you have a Spotify developer app, <a href="#/connect/spotify">connect it here</a>. For stats.fm, use the original Spotify ZIP you uploaded there.</p></details>`;
  const lastfm = $('#source-lastfm-description', panel);
  SOURCES.lastfm.checkConnection().then(state => {
    if (lastfm.isConnected && ['unconfigured', 'pro-required'].includes(state)) lastfm.textContent = 'Live imports are currently paused.';
  });
}
