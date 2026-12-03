// Things that change stored data: adding an export, importing a live history.
import { toast, num, fullDate, esc } from './ui.js';
import { readExport } from './export.js';
import { combineExports } from './archive-merge.js';
import { state, getArchive, updateArchive, hasArchive, go, hrefFor, profiles, SOURCES, dedupe, onLeave } from './core.js';

async function reviewAddition(profile, incoming, saved) {
  const dialog = document.createElement('dialog');
  dialog.className = 'dialog';
  dialog.setAttribute('aria-labelledby', 'import-review-title');
  const existing = [saved.export, saved.live].filter(source => source?.rows?.length);
  const first = Math.min(...existing.map(source => source.rows[0].t));
  const last = Math.max(...existing.map(source => source.rows[source.rows.length - 1].t));
  dialog.innerHTML = `<form method="dialog"><h2 id="import-review-title">Add to ${esc(profile)}?</h2>
    <p><b>${num(incoming.rows.length)} plays in these files</b><br>${fullDate(incoming.from)} – ${fullDate(incoming.to)}</p>
    <p>Your saved record runs from ${fullDate(first)} to ${fullDate(last)}. Sleeve combines matching plays and keeps the rest of your listening.</p>
    <div class="dialog__actions"><button class="btn btn--line" value="cancel" autofocus>Cancel</button><button class="btn btn--ink" value="add">Add plays</button></div></form>`;
  document.body.append(dialog);
  try {
    const answer = new Promise(resolve => dialog.addEventListener('close', () => resolve(dialog.returnValue === 'add'), { once: true }));
    dialog.showModal();
    return await answer;
  } finally { dialog.remove(); }
}

let importingFile = false;
export async function handleFiles(files, el) {
  if (importingFile) { toast('A file is already being added. Please wait.'); return; }
  const csvCount = Array.from(files).filter(file => /\.csv$/i.test(file.name)).length;
  if (csvCount && csvCount !== files.length) {
    toast('Open saved-music CSV files and listening-history files separately.', 'bad');
    return;
  }
  importingFile = true;
  const pid = state.pid && state.pid !== 'demo' ? state.pid : 'file';
  const origin = location.hash;
  const label = el?.querySelector('[data-label]');
  const original = label?.textContent;
  el?.classList.add('is-busy');
  el?.setAttribute('aria-busy', 'true');
  const status = document.createElement('div');
  status.className = 'import-status';
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');
  status.innerHTML = `<span class="import-status__dot" aria-hidden="true"></span><span>${csvCount ? 'Opening your saved music…' : 'Opening your listening history…'}</span>`;
  document.body.append(status);
  try {
    if (csvCount) {
      let leftPage = false;
      onLeave(() => { leftPage = true; });
      const {importSavedFiles} = await import('./saved-library.js');
      const {added,skipped} = await importSavedFiles(files);
      const result = added ? `Added ${num(added)} saved ${added===1?'item':'items'}.` : 'Your saved music is up to date.';
      toast(result + (skipped ? ` Skipped ${num(skipped)} incomplete ${skipped===1?'row':'rows'}.` : ''));
      if (!leftPage && origin === location.hash) go('#/library');
      return;
    }
    const ex = await readExport(files, (msg) => {
      if (label) label.textContent = `${msg}…`;
      status.lastElementChild.textContent = `${msg}…`;
    });
    if (origin !== location.hash) return;
    const a = await getArchive(pid);
    if (hasArchive(a)) {
      status.hidden = true;
      const profileName = profiles.list().find(profile => profile.pid === pid)?.display || pid;
      if (!await reviewAddition(profileName, ex, a) || origin !== location.hash) return;
    }
    await updateArchive(pid, current => ({ ...current, export: combineExports(current.export, ex) }));
    if (pid === 'file') profiles.remember({ pid: 'file', source: 'file', display: 'Spotify export', image: '' });
    toast(`Saved history from ${fullDate(ex.from)} to ${fullDate(ex.to)}.`);
    if (origin === location.hash) go(hrefFor(pid));
  } catch (e) {
    toast(e.message, 'bad');
  } finally {
    el?.classList.remove('is-busy');
    el?.removeAttribute('aria-busy');
    if (label) label.textContent = original;
    status.remove();
    importingFile = false;
  }
}

// Pull someone's whole history from Last.fm or ListenBrainz. Only fetches new plays if we have some.
export async function importHistory(pid, sourceId, name, { onProgress, signal } = {}) {
  const src = SOURCES[sourceId];
  const before = await getArchive(pid);
  const since = before.live?.source === sourceId ? before.live.to || 0 : 0;
  const rows = await src.importAll(name, { onProgress, signal, since, pid });
  onProgress?.(rows.length, rows.length, 'saving');
  if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
  await updateArchive(pid, current => {
    if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
    const all = dedupe([...(current.live?.source === sourceId ? current.live.rows : []), ...rows]);
    return { ...current, live: { rows: all, source: sourceId, from: all[0]?.t, to: all[all.length - 1]?.t, synced: Date.now() } };
  });
  if (sourceId === 'lastfm') await src.clearCheckpoint(pid);
  return rows.length;
}

// Spotify only exposes the last 50 plays, so keep every batch we see.
export async function keepSpotifyPlays(rows) {
  if (!rows?.length) return;
  await updateArchive('spotify', current => {
    const all = dedupe([...(current.live?.rows || []), ...rows]);
    if (all.length === (current.live?.rows?.length || 0)) return current;
    return { ...current, live: { rows: all, source: 'spotify', from: all[0]?.t, to: all[all.length - 1]?.t, synced: Date.now() } };
  });
}
