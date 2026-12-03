// Deezer catalogue references for the sample releases and artists. Each entry
// stores the catalogue ID and the cover or portrait hash returned by the source.
// The browser loads pictures directly from the source CDN.
const releases = [
  ["Beach House","Once Twice Melody",265701822,"3583e424251d6094b96f965c8eabb844"],
  ["Billie Eilish","Hit Me Hard and Soft",586786102,"5d284b31cb9ddeb1a0c79aede5a94e1c"],
  ["Billie Eilish","When We All Fall Asleep, Where Do We Go?",91598612,"6630083f454d48eadb6a9b53f035d734"],
  ["Chappell Roan","The Rise and Fall of a Midwest Princess",488063815,"71486ce8b24f612c4887efa0f79a9f66"],
  ["Charli xcx","brat",597350882,"de9e79511cda59914de9add50946e43c"],
  ["Clairo","Charm",575769721,"6dfa4ea965a74b93870a85daa74b7ca3"],
  ["Djo","Decide",353216957,"48703808be05c3bb3c5deff2efd2ec9e"],
  ["Faye Webster","Atlanta Millionaires Club",93274432,"98db0535916ea67e347848b1a4345489"],
  ["Fleetwood Mac","Rumours",6237061,"9732751ce91d786dcf30069853697078"],
  ["Frank Ocean","Blonde",344137457,"aa7e6de00b0810f5051aa60b489f58d8"],
  ["Kendrick Lamar","DAMN.",39949511,"7ce6b8452fae425557067db6e6a1cad5"],
  ["Kendrick Lamar","GNX",674017741,"da5256ff8cacfe9ad90521f6e3792259"],
  ["Laufey","Bewitched",448448585,"3fc1aa2cb42822f6ca053b1dc9f0fdf3"],
  ["Lorde","Melodrama",42886601,"0c424dbe627530cd06a6fd408baba3f3"],
  ["Lorde","Virgin",777441001,"c3a27407eeeba58aa3cc00e83d55c81a"],
  ["Mac DeMarco","Salad Days",1030570662,"fc8f82cf0eba7408386e365e538df8b2"],
  ["Mac DeMarco","This Old Dog",1030563412,"8865ef5f0f8766f3a6fd3f1aab618825"],
  ["Magdalena Bay","Imaginal Disk",796709881,"c73ab49a506127eace6cd7dddd39fbda"],
  ["Mitski","Be the Cowboy",68052032,"b899e98957cab00d900ada4611c39f7f"],
  ["Mitski","Laurel Hell",264172502,"8919eee2a1ffe50f8eee6807db7192be"],
  ["Olivia Rodrigo","SOUR",231552772,"e68da86fd7976135c2d2d1715afaef7c"],
  ["Phoebe Bridgers","Punisher",139385112,"9eb3062eebc26c7a131ad6984f53137c"],
  ["Phoebe Bridgers","Stranger in the Alps",46673272,"2997ab06ce41e0f172ae8033259daf53"],
  ["Radiohead","In Rainbows",14880659,"a175af9b7d329bc678cb4d26fc13d6de"],
  ["Sabrina Carpenter","Short n' Sweet",631839161,"0fd6e3b346b959a8781ccfa89b63607a"],
  ["Steve Lacy","Gemini Rights",333896087,"3b60918205a5bb30e2b2427714ec3162"],
  ["SZA","Ctrl",42724001,"c2431a6ddfeaaea69562b7448e82d714"],
  ["SZA","SOS",383703577,"328d68300e654b21831b261e413780e0"],
  ["Tame Impala","Currents",10709540,"de5b9b704cd4ec36f8bf49beb3e17ba2"],
  ["The Marías","Submarine",591265602,"574bd156ad04b9af443cdf6775cfa8c3"],
  ["The Strokes","The New Abnormal",139890932,"523ac3e61759f365b9306fc44dd53eea"],
  ["Tyler, The Creator","IGOR",97140952,"041ab5ceb6fb6ebf9512966835be9e1b"],
];

const artists = [
  ["Beach House", 75055, "bab7f5aedc71370b598262e065d3a0ef"],
  ["Billie Eilish", 9635624, "8eab1a9a644889aabaca1e193e05f984"],
  ["Chappell Roan", 12945219, "14ca3aea25950189f30efe0fa79ac4f9"],
  ["Charli xcx", 1462230, "5a4f593c65c71292b4389e871f76c023"],
  ["Clairo", 11573699, "933a9fcd1f1b4eae73e3f75bdf5fd3a0"],
  ["Djo", 70227002, "5e6a9578769a59e0a9857b80e626e7d8"],
  ["Faye Webster", 5613564, "ea1fa4f988fe65bb876126acbfdf8ad8"],
  ["Fleetwood Mac", 169, "ef23278cf3a67a3ca8404ddaa38699d4"],
  ["Frank Ocean", 1350335, "882155c08dc31d6464d6d580083c968c"],
  ["Kendrick Lamar", 525046, "be0a7c550567f4af0ed202d7235b74d6"],
  ["Laufey", 12369444, "0eca5dd5f8ac336e55bf390da9ce13d0"],
  ["Lorde", 4448485, "a0d7a8d43d6d5736529374fabd9336a2"],
  ["Mac DeMarco", 1619572, "b468329467ac01256a85e0925026715d"],
  ["Magdalena Bay", 10468777, "d997d33abc84ad8158e6379c84eeb761"],
  ["Mitski", 6630050, "95f0e0a39d7dd9eda8239c96d054527a"],
  ["Olivia Rodrigo", 11152580, "2c9e480317183c037eaebcd7ba96daf4"],
  ["Phoebe Bridgers", 1058631, "aaf9a93b5b4dc7a2368d375201cc58e1"],
  ["Radiohead", 399, "0d58cfbc90f2e776608bcdc0c45a4711"],
  ["SZA", 5531258, "8ced041da2bed70d5715f0860956169b"],
  ["Sabrina Carpenter", 1176900, "4a9cdc7737e2a0e59b4917b47884b859"],
  ["Steve Lacy", 65574, "1ddf70d9445da4439a16bfea909d77f6"],
  ["Tame Impala", 134790, "879015e713cc6ad6ffaeec154c027505"],
  ["The Marías", 12607183, "9a81e875aa2689278b4ad8c385aacd12"],
  ["The Strokes", 569, "88e8ecd06aae5cd69d414af57a67f339"],
  ["Tyler, The Creator", 1194083, "5eceecd683beab6dd901a7931294a121"],
];

// Keep edition labels and non-Latin characters when comparing identities.
export const artIdentity = value => String(value || '').normalize('NFKD').toLowerCase()
  .replace(/\p{M}/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

const releaseKey = (name, artist) => JSON.stringify([artIdentity(artist), artIdentity(name)]);
export const artKey = (kind, name, artist = '') => `art3:${kind}:${releaseKey(name, kind === 'artist' ? '' : artist)}`;
// Keep browser lookups available to the synchronous HTML renderer. Returning
// to a profile can now render its cached images in the first HTML, too.
export const artworkCache = new Map();
export function cachedArt(kind, name, artist) {
  const known = cataloguePicture(kind, name, artist);
  if (usableImage(known)) return known;
  const entry = artworkCache.get(artKey(kind, name, artist));
  if (!entry || entry.until <= Date.now()) return undefined;
  return !entry.url || usableImage(entry.url) ? entry.url : undefined;
}

// A recent-play row can already carry the exact cover from its source. Reuse
// that reference when the same release appears in the library or timeline.
const sourceHosts = new Set(['i.scdn.co','lastfm.freetls.fastly.net','coverartarchive.org']);
export function rememberSourcePicture(kind, name, artist, url) {
  if (!usableImage(url) || !artIdentity(name) || (kind !== 'artist' && !artIdentity(artist))) return;
  const key = artKey(kind, name, artist);
  const previous = artworkCache.get(key);
  if (previous?.url === url && previous.until > Date.now()) return;
  try {
    const image = new URL(url);
    if (image.protocol !== 'https:' || image.port || image.username || image.password || image.search ||
        !(sourceHosts.has(image.hostname) || image.hostname.endsWith('.last.fm') || image.hostname.endsWith('.lst.fm'))) return;
    artworkCache.set(key, {url:image.href, until:Date.now()+7*864e5});
  } catch { /* Unknown or local addresses stay with their original row. */ }
}
const byRelease = new Map(releases.map(([artist, name, id, image]) => [releaseKey(name, artist), {id, image}]));
const byArtist = new Map(artists.map(([name, id, image]) => [artIdentity(name), {id, image}]));
const cdn = (type, hash) => hash ? `https://cdn-images.dzcdn.net/images/${type}/${hash}/500x500-000000-80-0-0.jpg` : '';

export const releaseArt = (name, artist) => cdn('cover', byRelease.get(releaseKey(name, artist))?.image);
export function cataloguePicture(kind, name, artist) {
  if (kind === 'artist') return cdn('artist', byArtist.get(artIdentity(name))?.image);
  return kind === 'album' ? releaseArt(name, artist) : '';
}

export function catalogueSource(kind, name, artist) {
  const item = kind === 'album' ? byRelease.get(releaseKey(name, artist)) : kind === 'artist' ? byArtist.get(artIdentity(name)) : null;
  return item ? `https://www.deezer.com/${kind}/${item.id}` : '';
}

// A CDN can rotate a URL between cataloguing and rendering. Share this short
// cooldown across subsequent renders so they immediately use the live lookup.
const failedUntil = new Map();
export function noteImageFailure(url) {
  const now = Date.now();
  for (const [key, until] of failedUntil) if (until <= now) failedUntil.delete(key);
  if (url) failedUntil.set(url, now + 5 * 60_000);
}
export function usableImage(url) {
  return !!url && !(failedUntil.get(url) > Date.now());
}

// Only resize known Deezer CDN renditions. Imported URLs, including signed
// provider links, must be requested exactly as supplied.
export function thumbnailSources(url, size) {
  if (!(size > 0 && size <= 96) || !/^https:\/\/[\w.-]+\.dzcdn\.net\/images\/(?:cover|artist)\/[a-f\d]{32}\/500x500-000000-80-0-0\.jpg$/i.test(url)) return '';
  return [120, 250, 500].map(pixels =>
    `${url.replace('/500x500-', `/${pixels}x${pixels}-`)} ${pixels}w`
  ).join(', ');
}
