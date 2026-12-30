// Build a compact curiosity index + lazy 24-card chunks (curiosity + research note joined by slug).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WORKSPACE = path.resolve(DIR, '..', '..', '..');
const notesPath = fs.existsSync(path.join(DIR, 'data', 'research-notes.json'))
  ? path.join(DIR, 'data', 'research-notes.json')
  : path.join(WORKSPACE, 'content', 'economic-data-observatory', 'data', 'research-notes.json');
const curios = JSON.parse(fs.readFileSync(path.join(DIR, 'data', 'curiosities.json'), 'utf8'));
const notes = JSON.parse(fs.readFileSync(notesPath, 'utf8'));
const noteBySlug = new Map((notes.notes || []).map((n) => [n.slug, n]));
const all = (curios.curiosities || []).map((c) => ({ c, n: noteBySlug.get(c.slug) || null }));
const CHUNK = 24;
const outDir = path.join(DIR, 'data', 'curiosity-cards');
fs.mkdirSync(outDir, { recursive: true });
for (const f of fs.readdirSync(outDir)) if (f.endsWith('.json')) fs.unlinkSync(path.join(outDir, f));
const chunks = [];
const items = [];
for (let i = 0; i < all.length; i += CHUNK) {
  const chunkIdx = Math.floor(i / CHUNK);
  const file = `curiosity-cards/part-${String(chunkIdx).padStart(2, '0')}.json`;
  const slice = all.slice(i, i + CHUNK);
  const payload = { part: chunkIdx, count: slice.length, cards: slice };
  const text = JSON.stringify(payload);
  fs.writeFileSync(path.join(DIR, 'data', file), text, 'utf8');
  chunks.push({ part: chunkIdx, file, count: slice.length, bytes: Buffer.byteLength(text) });
  for (const { c, n } of slice) {
    items.push({
      slug: c.slug, titleZh: c.titleZh, titleEn: c.titleEn || '', indicatorA: c.indicatorA, indicatorB: c.indicatorB,
      correlation: c.correlation ?? null, grade: n?.grade || c.grade || 'unknown', gradeZh: n?.gradeZh || c.gradeZh || '未分级',
      period: c.period || '', sourceA: c.sourceA || '', sourceB: c.sourceB || '', chunk: chunkIdx
    });
  }
}
const grades = {};
for (const it of items) grades[it.grade] = (grades[it.grade] || 0) + 1;
const index = { schema: 'terminal-curiosity-index/v1', generatedAt: new Date().toISOString(), count: items.length, chunkSize: CHUNK, grades, chunks, items };
const idxText = JSON.stringify(index);
fs.writeFileSync(path.join(DIR, 'data', 'curiosity-index.json'), idxText, 'utf8');
console.log('curiosity index', items.length, 'bytes', Buffer.byteLength(idxText), 'chunks', chunks.length, 'maxChunkKB', Math.max(...chunks.map((x) => Math.round(x.bytes / 1024))), 'grades', grades);