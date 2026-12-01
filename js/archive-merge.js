// Extended exports record the end of a play. Basic exports store an estimated
// start derived from a minute-resolution endTime. Last.fm logs a start time.
const MINUTE = 60_000;
const byTime = (a, b) => a.t - b.t;
const titleKey = row => JSON.stringify([row.artist, row.track].map(s => String(s || '').normalize('NFC').trim().toLowerCase()));
const extended = row => row.src === 'export' && row.skipped != null;
const startTime = row => extended(row) ? row.t - (row.ms || 0) : row.t;
const endTime = row => row.src === 'export' && !extended(row) ? row.t + (row.ms || 0) : row.t;

// Consume at most one reference occurrence per candidate. A title repeated
// later or a different song played on another service remains in the history.
function unmatched(reference, candidates, referenceTime, candidateTime, tolerance) {
  const index = new Map();
  for (const row of reference) {
    const key = titleKey(row);
    if (!index.has(key)) index.set(key, []);
    index.get(key).push(referenceTime(row));
  }
  const queues = new Map();
  for (const [key, times] of index) queues.set(key, { times: times.sort((a, b) => a - b), next: 0 });
  const remaining = [];
  for (const row of [...candidates].sort((a, b) => candidateTime(a) - candidateTime(b))) {
    const queue = queues.get(titleKey(row));
    const t = candidateTime(row);
    if (queue) {
      while (queue.next < queue.times.length && queue.times[queue.next] < t - tolerance) queue.next++;
      if (queue.next < queue.times.length && queue.times[queue.next] <= t + tolerance) {
        queue.next++;
        continue;
      }
    }
    remaining.push(row);
  }
  return remaining;
}

export function uniqueExportRows(rows) {
  const unique = new Map();
  for (const row of rows) {
    // Do not collapse adjacent repeated listens into one minute bucket.
    const key = JSON.stringify([titleKey(row), row.t, row.src, extended(row)]);
    unique.set(key, row);
  }
  const all = [...unique.values()];
  const detailed = all.filter(extended);
  if (!detailed.length) return all.sort(byTime);
  const basic = all.filter(row => !extended(row));
  // Basic endTime omits seconds. Match the same track in the same end minute.
  const minute = row => Math.floor(endTime(row) / MINUTE);
  return detailed.concat(unmatched(detailed, basic, minute, minute, 0)).sort(byTime);
}

export function combineExports(previous, incoming) {
  if (!previous?.rows?.length) return incoming;
  if ((previous.kind === 'listenbrainz') !== (incoming.kind === 'listenbrainz')) {
    throw new Error('Choose files from the same service as your saved export, or remove that export in Data & settings first.');
  }
  const rows = uniqueExportRows([...previous.rows, ...incoming.rows]);
  const hasDetails = rows.some(extended);
  return { ...incoming, rows, extended: hasDetails, kind: incoming.kind === 'listenbrainz' ? incoming.kind : hasDetails ? 'extended' : 'basic',
    from: rows[0].t, to: rows[rows.length - 1].t };
}

export function combineListeningRows(archive) {
  const exported = archive?.export?.rows || [];
  const live = archive?.live?.rows || [];
  if (!exported.length) return live;
  if (!live.length) return exported;
  // A file's first and last dates are observations, not an assertion that it
  // includes every play in between. Only matching events give way to the export.
  const timestamp = archive.live.source === 'spotify' ? endTime : startTime;
  return exported.concat(unmatched(exported, live, timestamp, row => row.t, MINUTE)).sort(byTime);
}
