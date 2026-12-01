import { $, esc, icon } from '../ui.js';
import { view, go, hrefFor, pidFor, profiles, SOURCES } from '../core.js';
import { mountLookup } from './connect.js';
import { dropzone, bindDrops } from '../components.js';
import { handleFiles } from '../actions.js';

const sourceTitles = { file: 'Import from Spotify', lastfm: 'Connect Last.fm', none: 'Start a listening history' };

function lastfmForm(panel) {
  panel.innerHTML = `<div id="lastfm-availability" role="status"></div><div id="start-lookup"></div>
    <p class="source-footnote" id="lookup-hint">Recent plays appear first. Older scrobbles load in the background.</p>`;
  const lookup = $('#start-lookup', panel);
  const input = mountLookup(lookup, { source: 'lastfm', id: 'start-lastfm', label: 'Public Last.fm username',
    cta: 'Open my history', onConfirm: result => go(hrefFor(pidFor('lastfm', result.user.name))) });
  const availability = $('#lastfm-availability', panel);
  SOURCES.lastfm.checkConnection().then(state => {
    if (!availability.isConnected || !['unconfigured', 'pro-required'].includes(state)) return;
    const reason = state === 'pro-required'
      ? 'Last.fm requires the owner of this site’s API key to have an active Pro subscription.'
      : 'This installation needs a Last.fm API key.';
    availability.innerHTML = `<div class="source-notice"><h2>Last.fm imports are paused</h2>
      <p>${reason}</p><a href="#/start/file">Use a Spotify file</a><a href="#/demo/history">Open the sample</a>
      <details><summary>Use your own Last.fm key</summary><p>If you have a working key, add it in <a href="#/settings">Settings</a>.</p></details></div>`;
    if (!input.value && document.activeElement !== input) lookup.hidden = true;
    $('#lookup-hint', panel).hidden = true;
  });
}

export function renderStart(choice = '') {
  const root = view();
  const active = Object.hasOwn(sourceTitles, choice) ? choice : '';
  const saved = profiles.list().filter(record => record.pid !== 'demo');
  root.innerHTML = `<div class="wrap source-page">
    <a class="source-back" href="${active ? '#/start' : '#/'}">${icon.back} ${active ? 'All sources' : 'Home'}</a>
    <h1>${sourceTitles[active] || 'Open your history'}</h1>
    <div id="start-panel" class="source-body"></div>
    <p class="source-privacy">Your plays are stored in this browser. <a href="#/privacy">Privacy</a> · <a href="#/settings">Settings</a></p>
  </div>`;
  const panel = $('#start-panel', root);
  if (active === 'lastfm') return lastfmForm(panel);
  if (active === 'file') {
    panel.innerHTML = `<p>Choose the original ZIP from Spotify, or the JSON history files inside it.</p>
      ${dropzone({ big: true, title: 'Choose a history file', sub: 'Or drop a ZIP or JSON file here.' })}
      <p class="source-footnote"><a href="#/connect/file">Request a copy from Spotify</a></p>`;
    bindDrops(panel, handleFiles);
    return;
  }
  if (active === 'none') {
    panel.innerHTML = `<p>Last.fm can record the music you play from today onward.</p>
      <ol class="source-instructions"><li>Create a free Last.fm account and enable Spotify Scrobbling in its Applications settings.</li>
      <li>Play a song, then open Sleeve with your Last.fm username.</li></ol>
      <a class="btn btn--ink" href="#/connect/lastfm">Set up Last.fm ${icon.arrow}</a>
      <p class="source-footnote">For earlier listening, <a href="#/connect/file">request your Spotify history</a>.</p>`;
    return;
  }
  panel.innerHTML = `${saved.length ? `<div class="source-saved"><h2>Saved on this device</h2>${saved.map(record =>
    `<a href="${hrefFor(record.pid)}">${esc(record.display || 'My listening history')} ${icon.arrow}</a>`).join('')}</div>` : ''}
    <p>Choose where your plays come from.</p>
    <div class="source-options"><a href="#/start/file"><span><strong>Spotify history file</strong><small>Import a ZIP or JSON export.</small></span>${icon.arrow}</a>
      <a href="#/start/lastfm"><span><strong>Last.fm</strong><small id="source-lastfm-description">Use your public username.</small></span>${icon.arrow}</a></div>
    <div class="source-alternatives"><a href="#/start/none">Start tracking from today</a><a href="#/demo/history">Browse the sample</a></div>
    <details class="source-help"><summary>Other connections</summary><p>If you have a Spotify developer app, <a href="#/connect/spotify">connect it here</a>. For stats.fm, use the original Spotify ZIP you uploaded there.</p></details>`;
  const lastfm = $('#source-lastfm-description', panel);
  SOURCES.lastfm.checkConnection().then(state => {
    if (lastfm.isConnected && ['unconfigured', 'pro-required'].includes(state)) lastfm.textContent = 'Live imports are currently paused.';
  });
}
