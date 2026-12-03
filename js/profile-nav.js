import { esc } from './ui.js';
import { hrefFor } from './core.js';

export const PROFILE_PRIMARY = [
  ['overview', 'Your music'], ['history', 'History'], ['top', 'Library'], ['discover', 'Discover'],
];
const historyViews = [
  ['history', 'By date'], ['timeline', 'Listening eras'], ['evolution', 'Taste changes'],
  ['patterns', 'Charts & sound'], ['insights', 'Insights'], ['clock', 'Listening clock'],
];

export function profileNavHTML(pid, current, showHistoryViews = true) {
  const inHistory = current === 'year' || historyViews.some(([id]) => id === current);
  const section = inHistory ? 'history' : current;
  const url = id => hrefFor(pid, id === 'overview' ? '' : id);
  function link(id, label, active) {
    const marker = active ? ` aria-current="${active}"` : '';
    return `<a href="${url(id)}"${marker}>${esc(label)}</a>`;
  }
  const primary = PROFILE_PRIMARY.map(([id, label]) =>
    link(id, label, id === section ? (inHistory ? 'location' : 'page') : '')).join('');
  const secondary = inHistory && showHistoryViews ? `<nav class="record-sections wrap" aria-label="History views">${historyViews.map(([id, label]) =>
    link(id, label, id === current || (id === 'history' && current === 'year') ? 'page' : '')).join('')}</nav>` : '';
  return `<nav class="tabs profile-nav" aria-label="Your record"><div class="wrap profile-nav__inner"><div class="profile-nav__primary">${primary}</div></div></nav>${secondary}`;
}
