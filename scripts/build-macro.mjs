// Build Terminal dataset from all 51invest observatory snapshots (append-only merge by indicator id).
// Usage: node scripts/build-macro.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const snapshotsRoot = 'C:/Users/chenhua/Desktop/51invest/content/economic-data-observatory/data/snapshots';

const dirs = fs.readdirSync(snapshotsRoot, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)
  .sort();
const merged = new Map();
const snapshots = [];
for (const date of dirs) {
  const file = path.join(snapshotsRoot, date, 'indicators.json');
  if (!fs.existsSync(file)) continue;
  const snapshot = JSON.parse(fs.readFileSync(file, 'utf8'));
  snapshots.push({ date, snapshotId: snapshot.snapshotId, retrievedAt: snapshot.retrievedAt, count: snapshot.indicators.length });
  for (const ind of snapshot.indicators) {
    merged.set(ind.id, {
      ...ind,
      snapshotId: snapshot.snapshotId,
      series: (ind.series || []).map((s) => ({
        key: s.key,
        nameZh: s.nameZh || s.key,
        nameEn: s.nameEn || s.key,
        unitZh: s.unitZh || ind.unitZh,
        unitEn: s.unitEn || ind.unitEn,
        points: (s.points || []).filter((p) => p && p[1] != null && p[1] !== 0 && !Number.isNaN(Number(p[1])))
      }))
    });
  }
}
const latest = snapshots[snapshots.length - 1];
const out = {
  snapshotId: latest?.snapshotId || '',
  retrievedAt: latest?.retrievedAt || '',
  builtAt: new Date().toISOString(),
  snapshots,
  source: '51invest economic-data-observatory snapshots (CC BY 4.0; third-party series keep their own terms)',
  indicators: [...merged.values()]
};

fs.mkdirSync(path.join(root, 'data'), { recursive: true });
fs.writeFileSync(path.join(root, 'data', 'macro.json'), JSON.stringify(out));
console.log(`macro.json: ${out.indicators.length} indicators, ${(JSON.stringify(out).length / 1024).toFixed(0)} KB, latest snapshot ${out.snapshotId}, snapshots ${snapshots.map((s) => s.date).join(' + ')}`);