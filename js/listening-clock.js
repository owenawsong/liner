import { esc, hourLabel, num, plural, shortDate, sleeve } from './ui.js';
import { hrefFor } from './core.js';
import { heatmap, heatLegend, hoursChart, daysChart } from './components.js';

const weekdays = ['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];
const buckets = new WeakMap();
const songsLink = (pid, row) => hrefFor(pid,`song/${encodeURIComponent(row.artist)}/${encodeURIComponent(row.track)}`);

export function clockSelection(heat, args = []) {
  if (args.length===2 && /^[0-6]$/.test(args[0]) && /^(?:[01]?\d|2[0-3])$/.test(args[1])) {
    return {day:Number(args[0]),hour:Number(args[1])};
  }
  let day=0, hour=0;
  for (let d=0;d<7;d++) for (let h=0;h<24;h++) {
    if (heat[d][h]>heat[day][hour]) { day=d; hour=h; }
  }
  return {day,hour};
}

export function slotListening(record, day, hour) {
  if (!buckets.has(record)) {
    const slots=Array.from({length:168},()=>[]);
    for (const row of record.rows) {
      const date=new Date(row.t);
      const i=((date.getDay()+6)%7)*24+date.getHours();
      if (slots[i]) slots[i].push(row);
    }
    buckets.set(record,slots);
  }
  const rows=buckets.get(record)[day*24+hour] || [];
  const dates=new Set(), titles=new Map(), albums=new Map();
  for (const row of rows) {
    dates.add(new Date(row.t).toDateString());
    const key=JSON.stringify([row.artist,row.track]);
    const song=titles.get(key) || {track:row.track,artist:row.artist,plays:0};
    song.plays++; titles.set(key,song);
    if (row.album) {
      const id=JSON.stringify([row.artist,row.album]);
      const album=albums.get(id) || {title:row.album,artist:row.artist,plays:0};
      album.plays++; albums.set(id,album);
    }
  }
  const byPlays=(a,b)=>b.plays-a.plays || a.artist.localeCompare(b.artist);
  return {plays:rows.length,dates:dates.size,latest:rows.at(-1),
    album:[...albums.values()].sort(byPlays)[0],tracks:[...titles.values()].sort(byPlays).slice(0,5)};
}

function slotDetail(ctx, day, hour) {
  const data=slotListening(ctx.A,day,hour), label=`${weekdays[day]}s at ${hourLabel(hour)}`;
  const stats=data.plays ? `${plural(data.plays,'play')} across ${plural(data.dates,weekdays[day])}` : 'No plays recorded during this hour.';
  const album=data.album;
  const release=album && hrefFor(ctx.pid,`album/${encodeURIComponent(album.artist)}/${encodeURIComponent(album.title)}`);
  return `<div class="clock-slot-head"><h3>${label}</h3><p>${stats}</p></div>
    ${data.plays ? `<div class="clock-evidence">
      ${album?`<a href="${release}" class="clock-album">${sleeve(album.title,album.artist,{size:150,kind:'album'})}<span><small>Most-played album</small><b>${esc(album.title)}</b><span>${esc(album.artist)}</span><small>${plural(album.plays,'play')} in this hour</small></span></a>`:''}
      <div class="clock-tracklist"><h4>Most-played tracks</h4><ol>${data.tracks.map((track,i)=>`<li><a href="${songsLink(ctx.pid,track)}"><small>${i+1}</small><span><b>${esc(track.track)}</b><em>${esc(track.artist)}</em></span><small>${num(track.plays)}×</small></a></li>`).join('')}</ol></div>
      </div><p class="clock-latest">Latest play in this hour · <a href="${songsLink(ctx.pid,data.latest)}">${esc(data.latest.track)}</a> · ${shortDate(data.latest.t)}</p>`:''}`;
}

export function clockPage(ctx) {
  const {A}=ctx, {day,hour}=clockSelection(A.heat,ctx.args);
  const hours=Array.from({length:24},(_,i)=>i);
  const zone=Intl.DateTimeFormat().resolvedOptions().timeZone || 'local time';
  return `<article class="clock-explorer">
    <header><h2>Listening clock</h2><p>Pick an hour to see the records you played then. Times shown in ${esc(zone.replaceAll('_',' '))}.</p></header>
    <div class="clock-controls"><label>Day<select data-clock-day>${weekdays.map((v,i)=>`<option value="${i}"${i===day?' selected':''}>${v}</option>`).join('')}</select></label>
      <label>Hour<select data-clock-hour>${hours.map(i=>`<option value="${i}"${i===hour?' selected':''}>${hourLabel(i)}</option>`).join('')}</select></label></div>
    <div class="clock-map">${heatmap(A,{day,hour})}${heatLegend()}</div>
    <div id="clock-detail">${slotDetail(ctx,day,hour)}</div><span class="sr" role="status" data-clock-status></span>
    <div class="clock-totals"><section><h3>Plays by hour</h3>${hoursChart(A)}</section><section><h3>Plays by weekday</h3>${daysChart(A)}</section></div>
    </article>`;
}

export function bindClock(root,ctx) {
  const daySelect=root.querySelector('[data-clock-day]'), hourSelect=root.querySelector('[data-clock-hour]');
  const cells=[...root.querySelectorAll('[data-clock-cell]')];
  const select=(day,hour,focus=false)=>{
    const cell=cells[day*24+hour];
    if (!cell) return;
    const old=root.querySelector('[data-clock-cell][aria-pressed="true"]');
    if (old!==cell) {
      old?.setAttribute('aria-pressed','false'); if (old) old.tabIndex=-1;
      cell.setAttribute('aria-pressed','true'); cell.tabIndex=0;
      if (!old || Math.floor(Number(old.dataset.clockCell)/24)!==day) {
        cells.forEach((button,index)=>button.toggleAttribute('data-selected-day',Math.floor(index/24)===day));
      }
      daySelect.value=day; hourSelect.value=hour;
      root.querySelector('#clock-detail').innerHTML=slotDetail(ctx,day,hour);
      root.querySelector('[data-clock-status]').textContent=`${weekdays[day]} at ${hourLabel(hour)}, ${plural(ctx.A.heat[day][hour],'play')}.`;
    }
    if (focus) cell.focus();
    history.replaceState(history.state,'',hrefFor(ctx.pid,`clock/${day}/${hour}`));
  };
  root.addEventListener('change',e=>{
    if (e.target===daySelect || e.target===hourSelect) select(Number(daySelect.value),Number(hourSelect.value));
  });
  root.addEventListener('click',e=>{
    const button=e.target.closest('[data-clock-cell]');
    if (button) { const id=Number(button.dataset.clockCell); select(Math.floor(id/24),id%24); }
  });
  root.addEventListener('keydown',e=>{
    const cell=e.target.closest('[data-clock-cell]');
    if (!cell) return;
    const id=Number(cell.dataset.clockCell), day=Math.floor(id/24), hour=id%24;
    const target={ArrowLeft:[day,Math.max(0,hour-1)],ArrowRight:[day,Math.min(23,hour+1)],
      ArrowUp:[Math.max(0,day-1),hour],ArrowDown:[Math.min(6,day+1),hour],Home:[day,0],End:[day,23]}[e.key];
    if (target) { e.preventDefault(); select(...target,true); }
  });
}
