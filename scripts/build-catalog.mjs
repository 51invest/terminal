// Build compact first-screen catalog (metadata + sparkline) and lazy series shards.
// Terminal boot loads only catalog.json (<600 KB); full series are fetched per shard on demand.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const macro = JSON.parse(fs.readFileSync(path.join(DIR, 'data', 'macro.json'), 'utf8'));
const outDir = path.join(DIR, 'data', 'series');
fs.mkdirSync(outDir, { recursive: true });
for (const f of fs.readdirSync(outDir)) if (f.endsWith('.json')) fs.unlinkSync(path.join(outDir, f));

const buckets = new Map();
for (const ind of macro.indicators) {
  const key = `${ind.group || 'other'}`;
  if (!buckets.has(key)) buckets.set(key, []);
  buckets.get(key).push(ind);
}

const files = [];
const shardByInd = new Map();
let shardIndex = 0;
for (const [group, arr] of buckets) {
  let part = 1, cur = [], size = 0;
  const flush = () => {
    if (!cur.length) return;
    const name = `${group}-${String(part).padStart(2, '0')}.json`;
    const text = JSON.stringify({ group, part, indicators: cur });
    fs.writeFileSync(path.join(outDir, name), text, 'utf8');
    const idx = shardIndex++;
    for (const ind of cur) shardByInd.set(ind.id, idx);
    files.push(`series/${name}`);
    cur = []; size = 0; part++;
  };
  for (const ind of arr) {
    const b = JSON.stringify(ind).length;
    if (size + b > 650000 && cur.length) flush();
    cur.push(ind); size += b;
  }
  flush();
}

function parseDate(d) {
  return /^\d{4}$/.test(String(d)) ? Date.UTC(Number(d), 0, 1) : Date.parse(`${d}T00:00:00Z`);
}
function calcStats(ind) {
  const pts = (ind.series?.[0]?.points || [])
    .filter((p) => p && p[1] != null && !Number.isNaN(Number(p[1])))
    .map((p) => [String(p[0]), Number(p[1])]);
  if (!pts.length) return { latestDate: '', latestVal: null, changeAbs: null, changePct: null, spark: [] };
  const latest = pts[pts.length - 1];
  const cutoff = parseDate(latest[0]) - 365 * 86400000;
  let base = null;
  for (let i = pts.length - 2; i >= 0; i--) {
    if (parseDate(pts[i][0]) <= cutoff) { base = pts[i]; break; }
  }
  if (!base && pts.length > 1) base = pts[0];
  const changeAbs = base ? latest[1] - base[1] : null;
  const changePct = base && base[1] !== 0 ? (latest[1] - base[1]) / Math.abs(base[1]) * 100 : null;
  const spark = pts.slice(-10).map((p) => Number(p[1]));
  return { latestDate: latest[0], latestVal: latest[1], changeAbs, changePct, spark };
}

const sourceList = [];
const sourceIndex = new Map();
for (const ind of macro.indicators) {
  const key = ind.sourceId || ind.sourceZh || 'unknown';
  if (!sourceIndex.has(key)) {
    sourceIndex.set(key, sourceList.length);
    sourceList.push([ind.sourceId || '', ind.sourceZh || '', ind.sourceUrl || '']);
  }
}
const rows = macro.indicators.map((ind) => {
  const st = calcStats(ind);
  const srcKey = ind.sourceId || ind.sourceZh || 'unknown';
  return [
    ind.id,
    ind.titleZh || ind.titleEn || ind.id,
    ind.group || '',
    sourceIndex.get(srcKey) ?? 0,
    ind.frequency || '',
    ind.unitZh || '',
    st.latestDate,
    st.latestVal,
    st.changeAbs,
    st.changePct,
    shardByInd.get(ind.id) ?? 0,
    st.spark
  ];
});

const catalog = {
  schema: 'terminal-catalog/v3',
  generatedAt: new Date().toISOString(),
  snapshotId: macro.snapshotId,
  retrievedAt: macro.retrievedAt || '',
  count: rows.length,
  files,
  sources: sourceList,
  rows
};
const catText = JSON.stringify(catalog);
fs.writeFileSync(path.join(DIR, 'data', 'catalog.json'), catText, 'utf8');
const manifest = {
  schema: 'terminal-catalog/v2',
  count: rows.length,
  files: files.map((f) => {
    const p = path.join(DIR, 'data', f);
    const j = JSON.parse(fs.readFileSync(p, 'utf8'));
    return { file: f, count: j.indicators.length, bytes: fs.statSync(p).size };
  })
};
fs.writeFileSync(path.join(DIR, 'data', 'catalog-manifest.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8');
console.log('catalog', rows.length, 'bytes', Buffer.byteLength(catText), 'shards', files.length, 'maxShardKB', Math.max(...manifest.files.map((x) => Math.round(x.bytes / 1024))));