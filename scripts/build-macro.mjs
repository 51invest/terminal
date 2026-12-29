// Build macro dashboard dataset from the existing 51invest observatory snapshot.
// Usage: node scripts/build-macro.mjs [path-to-indicators.json]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const defaultSnapshot = 'C:/Users/chenhua/Desktop/51invest/content/economic-data-observatory/data/snapshots/2026-12-22/indicators.json';
const src = process.argv[2] || process.env.OBSERVATORY_SNAPSHOT || defaultSnapshot;
const snapshot = JSON.parse(fs.readFileSync(src, 'utf8'));

const out = {
  snapshotId: snapshot.snapshotId,
  retrievedAt: snapshot.retrievedAt,
  builtAt: new Date().toISOString(),
  source: '51invest economic-data-observatory snapshot (CC BY 4.0; third-party series keep their own terms)',
  indicators: snapshot.indicators.map((ind) => ({
    ...ind,
    // make sure series always exists
    series: (ind.series || []).map((s) => ({
      key: s.key,
      nameZh: s.nameZh || s.key,
      nameEn: s.nameEn || s.key,
      unitZh: s.unitZh || ind.unitZh,
      unitEn: s.unitEn || ind.unitEn,
      points: (s.points || []).filter((p) => p && p[1] != null && p[1] !== 0 && !Number.isNaN(Number(p[1])))
    }))
  }))
};

fs.mkdirSync(path.join(root, 'data'), { recursive: true });
fs.writeFileSync(path.join(root, 'data', 'macro.json'), JSON.stringify(out));
console.log(`macro.json: ${out.indicators.length} indicators, ${(JSON.stringify(out).length / 1024).toFixed(0)} KB, snapshot ${out.snapshotId}`);
