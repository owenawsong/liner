import { $, esc, icon } from '../ui.js';
import { view, go, hrefFor, pidFor, profiles, SOURCES } from '../core.js';
import { mountLookup } from './connect.js';
import { dropzone, bindDrops } from '../components.js';
import { handleFiles } from '../actions.js';

export function renderStart(choice='') {
  if(!['','lastfm','none','file'].includes(choice))choice='lastfm';
  const active=choice||'lastfm',returning=profiles.list().filter(p=>p.pid!=='demo');
  view().innerHTML=`<div class="wrap welcome-start"><a class="welcome-start__back" href="#/">${icon.back} Sleeve</a>
    <header class="welcome-start__head"><h1>${active==='file'?'Import your Spotify history':active==='none'?'Start recording your plays':'Open your listening history'}</h1><p>${active==='file'?'Choose your Spotify listening history ZIP or JSON files.':active==='none'?'Last.fm can keep a listening history from today onward.':'Use a public Last.fm username or bring a Spotify history file.'}</p></header>
    ${returning.length?`<section class="welcome-start__saved" aria-label="Saved listening records"><span class="label">CONTINUE A SAVED RECORD</span>${returning.map(p=>`<a href="${hrefFor(p.pid)}">${esc(p.display)} ${icon.arrow}</a>`).join('')}</section>`:''}
    <nav class="welcome-start__sources" aria-label="Choose your listening source">${[['lastfm','Last.fm'],['file','Spotify history ZIP'],['none','Starting fresh']].map(([id,label])=>`<a href="#/start/${id}"${active===id?' aria-current="page"':''}>${label}</a>`).join('')}</nav>
    <section class="welcome-connect" id="start-panel"></section>
    <details class="welcome-advanced"><summary>Advanced connections & file help</summary><div><a href="#/connect/file">How to request a Spotify history file ↗</a><a href="#/connect/spotify">I have a Spotify developer app ↗</a><a href="#/settings">Settings ↗</a></div><p>Your original Spotify ZIP from a stats.fm import works too. Sleeve does not connect to your stats.fm account.</p></details></div>`;
  const panel=$('#start-panel');
  if(active==='lastfm') {
    panel.innerHTML=`<div id="lastfm-availability" role="status"></div><div id="start-lookup"></div><p class="setup-smallprint" id="lookup-hint">Recent plays open first. Older plays import in the background.</p><p class="welcome-connect__quiet">Your plays stay in this browser. Optional liner notes use a listening summary. <a href="#/settings">Writing settings</a> · <a href="#/privacy">Privacy</a></p>`;
    const lookup=$('#start-lookup',panel);
    const input=mountLookup(lookup,{source:'lastfm',id:'start-lastfm',cta:'Open my record',label:'Last.fm username',onConfirm:res=>go(hrefFor(pidFor('lastfm',res.user.name)))});
    const availability=$('#lastfm-availability',panel);
    SOURCES.lastfm.checkConnection().then(state=>{
      if (!availability.isConnected || !['unconfigured','pro-required'].includes(state)) return;
      const reason=state==='pro-required' ? 'Last.fm requires an active Pro subscription for the owner of this installation’s API key.' : 'This installation has no Last.fm read key.';
      availability.innerHTML=`<div class="setup-source-notice"><h2>Last.fm import is unavailable</h2><p>${reason} You can open a Spotify history file or explore a sample year now.</p><div><a class="btn btn--ink" href="#/start/file">Open a Spotify file ${icon.arrow}</a><a class="link" href="#/demo/history">Explore the sample</a></div><p><a href="#/settings">Last.fm key settings</a></p></div>`;
      if (!input.value && document.activeElement !== input) lookup.hidden=true;
      $('#lookup-hint',panel).hidden=true;
    });
  } else if(active==='file') {
    panel.innerHTML=`${dropzone({big:true,title:'Drop your history ZIP here',sub:'Or choose the file. Raw history stays on this device.'})}<p class="welcome-connect__quiet">Use the original file from Spotify, including one you uploaded to stats.fm. <a href="#/connect/file">Need to request it? ↗</a></p><a class="link" href="#/start/lastfm">Use a Last.fm username instead ${icon.arrow}</a>`;
    bindDrops(panel,handleFiles);
  } else {
    panel.innerHTML=`<h2>Connect Spotify to a listening log</h2><p class="welcome-new__limit">A new Last.fm account records <b>future plays</b>. It cannot recover your past Spotify listening automatically.</p><ol class="welcome-new__steps"><li><span>1</span><div><b>Make a free Last.fm account</b><p>Then enable Spotify Scrobbling in Last.fm's Applications settings.</p></div></li><li><span>2</span><div><b>Play a song, then come back</b><p>Enter the same Last.fm username here. Your own record grows as new songs are logged.</p></div></li></ol><a class="btn btn--ink" href="#/connect/lastfm">Set up Last.fm ${icon.arrow}</a><a class="welcome-new__return" href="#/start/lastfm">Already connected? Enter your username ↗</a><div class="welcome-new__past"><span class="label">YOUR PAST IS OPTIONAL</span><p>A Spotify history file can add earlier listening. Request it separately; Spotify needs time to prepare it.</p><a class="link" href="#/connect/file">How to request your history ↗</a></div>`;
  }
}
