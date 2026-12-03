import { esc, plural, sleeve } from './ui.js';
import { artistChanges, pointChange } from './share-changes.js';
export { artistChanges };

const pct = value => value.toLocaleString('en', {maximumFractionDigits:1}) + '%';
function initialPair(years, selection) {
  const from = years.find(item => item.year === selection?.fromYear);
  const to = years.find(item => item.year === selection?.toYear);
  if (from && to && from !== to) return [from,to];
  return [years[0], years.slice(1).find(entry => entry.year === 2024) || years.at(-1)];
}

function comparisonBody(from, to) {
  const rows = artistChanges(from,to).slice(0,4);
  if (!rows.length) return '<p>There are too few recorded plays to compare these years.</p>';
  const largest = Math.max(...rows.flatMap(row => [row.firstShare, row.lastShare]));
  const axis = Math.max(5, Math.ceil(largest / 5) * 5);
  const chart = rows.map(row => {
    const a = row.firstShare * 100 / axis, b = row.lastShare * 100 / axis;
    const artist = `#/demo/artist/${encodeURIComponent(row.name)}`;
    return `<tr><th scope="row"><a href="${artist}">${sleeve(row.name,row.name,{kind:'artist',size:38,round:true})}<span>${esc(row.name)}</span></a></th>
      <td>${pct(row.firstShare)}</td>
      <td class="share-path" aria-hidden="true"><span style="--first:${a}%;--last:${b}%;--start:${Math.min(a,b)}%;--distance:${Math.abs(b-a)}%"><i></i><b></b></span></td>
      <td>${pct(row.lastShare)}</td><td class="share-change">${pointChange(row.change)}<span class="sr"> percentage points</span></td></tr>`;
  }).join('');
  return `<table class="share-table"><caption class="sr">Largest changes in artist share of the sample’s plays, ${from.year} and ${to.year}</caption>
    <thead><tr><th scope="col">Artist</th><th scope="col"><i class="share-legend-from"></i>${from.year}</th><th scope="col" class="share-axis"><span>0</span><span>${axis}%</span></th><th scope="col"><i class="share-legend-to"></i>${to.year}</th><th scope="col">Change <abbr title="percentage points">pp</abbr></th></tr></thead>
    <tbody>${chart}</tbody></table>
    <p class="share-source">${plural(from.plays,'play')} in ${from.year} · ${plural(to.plays,'play')} in ${to.year}.</p>
    <a class="share-open" href="#/demo/history/${to.year}/vs/${from.year}">Open the full comparison <span aria-hidden="true">→</span></a>`;
}

export function homeComparisonHTML(years, selection) {
  if (years.length < 2) return '';
  const [from,to] = initialPair(years,selection);
  const options = chosen => years.map(({year}) => `<option value="${year}"${year===chosen.year?' selected':''}>${year}</option>`).join('');
  return `<section class="year-compare-demo" id="compare-years" aria-labelledby="compare-demo-title">
    <div class="share-intro"><h2 id="compare-demo-title">Compare two years</h2><p>See which artists gained or lost the biggest share of your listening. Try it with the sample library.</p>
      <div class="share-selectors"><label>First year<select data-compare-from>${options(from)}</select></label><span aria-hidden="true">→</span><label>Second year<select data-compare-to>${options(to)}</select></label></div>
    </div><div class="share-results" data-compare-results>${comparisonBody(from,to)}</div><span class="sr" role="status" data-compare-status></span></section>`;
}

export function bindHomeComparison(root, years) {
  const section = root.querySelector('#compare-years');
  if (!section) return;
  const fromSelect = section.querySelector('[data-compare-from]'), toSelect = section.querySelector('[data-compare-to]');
  let from = years.find(item=>item.year===Number(fromSelect.value)), to = years.find(item=>item.year===Number(toSelect.value));
  section.addEventListener('change', event => {
    if (event.target !== fromSelect && event.target !== toSelect) return;
    const chosen = years.find(item=>item.year===Number(event.target.value));
    if (!chosen) return;
    if (event.target === fromSelect) { if (chosen === to) to = from; from = chosen; }
    else { if (chosen === from) from = to; to = chosen; }
    fromSelect.value = from.year; toSelect.value = to.year;
    const entry = globalThis.history;
    if (entry?.replaceState) entry.replaceState({...entry.state, compareYears:{fromYear:from.year,toYear:to.year}},'');
    section.querySelector('[data-compare-results]').innerHTML = comparisonBody(from,to);
    section.querySelector('[data-compare-status]').textContent = `Comparing ${from.year} with ${to.year}.`;
  });
}
