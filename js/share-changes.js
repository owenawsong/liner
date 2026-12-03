// Each denominator includes every counted play in its period, including artists
// absent from the other period.
export function artistChanges(from, to) {
  if (!from?.plays || !to?.plays || !from.artistPlays || !to.artistPlays) return [];
  const names = new Set([...Object.keys(from.artistPlays), ...Object.keys(to.artistPlays)]);
  return [...names].map(name => {
    const first = Object.hasOwn(from.artistPlays, name) ? from.artistPlays[name] : 0;
    const last = Object.hasOwn(to.artistPlays, name) ? to.artistPlays[name] : 0;
    const firstShare = first * 100 / from.plays, lastShare = last * 100 / to.plays;
    return { name, first, last, firstShare, lastShare, change: lastShare - firstShare };
  }).sort((a,b) => Math.abs(b.change) - Math.abs(a.change) || b.last - a.last || a.name.localeCompare(b.name));
}

export function pointChange(value) {
  if (Math.abs(value) < .05) return '0.0';
  return (value > 0 ? '+' : '−') + Math.abs(value).toFixed(1);
}
