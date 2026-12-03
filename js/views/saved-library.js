import { $, esc, icon, num, plural, sleeve, toast } from '../ui.js';
import { view, go } from '../core.js';
import { importSavedFiles, readSavedLibrary, savedSummary } from '../saved-library.js';

const printedDate = new Intl.DateTimeFormat('en', {day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
const displayDate = day => printedDate.format(new Date(day+'T12:00:00Z'));
const spotifyLink = item => /^[A-Za-z0-9]{22}$/.test(item.id) && ['album','track'].includes(item.kind) ? `https://open.spotify.com/${item.kind}/${item.id}` : '';
const cover = (item,size,priority = false) => sleeve(item.album || item.title,item.artists[0],{img:item.image,size,priority,kind:item.album || item.kind === 'album' ? 'album' : 'track'});
const fold = value => value.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase();

function mountSavedImport(panel) {
  panel.innerHTML = `<p>Got Liked Songs, saved albums or a playlist on Spotify? Exportify can turn them into a CSV you can open here.</p>
    <ol class="saved-instructions"><li><a href="https://exportify.app/" target="_blank" rel="noopener noreferrer">Open Exportify ↗</a> and sign in with Spotify.</li>
      <li>Export a playlist, Liked Songs or saved albums. If you export everything, unzip the download first.</li></ol>
    <label class="saved-filepick"><span><strong>Choose CSV files</strong><small>Or drop your files here</small></span>${icon.arrow}
      <input type="file" accept=".csv,text/csv" multiple aria-label="Choose Exportify CSV files"></label>
    <p class="saved-import-status" role="status" aria-live="polite"></p>
    <p class="source-footnote">The dates show when you added music. For play counts and listening time, <a href="#/start/file">import your listening history</a>.</p>`;
  const input = $('input',panel), status = $('[role="status"]',panel);
  input.addEventListener('change',async () => {
    if (!input.files.length || input.disabled) return;
    const files = [...input.files];
    input.disabled = true;
    status.textContent = 'Reading your saved music…';
    try {
      const {added,skipped} = await importSavedFiles(files);
      if (!panel.isConnected) return;
      const message = added ? `Added ${plural(added,'item')} to your saved music.` : 'Your saved music is up to date.';
      toast(message+(skipped ? ` Skipped ${plural(skipped,'incomplete row')}.` : ''));
      go('#/library');
    } catch (error) {
      if (panel.isConnected) status.textContent = error.message || 'The file could not be read. Try selecting it again.';
    } finally { input.value = ''; input.disabled = false; }
  });
}

function libraryRow(item) {
  const link = spotifyLink(item);
  const title = link ? `<a href="${link}" target="_blank" rel="noopener noreferrer">${esc(item.title)} <span aria-hidden="true">↗</span></a>` : `<strong>${esc(item.title)}</strong>`;
  return `<li>${cover(item,46)}<div>${title}<small>${esc(item.artists.join(', '))}${item.kind === 'album' ? ' · Album' : ''}</small></div>
    ${item.date ? `<time datetime="${esc(item.date)}">${displayDate(item.date)}</time>` : '<small class="saved-nodate">Date unknown</small>'}</li>`;
}

function spotlight(item) {
  if (!item) return '';
  const link = spotifyLink(item);
  return `<aside class="saved-spot">${cover(item,104,true)}<div><small>${item.date ? 'Earliest addition' : 'From your collection'}</small>
    <strong>${link ? `<a href="${link}" target="_blank" rel="noopener noreferrer">${esc(item.title)}</a>` : esc(item.title)}</strong>
    <p>${esc(item.artists.join(', '))}${item.date ? ` · ${displayDate(item.date)}` : ''}</p></div></aside>`;
}

function periodLink(key,label,count,active) {
  return `<a href="#/library${key ? '/'+key : ''}"${key === active ? ' aria-current="page"' : ''}>${esc(label)} <small>${num(count)}</small></a>`;
}

function yearChart(years,period) {
  if (!years.length) return '<p class="saved-dateless">These files don’t include an added date.</p>';
  const counts = new Map(years);
  const start = Number(years[0][0]), end = Number(years.at(-1)[0]);
  const bins = end-start <= 35 ? Array.from({length:end-start+1},(_,i)=>String(start+i)) : years.map(([year])=>year);
  const max = Math.max(...counts.values());
  return `<nav class="saved-bars" aria-label="Saved music by year" style="--years:${bins.length}">${bins.map(year=>{
    const count = counts.get(year) || 0;
    const contents = `<span class="saved-bar-track" aria-hidden="true"><i style="height:${100*count/max}%"></i></span><span>${year}</span><small>${num(count)}</small>`;
    return count ? `<a href="#/library/${year}" aria-label="${year}, ${plural(count,'saved item')}"${period === year ? ' aria-current="page"' : ''}>${contents}</a>`
      : `<span class="saved-zero" aria-label="${year}, no dated additions">${contents}</span>`;
  }).join('')}</nav>`;
}

async function renderSavedLibrary(args = []) {
  const root = view();
  root.innerHTML = '<article class="wrap saved-page"><p role="status">Opening your saved music…</p></article>';
  const page = root.firstElementChild;
  const data = await readSavedLibrary();
  if (!page.isConnected) return;
  const all = data?.items || [];
  if (!all.length) {
    page.innerHTML = `<header><h1>Your saved music</h1><p>Open an Exportify CSV to explore what you kept on Spotify and when you added it.</p>
      <a class="btn btn--ink" href="#/start/library">Import saved music ${icon.arrow}</a></header>`;
    return;
  }
  const allSummary = savedSummary(all);
  const period = args[0] || '';
  const dated = period === 'undated' ? all.filter(item => !item.date) : period ? all.filter(item => item.date.startsWith(period) && /^\d{4}$/.test(period)) : all;
  const sorted = [...dated].sort((a,b) => b.date.localeCompare(a.date) || a.title.localeCompare(b.title));
  const summary = period ? savedSummary(dated) : allSummary;
  const first = dated.reduce((best,item) => item.date && (!best || item.date < best.date) ? item : best,null) || dated[0];
  const artistLimits = summary.artists.slice(0,5);
  page.innerHTML = `<a class="source-back" href="#/start">${icon.back} All sources</a>
    <header class="saved-mast"><div><h1>Your saved music</h1>
    <p>${[allSummary.tracks && plural(allSummary.tracks,'saved track'), allSummary.albums && plural(allSummary.albums,'saved album')].filter(Boolean).join(' and ')} from ${plural(allSummary.artists.length,'artist')}.</p>
    <a class="saved-add" href="#/start/library">Add CSV files ${icon.arrow}</a></div>${spotlight(first)}</header>
    <section class="saved-period"><div><h2>When you added it</h2>
    <nav class="saved-period-links" aria-label="Collection dates">${periodLink('','All years',all.length,period)}${allSummary.undated ? periodLink('undated','Undated',allSummary.undated,period) : ''}</nav></div>
    ${yearChart(allSummary.years,period)}</section>
    <div class="saved-grid"><section class="saved-catalogue"><h2>${period==='undated'?'Saved without a date':/^\d{4}$/.test(period)?`Saved in ${period}`:'The collection'}</h2>
      <div class="saved-controls"><input type="search" aria-label="Search this collection" placeholder="Find a track, album or artist"><select aria-label="Type of saved music"><option value="">All music</option><option value="track">Tracks</option><option value="album">Albums</option></select></div>
      <div class="saved-match" aria-live="polite" aria-atomic="true"></div><ol class="saved-rows"></ol>
      <button class="saved-more" type="button" hidden>Show more</button></section>
    <aside class="saved-side"><section><h2>Most collected artists</h2><p>Counted once per saved track or album, including collaborations.</p>
      <ol class="saved-artists">${artistLimits.map(([name,count],i)=>`<li><button type="button" data-artist="${i}" aria-pressed="false"><span>${esc(name)}</span><b>${num(count)}</b></button></li>`).join('')}</ol></section>
      <section><h2>What did you play?</h2><p>Bring your Spotify listening history to see repeat plays, listening time and the artists in your rotation.</p><a href="#/start/file">Open listening history ${icon.arrow}</a></section></aside></div>
    <footer class="saved-footer"><p>Each track or album appears once, on its earliest added date across your files. For playlists, that’s the date you added it to the playlist.</p><a href="#/settings">Manage local data</a></footer>`;
  const search = $('input',page), type = $('select',page), rows = $('.saved-rows',page), count = $('.saved-match',page), more = $('.saved-more',page);
  const artistButtons = [...page.querySelectorAll('[data-artist]')];
  const index = sorted.map(item => ({item,search:fold([item.title,item.album,...item.artists].join('\n'))}));
  const chunk = 30;
  let artist = '', limit = chunk, matches = [];
  function draw() {
    const term = fold(search.value.trim());
    matches = index.filter(({item,search}) => (!type.value || item.kind===type.value) && (!artist || item.artists.includes(artist)) && (!term || search.includes(term)));
    limit = chunk;
    rows.innerHTML = matches.slice(0,limit).map(({item})=>libraryRow(item)).join('');
    count.textContent = matches.length ? `${plural(matches.length,'item')}${artist ? ' with '+artist : ''}` : 'No music matches this selection.';
    if (artist || term || type.value) {
      const clear = document.createElement('button');
      clear.type = 'button'; clear.textContent = 'Clear filters';
      clear.onclick = () => { search.value=''; type.value=''; selectArtist(''); search.focus(); };
      count.append(' ',clear);
    }
    more.hidden = matches.length <= limit;
  }
  function selectArtist(next) {
    artist = next;
    for (const button of artistButtons) button.setAttribute('aria-pressed',String(artistLimits[Number(button.dataset.artist)][0]===artist));
    draw();
  }
  for (const button of artistButtons) button.addEventListener('click',() => {
    const name = artistLimits[Number(button.dataset.artist)][0];
    selectArtist(artist===name?'':name);
    if (matchMedia('(max-width: 760px)').matches) search.focus({preventScroll:false});
  });
  search.addEventListener('input',draw); type.addEventListener('change',draw);
  more.addEventListener('click',() => {
    rows.insertAdjacentHTML('beforeend',matches.slice(limit,limit+chunk).map(({item})=>libraryRow(item)).join(''));
    limit += chunk;
    if (limit >= matches.length) {
      more.hidden = true;
      const firstNew = rows.children[limit-chunk];
      if (firstNew) { firstNew.tabIndex = -1; firstNew.focus({preventScroll:true}); }
    }
  });
  draw();
}

export { mountSavedImport, renderSavedLibrary };
