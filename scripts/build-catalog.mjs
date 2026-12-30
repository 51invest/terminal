// Build lightweight catalog + lazy series shards alongside the compatible macro.json.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const macro = JSON.parse(fs.readFileSync(path.join(DIR, 'data', 'macro.json'), 'utf8'));
const catalog = [];
const buckets = new Map();
for (const ind of macro.indicators) {
  const s0 = ind.series?.[0];
  const pts = (s0?.points || []).slice(-12);
  catalog.push({ id: ind.id, titleZh: ind.titleZh, titleEn: ind.titleEn, group: ind.group, sourceId: ind.sourceId, frequency: ind.frequency, unitZh: ind.unitZh, unitEn: ind.unitEn, latest: pts.length ? pts.at(-1) : null, spark: pts.map((p) => p[1]) });
  const key = `${ind.group || 'other'}`;
  if (!buckets.has(key)) buckets.set(key, []);
  buckets.get(key).push(ind);
}
const outDir = path.join(DIR, 'data', 'series'); fs.mkdirSync(outDir, { recursive: true });
for (const f of fs.readdirSync(outDir)) if (f.endsWith('.json')) fs.unlinkSync(path.join(outDir, f));
let shardCount = 0; const index = [];
for (const [group, arr] of buckets) {
  let part = 1, cur = [], size = 0;
  const flush = () => { if (!cur.length) return; const name = `${group}-${String(part).padStart(2, '0')}.json`; const payload = { group, part, indicators: cur }; const text = JSON.stringify(payload); fs.writeFileSync(path.join(outDir, name), text, 'utf8'); index.push({ group, part, file: `series/${name}`, count: cur.length, bytes: Buffer.byteLength(text) }); shardCount++; part++; cur = []; size = 0; };
  for (const ind of arr) { const b = JSON.stringify(ind).length; if (size + b > 650000 && cur.length) flush(); cur.push(ind); size += b; }
  flush();
}
const catText = JSON.stringify({ schema: 'terminal-catalog/v1', generatedAt: new Date().toISOString(), count: catalog.length, snapshotId: macro.snapshotId, shards: index, indicators: catalog });
fs.writeFileSync(path.join(DIR, 'data', 'catalog.json'), catText, 'utf8');
fs.writeFileSync(path.join(DIR, 'data', 'catalog-manifest.json'), JSON.stringify({ count: catalog.length, shards: index }, null, 2) + '\n', 'utf8');
console.log('catalog', catalog.length, 'bytes', Buffer.byteLength(catText), 'shards', shardCount, index.map((x) => `${x.file}:${Math.round(x.bytes / 1024)}KB`).join(' '));