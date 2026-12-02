import { hrefFor } from './core.js';

export const months = Array.from({ length: 12 }, (_, i) =>
  new Date(2020, i, 1).toLocaleDateString('en', { month: 'long' }));
const pad = n => String(n).padStart(2, '0');
const enc = encodeURIComponent;

export function periodOf(year, month) {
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
