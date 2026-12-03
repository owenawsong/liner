import { idb, store } from './ui.js';

const databaseKey = 'saved-music-v1';
const marker = 'liner.savedLibrary';
const fields = ['trackUri','track','artists','albumUri','album','albumArtists','image','date'];
// Column labels emitted by Exportify's track and saved-album exporters.
const headings = [
  'Track URI|Track Name|Artist Name(s)|Album URI|Album Name|Album Artist Name(s)|Album Image URL|Added At',
  'رابط الأغنية (URI)|اسم الأغنية|أسماء الفنانين|رابط الألبوم (URI)|اسم الألبوم|أسماء فناني الألبوم|رابط صورة الألبوم|أضيف في',
  'Track-URI|Track-Name|Künstlername(n)|Album-URI|Album-Name|Album-Künstlername(n)|Album-Bild-URL|Hinzugefügt am',
  'URI κομματιού|Όνομα κομματιού|Όνομα/τα καλλιτέχνη|URI άλμπουμ|Όνομα άλμπουμ|Όνομα/τα καλλιτέχνη άλμπουμ|URL εικόνας άλμπουμ|Προστέθηκε στις',
  'URI de la canción|Nombre de la canción|Nombre(s) del artista|URI del álbum|Nombre del álbum|Nombre(s) del artista del álbum|URL de la imagen del álbum|Añadido en',
  "URI du titre|Nom du titre|Nom(s) de l'artiste|URI de l'album|Nom de l'album|Nom(s) de l'artiste de l'album|URL de l'image de l'album|Ajouté le",
  "URI della traccia|Nome della traccia|Nome dell'artista|URI dell'album|Nome dell'album|Nome dell'artista dell'album|URL dell'immagine dell'album|Aggiunto il",
  'トラックURI|トラック名|アーティスト名|アルバムURI|アルバム名|アルバムアーティスト名|アルバム画像URL|追加日時',
  'Nummer URI|Nummernaam|Naam van artiest|Album-URI|Naam van album|Naam van artiest op het album|Album afbeelding-URL|Toegevoegd op',
  'URI da faixa|Nome da faixa|Nome(s) do artista|URI do álbum|Nome do álbum|Nome(s) do artista do álbum|URL da imagem do álbum|Adicionado em',
  'Låtens URI|Låtens namn|Artistens namn|Albumets URI|Albumets namn|Albumartistens namn|Albumets bild-URL|Tillagd vid',
  "Parça URI|Parça Adı|Sanatçı Adı|Albüm URI|Albüm Adı|Albümdeki Sanatçı Adı|Albüm Resim URL'si|Eklenme Tarihi",
  '歌 Link|歌名|Artist 名|專輯 Link|專輯名|專輯 Artist 名|專輯封面條 Link|加入時間',
  '曲目 URI|曲目名称|艺人名称|专辑 URI|专辑名称|专辑艺人名称|专辑封面 URL|添加时间',
  '曲目 URI|曲目名稱|藝人名稱|專輯 URI|專輯名稱|專輯藝人名稱|專輯封面 URL|新增時間',
];
const normal = value => value.trim().normalize('NFKC').toLowerCase();
const columnKeys = new Map(headings.flatMap(row => row.split('|').map((label,i) => [normal(label),fields[i]])));
for (const [label,key] of [['Artist Name','artists'],['Artist URI(s)','artistIds'],['Album Artist URI(s)','albumArtistIds'],['Album Artist Name','albumArtists'],['Artist(s)','artists'],['Artist','artists'],['Track ID','trackUri'],['Album ID','albumUri'],['Added Date','date']]) {
  columnKeys.set(normal(label),key);
}

function* csvRows(text) {
  let row = [], value = '', quoted = false, closed = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch !== '"') value += ch;
      else if (text[i+1] === '"') { value += '"'; i++; }
      else { quoted = false; closed = true; }
    } else if (ch === ',' || ch === '\n' || ch === '\r') {
      row.push(value.trim()); value = ''; closed = false;
      if (ch !== ',') {
        if (ch === '\r' && text[i+1] === '\n') i++;
        if (row.some(Boolean)) yield row;
        row = [];
      }
    } else if (ch === '"' && !value.trim() && !closed) { value = ''; quoted = true; }
    else if (closed && ch.trim()) throw new Error('This CSV has an invalid quoted field. Try exporting it again.');
    else value += ch;
  }
  if (quoted) throw new Error('This CSV ends inside a quoted field. Try exporting it again.');
  row.push(value.trim());
  if (row.some(Boolean)) yield row;
}

function spotifyId(value,kind) {
  const id = value.replace(new RegExp('^spotify:'+kind+':|^https://open\\.spotify\\.com/'+kind+'/','i'),'').split('?')[0];
  return /^[A-Za-z0-9]{22}$/.test(id) ? id : '';
}

function spotifyImage(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password && !url.port &&
      /^(?:i\.scdn\.co|mosaic\.scdn\.co|[\w-]+\.spotifycdn\.com)$/.test(url.hostname) ? url.href : '';
  } catch { return ''; }
}

function dateOf(value) {
  const date = value.slice(0,10);
  if (!/^\d{4}-\d{2}-\d{2}(?:$|[T ])/i.test(value)) return '';
  const time = Date.parse(date+'T00:00:00Z');
  return Number.isFinite(time) && new Date(time).toISOString().startsWith(date) ? date : '';
}

function credits(value, ids, officialLayout) {
  // Exportify escapes literal commas in artist names before joining collaborating artists.
  const multiple = officialLayout || value.includes('\\,') || ids.includes(', ');
  const names = multiple ? value.split(/(?<!\\),\s+/) : [value];
  return [...new Set(names.map(s => s.replace(/\\,/g,',').trim()).filter(Boolean))];
}

export function parseSavedCsv(text, filename = 'Library.csv') {
  const rows = csvRows(text.replace(/^\uFEFF/,''));
  const header = rows.next().value || [];
  const columns = new Map(header.map((label,i) => [columnKeys.get(normal(label)),i]));
  const kind = columns.has('track') ? 'track' : 'album';
  const artistKey = kind === 'track' ? 'artists' : columns.has('albumArtists') ? 'albumArtists' : 'artists';
  if (!columns.has(kind) || !columns.has(artistKey)) {
    throw new Error(filename+' needs track or album names and artist names. Choose a CSV exported from Exportify.');
  }
  const officialLayout = header.some(s => /uri/i.test(s)) && header.length > 10;
  const items = [];
  let skipped = 0;
  for (const row of rows) {
    const get = key => row[columns.get(key)] || '';
    const title = get(kind);
    const artists = credits(get(artistKey), get(kind === 'track' ? 'artistIds' : 'albumArtistIds'), officialLayout);
    if (!title || !artists.length) { skipped++; continue; }
    const album = get('album'), id = spotifyId(get(kind+'Uri'),kind);
    const key = kind+'|'+(id || JSON.stringify([normal(title),artists.map(normal),normal(album)]));
    items.push({ key, kind, id, title, artists, album, image:spotifyImage(get('image')), date:dateOf(get('date')) });
  }
  if (!items.length) throw new Error(filename+' contains no named tracks or albums to add.');
  return {items, skipped};
}

export function mergeSaved(current, incoming) {
  const items = new Map((current?.items || []).map(item => [item.key,item]));
  for (const item of incoming) {
    const old = items.get(item.key);
    if (!old) { items.set(item.key,item); continue; }
    const date = !old.date || (item.date && item.date < old.date) ? item.date : old.date;
    if (date !== old.date || (!old.image && item.image)) {
      items.set(item.key,{...old,date,image:old.image || item.image});
    }
  }
  return {items:[...items.values()]};
}

export async function importSavedFiles(files) {
  const incoming = [];
  let skipped = 0;
  for (const file of files) {
    if (!/\.csv$/i.test(file.name)) throw new Error('Choose CSV files. If you exported a ZIP, unpack it first.');
    const parsed = parseSavedCsv(await file.text(),file.name);
    for (const item of parsed.items) incoming.push(item);
    skipped += parsed.skipped;
  }
  if (!incoming.length) throw new Error('Choose at least one CSV file.');
  let added = 0;
  const library = await idb.update(databaseKey,current => {
    const result = mergeSaved(current,incoming);
    added = result.items.length - (current?.items?.length || 0);
    return result;
  });
  store.set(marker,'1');
  return {library, added, skipped};
}

export const readSavedLibrary = () => idb.get(databaseKey);
export async function clearSavedLibrary() {
  await idb.update(databaseKey,() => ({items:[]}));
  store.set(marker,null);
}

export function savedSummary(items) {
  const years = new Map(), artists = new Map();
  let tracks = 0, albums = 0, undated = 0;
  for (const item of items) {
    if (item.date) {
      const year = item.date.slice(0,4);
      years.set(year,(years.get(year)||0)+1);
    } else undated++;
    if (item.kind === 'album') albums++; else tracks++;
    for (const artist of item.artists) artists.set(artist,(artists.get(artist)||0)+1);
  }
  return {tracks,albums,undated,
    years:[...years].sort(([a],[b])=>a.localeCompare(b)),
    artists:[...artists].sort(([a,x],[b,y])=>y-x || a.localeCompare(b))};
}
