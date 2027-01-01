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
const capDate = dirs.length ? dirs[dirs.length - 1] : '';
const dateRe = /^\d{4}(-\d{2}(-\d{2})?)?$/;
const rawLatest = new Map();
const merged = new Map();
const snapshots = [];
for (const date of dirs) {
  const file = path.join(snapshotsRoot, date, 'indicators.json');
  if (!fs.existsSync(file)) continue;
  const snapshot = JSON.parse(fs.readFileSync(file, 'utf8'));
  let added = 0;
  for (const ind of snapshot.indicators) {
    if (!merged.has(ind.id)) added += 1;
    let best = null;
    for (const s of ind.series || []) {
      const pts = s.points || [];
      for (let i = pts.length - 1; i >= 0; i--) {
        const d = String(pts[i]?.[0] ?? '');
        const dEnd = /^\d{4}$/.test(d) ? `${d}-12-31` : d;
        if (dateRe.test(d) && dEnd <= capDate) { if (!best || d > best) best = d; break; }
      }
    }
    rawLatest.set(ind.id, best);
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
  snapshots.push({ date, snapshotId: snapshot.snapshotId, retrievedAt: snapshot.retrievedAt, count: snapshot.indicators.length, added, total: merged.size });
}
const latest = snapshots[snapshots.length - 1];
// R101: registry source count + RAW-series freshness facts (same basis as the charts source ledger; read-only).
let sourceCount = null;
try {
  const reg = JSON.parse(fs.readFileSync(path.resolve(snapshotsRoot, '..', '..', 'data-sources', 'registry.json'), 'utf8'));
  sourceCount = Array.isArray(reg.sources) ? reg.sources.length : null;
} catch {}
const latestAll = [...rawLatest.values()].filter(Boolean).sort();
const freqCounts = {};
for (const ind of merged.values()) { const k = ind.frequency || 'unknown'; freqCounts[k] = (freqCounts[k] || 0) + 1; }
const freqOrder = ['daily', 'weekly', 'monthly', 'quarterly', 'annual'];
const freshness = {
  snapshotId: latest?.snapshotId || '',
  retrievedAt: latest?.retrievedAt || null,
  sourceCount,
  indicatorCount: merged.size,
  frequencies: [...freqOrder, ...Object.keys(freqCounts).filter((k) => !freqOrder.includes(k))].filter((k) => freqCounts[k]).map((k) => ({ key: k, count: freqCounts[k] })),
  latestObservation: { min: latestAll[0] || null, median: latestAll[Math.floor((latestAll.length - 1) / 2)] || null, max: latestAll[latestAll.length - 1] || null },
  snapshots
};
const out = {
  snapshotId: latest?.snapshotId || '',
  retrievedAt: latest?.retrievedAt || '',
  builtAt: new Date().toISOString(),
  sourceCount,
  freshness,
  snapshots,
  source: '51invest economic-data-observatory snapshots (CC BY 4.0; third-party series keep their own terms)',
  indicators: [...merged.values()]
};

fs.mkdirSync(path.join(root, 'data'), { recursive: true });
fs.writeFileSync(path.join(root, 'data', 'macro.json'), JSON.stringify(out));
console.log(`macro.json: ${out.indicators.length} indicators, ${(JSON.stringify(out).length / 1024).toFixed(0)} KB, latest snapshot ${out.snapshotId}, snapshots ${snapshots.map((s) => s.date).join(' + ')}`);