import { $, $$, esc, avatar, store, toast } from './ui.js';
import { SOURCES, view, leave, go, pidFor, hrefFor, profiles, state } from './core.js';
import { renderHome } from './views/home.js';
import { themeButtons, setTheme } from './theme.js';
import * as lastfm from './sources/lastfm.js';
import * as spotify from './sources/spotify.js';
import { observeArtwork, retryArtwork } from './meta.js';

/* ---------- Router ---------- */
let lastPid = null;
let routeSeq = 0;
const homeTitle = document.title;
const styleLoads = new WeakMap();
function loadPageStyles(page) {
  const styles = [...document.querySelectorAll('link[data-pages]')].filter(link => link.dataset.pages.split(' ').includes(page));
  return Promise.all(styles.map(link => {
    if (!styleLoads.has(link)) {
      const loaded = new Promise(resolve => {
        link.onload = () => resolve();
        link.onerror = () => {
          styleLoads.delete(link);
          link.removeAttribute('href');
          resolve();
        };
        link.href = link.dataset.css;
      });
      styleLoads.set(link, loaded);
    }
    return styleLoads.get(link);
  }));
}
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
// Attach the scroll position to the actual browser entry, so repeated visits
// to the same album can return to different months.
document.addEventListener('click', event => {
  const link = event.target.closest('a[href^="#/"]');
  if (!link || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey ||
      link.hash === location.hash || link.hasAttribute('data-scroll')) return;
  const sameTarget = [...document.links].filter(anchor => anchor.hash === link.hash);
  history.replaceState({ ...history.state, recordRoute: location.hash, recordY: scrollY,
    returnHash: link.hash, returnIndex: sameTarget.indexOf(link) }, '');
}, true);
function jumpToSection(section) {
  const heading = section.querySelector('h1,h2,h3') || section;
  heading.tabIndex = -1;
  heading.focus({ preventScroll: true });
  section.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
}
async function route() {
  const seq = ++routeSeq;
  leave();
  const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map((s) => { try { return decodeURIComponent(s); } catch { return s; } });
  const [a, b, c, d] = parts;
  document.body.dataset.page = ['u', 'demo', 'file', 'spotify'].includes(a) ? 'profile' : (a || 'home');
  const styles = loadPageStyles(a === 'library' || (a === 'start' && b === 'library') ? 'saved' : document.body.dataset.page);
  $('#mobile-menu').hidden = true;
  $('#menu-btn').setAttribute('aria-expanded', 'false');
  $('#menu-btn').setAttribute('aria-label', 'Open menu');
  let pid = null;
  // Module loading can outlive a visit, especially on a cold mobile connection.
  // Only the current route may mount its view or announce that it is loading.
  async function openView(module, method, ...args) {
    const waiting = setTimeout(() => {
      if (seq === routeSeq) view().innerHTML = '<div class="wrap"><p class="route-loading" role="status">Opening page…</p></div>';
    }, 220);
    try {
      const [page] = await Promise.all([module,styles]);
      if (seq === routeSeq) return page[method](...args);
    } finally {
      clearTimeout(waiting);
    }
  }
  try {
    if (!a) await renderHome();
    else if (a === 'demo' || a === 'file' || a === 'spotify') { pid = a; await openView(import('./views/profile.js'),'renderProfile',{ pid: a, source: a, tab: b, args: parts.slice(2) }); }
    else if (a === 'u' && SOURCES[b] && c) { pid = pidFor(b, c); await openView(import('./views/profile.js'),'renderProfile',{ pid, source: b, name: c, tab: d, args: parts.slice(4) }); }
    else if (a === 'start') await openView(import('./views/start.js'),'renderStart',b || '');
    else if (a === 'library') await openView(import('./views/saved-library.js'),'renderSavedLibrary',parts.slice(1));
    else if (a === 'settings' || a === 'privacy') await openView(import('./views/settings.js'),a === 'settings' ? 'renderSettings' : 'renderPrivacy');
    else if (a === 'compare') await openView(import('./views/compare.js'),'renderCompare',b, c || '', d || '');
    else if (a === 'connect') await openView(import('./views/connect.js'),'renderConnect',b || 'lastfm', Number(c) || 1);
    else if (a === 'setup') await openView(import('./views/connect.js'),'renderConnect','lastfm', Number(b) || 1);
    else if (a === 'history') go('#/connect/file');
    else await renderHome();
  } catch (e) {
    if (seq !== routeSeq) return;
    console.error(e);
    view().innerHTML = `<div class="wrap"><div class="flow"><span class="label">Error</span><h1>Something broke on this page</h1><p class="flow__lede">${esc(e.message)}</p><div class="flow__actions"><a class="btn btn--ink" href="#/">Back to start</a></div></div></div>`;
  }
  if (seq !== routeSeq) return;
  const heading = $('#tab h1, #tab h2') || $('h1', view());
  const headingText = heading?.textContent.trim();
  document.title = !a ? homeTitle : headingText ? `${headingText} · Sleeve` : 'Sleeve';
  updateNavUser();
  if (state.scrollTo) {
    const target = document.getElementById(state.scrollTo);
    state.scrollTo = null;
    if (target) { jumpToSection(target); lastPid = pid; return; }
  }
  const saved = history.state;
  const tabs = $('.tabs');
  let focusTarget = view();
  if (saved?.recordRoute === location.hash && Number.isFinite(saved.recordY)) {
    scrollTo(0, saved.recordY);
    if (saved.returnHash) {
      const matches = [...document.links].filter(anchor => anchor.hash === saved.returnHash);
      const original = matches[saved.returnIndex];
      focusTarget = original?.getClientRects().length ? original : matches.find(link => link.getClientRects().length) || view();
    }
  } else if (pid && pid === lastPid && tabs) {
    const nav = tabs.closest('.profile-nav');
    const tabHeight = nav && getComputedStyle(nav).position === 'sticky' ? nav.getBoundingClientRect().height : 0;
    // Measure the normal-flow content, not the visually stuck navigation.
    const y = Math.max(0, $('#tab').getBoundingClientRect().top + scrollY - $('#nav').getBoundingClientRect().height - tabHeight);
    if (scrollY > y) scrollTo(0, y);
  } else {
    scrollTo(0, 0);
  }
  lastPid = pid;
  focusTarget.focus({ preventScroll: true });
}

/* ---------- Header ---------- */
function updateNavUser() {
  const el = $('#nav-user');
  const p = profiles.list().find(profile => profile.pid !== 'demo');
  const onProfile = /^#\/(u|demo|file|spotify)/.test(location.hash);
  const sample = /^#\/demo(?:\/|$)/.test(location.hash);
  if (p && (!onProfile || sample)) {
    el.innerHTML = `<a class="nav__user" href="${hrefFor(p.pid)}">${avatar(p.display,p.image,26)}<span>${esc(p.display)}</span></a>`;
  } else if (store.get('liner.savedLibrary') === '1' && (!onProfile || sample)) {
    el.innerHTML = document.body.dataset.page === 'library' ? '<a class="nav__user" href="#/settings">Settings</a>'
      : '<a class="nav__user" href="#/library">My saved music</a>';
  } else if (sample) {
    el.innerHTML = '<a class="btn btn--ink btn--sm" href="#/start">Open my history</a>';
  } else if (onProfile) {
    el.innerHTML = '<a class="nav__user" href="#/settings">Settings</a>';
  } else {
    el.innerHTML = ['home','start'].includes(document.body.dataset.page) ? '' : '<a class="btn btn--ink btn--sm" href="#/start">Get started</a>';
  }
}

addEventListener('scroll', () => $('#nav').classList.toggle('is-stuck', scrollY > 4), { passive: true });

document.addEventListener('click', (e) => {
  const a = e.target.closest('[data-scroll]');
  if (!a) return;
  e.preventDefault();
  const id = a.dataset.scroll;
  const el = document.getElementById(id);
  if (el) jumpToSection(el);
  else { state.scrollTo = id; go('#/'); }
});

/* ---------- Themes ---------- */
function initThemes() {
  const pop = $('#theme-pop'), btn = $('#theme-btn');
  const draw = () => { $('#themes').innerHTML = themeButtons(); };
  const close = () => { pop.hidden = true; btn.setAttribute('aria-expanded', 'false'); };
  btn.addEventListener('click', (e) => { e.stopPropagation(); pop.hidden = !pop.hidden; btn.setAttribute('aria-expanded', String(!pop.hidden)); if (!pop.hidden) draw(); });
  document.addEventListener('click', (e) => { if (!pop.hidden && !pop.contains(e.target) && e.target !== btn) close(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !pop.hidden) { close(); btn.focus(); } });
  pop.addEventListener('click', (e) => {
    const t = e.target.closest('[data-t]');
    if (!t) return;
    setTheme(t.dataset.t);
    draw();
  });
}

function initMenu() {
  const btn = $('#menu-btn'), menu = $('#mobile-menu');
  const close = () => { menu.hidden = true; btn.setAttribute('aria-expanded', 'false'); btn.setAttribute('aria-label', 'Open menu'); };
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    menu.hidden = !menu.hidden;
    btn.setAttribute('aria-expanded', String(!menu.hidden));
    btn.setAttribute('aria-label', menu.hidden ? 'Open menu' : 'Close menu');
  });
  menu.addEventListener('click', (e) => { if (e.target.closest('a')) close(); });
  document.addEventListener('click', (e) => { if (!menu.hidden && !menu.contains(e.target) && e.target !== btn) close(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !menu.hidden) { close(); btn.focus(); } });
  addEventListener('resize', () => { if (innerWidth > 760 && !menu.hidden) close(); });
}

function updateStatus() {
  $('#source-status').textContent = lastfm.isLive() ? '' : 'Last.fm is not configured · Demo and file imports are available';
}

/* ---------- Open local music exports from any page ---------- */
function initDrop() {
  const veil = $('#dropveil');
  let depth = 0;
  const hasFiles = (e) => e.dataTransfer?.types?.includes('Files');
  addEventListener('dragenter', (e) => { if (!hasFiles(e)) return; depth++; veil.hidden = false; });
  addEventListener('dragleave', (e) => { if (!hasFiles(e)) return; depth = Math.max(0, depth - 1); if (!depth) veil.hidden = true; });
  addEventListener('dragover', (e) => { if (hasFiles(e)) e.preventDefault(); });
  addEventListener('drop', async (e) => {
    depth = 0; veil.hidden = true;
    if (e.defaultPrevented) return;
    if (!e.dataTransfer?.files.length) return;
    e.preventDefault();
    const files = Array.from(e.dataTransfer.files);
    const origin = location.hash, destination = state.pid, sequence = routeSeq;
    try {
      const { handleFiles } = await import('./actions.js');
      if (location.hash !== origin || state.pid !== destination || sequence !== routeSeq) {
        toast('The page changed. Drop the file on the history you want to update.');
        return;
      }
      await handleFiles(files, null);
    } catch (error) {
      toast(error?.message || 'The import could not open. Try again from Get started.', 'bad');
    }
  });
}

/* ---------- Boot ---------- */
async function boot() {
  document.addEventListener('error', event => {
    const image = event.target;
    if (image?.tagName === 'IMG' && image.closest('.sleeve, .avatar')) {
      if (!retryArtwork(image)) image.remove();
    }
  }, true);
  $('.skip').addEventListener('click', (event) => {
    event.preventDefault();
    view().focus({ preventScroll: true });
    view().scrollIntoView({ behavior: 'instant' });
  });
  initThemes();
  initMenu();
  initDrop();
  updateStatus();
  const cb = await spotify.handleCallback();
  if (cb?.error) { toast(cb.error, 'bad'); history.replaceState(null, '', `${location.pathname}#/connect/spotify`); }
  if (cb?.ok) toast('Spotify is connected.');
  addEventListener('hashchange', route);
  // Fill in real cover art whenever new sleeves appear.
  observeArtwork(view());
  route();
}
boot();

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  const register = () => navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).catch(() => {});
  if (document.readyState === 'complete') register();
  else addEventListener('load',register,{once:true});
}
