/* 51invest Terminal Lab — standalone prototype app (vanilla ES module, no external runtime) */

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const toTs = (d) => /^\d{4}$/.test(String(d)) ? new Date(`${d}-01-01T00:00:00Z`).getTime() : new Date(`${d}T00:00:00Z`).getTime();
const PALETTES = {
  vivid: ['var(--chart-1)', 'var(--chart-2)', 'var(--chart-3)', 'var(--chart-4)', 'var(--chart-5)', 'var(--chart-6)'],
  ocean: ['var(--chart-7)', 'var(--chart-8)', 'var(--chart-9)', 'var(--chart-10)', 'var(--chart-1)'],
  sunset: ['var(--chart-11)', 'var(--chart-2)', 'var(--chart-12)', 'var(--chart-4)', 'var(--chart-5)'],
  forest: ['var(--chart-3)', 'var(--chart-10)', 'var(--chart-13)', 'var(--chart-8)', 'var(--chart-14)']
};
const paletteColors = (name) => PALETTES[name] || PALETTES.vivid;

/* ---------- R101–R104: local storage, language helpers, tabs, preferences, recents ---------- */
const PREF_KEY = 'tw-prefs';
const TABS_KEY = 'tw-tabs';
const RECENT_KEY = 'tw-recent';
const MAX_TABS = 8;
const MAX_RECENT = 12;
const DEFAULT_COMPARE_IDS = ['price-eggs', 'price-coffee', 'price-gasoline', 'wage-ahe', 'us-cpi-yoy', 'us-unemployment'];
const PREF_DEFAULTS = {
  exploreRange: 'ALL', explorePalette: 'vivid', exploreType: 'area',
  pairingIds: null, pairingCat: 'all',
  worldGroup: 'all', worldFreq: 'all', worldTheme: 'all',
  curiosityGrade: 'all'
};
const uiLang = () => { try { return localStorage.getItem('tw-lang') === 'en' ? 'en' : 'zh'; } catch { return 'zh'; } };
const L = (zh, en) => (uiLang() === 'en' ? en : zh);

function defaultPrefs() { return { ...PREF_DEFAULTS, pairingIds: null }; }
function loadPrefs() {
  try {
    const raw = JSON.parse(localStorage.getItem(PREF_KEY) || 'null');
    if (!raw || typeof raw !== 'object') return defaultPrefs();
    const p = defaultPrefs();
    if (['ALL', '1Y', '3Y', '5Y', '10Y', '30Y'].includes(raw.exploreRange)) p.exploreRange = raw.exploreRange;
    if (['vivid', 'ocean', 'sunset', 'forest'].includes(raw.explorePalette)) p.explorePalette = raw.explorePalette;
    if (['line', 'area', 'bar'].includes(raw.exploreType)) p.exploreType = raw.exploreType;
    if (Array.isArray(raw.pairingIds)) p.pairingIds = raw.pairingIds.filter((x) => typeof x === 'string').slice(0, 10);
    if (typeof raw.pairingCat === 'string' && raw.pairingCat) p.pairingCat = raw.pairingCat;
    if (['all', 'daily', 'weekly', 'monthly', 'quarterly', 'annual'].includes(raw.worldFreq)) p.worldFreq = raw.worldFreq;
    if (typeof raw.worldGroup === 'string' && raw.worldGroup) p.worldGroup = raw.worldGroup;
    if (typeof raw.worldTheme === 'string' && raw.worldTheme) p.worldTheme = raw.worldTheme;
    if (['all', 'contemporaneous', 'descriptive', 'lead-signal'].includes(raw.curiosityGrade)) p.curiosityGrade = raw.curiosityGrade;
    return p;
  } catch { return defaultPrefs(); }
}
function savePrefs() { try { localStorage.setItem(PREF_KEY, JSON.stringify(state.prefs)); } catch {} }

function loadTabs() {
  try {
    const raw = JSON.parse(localStorage.getItem(TABS_KEY) || 'null');
    if (!raw || !Array.isArray(raw.items)) return [];
    return raw.items
      .filter((t) => t && typeof t.hash === 'string' && typeof t.label === 'string')
      .slice(0, MAX_TABS)
      .map((t, i) => ({ id: String(t.id || `tab${i}`), hash: normalizeHash(t.hash), label: t.label, sub: String(t.sub || ''), createdAt: Number(t.createdAt) || 0 }));
  } catch { return []; }
}
function saveTabs() { try { localStorage.setItem(TABS_KEY, JSON.stringify({ v: 1, items: state.tabs })); } catch {} }
function loadRecent() {
  try {
    const raw = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
    return Array.isArray(raw) ? raw.filter((x) => x && typeof x.hash === 'string' && typeof x.label === 'string').slice(0, MAX_RECENT) : [];
  } catch { return []; }
}
function saveRecent() { try { localStorage.setItem(RECENT_KEY, JSON.stringify(state.recent)); } catch {} }
function recordRecent(type, id, label, hash) {
  if (!label || !hash) return;
  const entry = { type, id, label, hash: normalizeHash(hash), ts: Date.now() };
  state.recent = [entry, ...(state.recent || []).filter((x) => !(x.type === type && x.id === id))].slice(0, MAX_RECENT);
  saveRecent();
}

const state = {
  macro: null,
  curiosities: null,
  curiosityIndex: null,
  curiosityCards: new Map(),
  curiosityChunks: new Map(),
  curiosityChunkPromises: new Map(),
  curiosityLimit: 24,
  curiosityGrade: 'all',
  curiosityQuery: '',
  rooms: null,
  watch: loadWatch(),
  tabs: loadTabs(),
  prefs: loadPrefs(),
  recent: loadRecent(),
  macroGroup: 'all',
  macroQuery: '',
  dcfInputs: null,
  bondInputs: { face: 100, coupon: 4.5, years: 10, ytm: 4.2, freq: 2 },
  portfolioWeights: { nasdaq: 40, brent: 20, usdcny: 20, usdjpy: 20 },
  paletteItems: [],
  paletteIndex: 0,
  paletteMode: 'search',
  commandItems: [],
  explore: { datasetId: 'life-expectancy', range: 'ALL', palette: 'vivid', chartType: 'area', selectedSeries: null },
  worldGroup: 'all', worldTheme: 'all', worldFreq: 'all', worldQuery: '', worldLimit: 48,
  roomQuery: '', sourceQuery: '',
  compareIds: DEFAULT_COMPARE_IDS.slice(), compareCat: 'all', compareQuery: ''
};
state.byId = new Map();
state.shardFiles = [];
state.loadedShards = new Map();
state.shardPromises = new Map();
const DATA_VER = '20270101d';

/* ---------- R82: URL state & share helpers ---------- */
function updateHashQuery(path, params) {
  const qs = params.toString();
  const target = `#${path}${qs ? '?' + qs : ''}`;
  try { history.replaceState(null, '', target); } catch {}
}
async function copyCurrentLink() {
  const url = location.href;
  try { await navigator.clipboard.writeText(url); toast('已复制当前视图链接'); }
  catch { window.prompt('复制当前视图链接：', url); }
}
function goHash(hash) {
  if (location.hash === hash) renderRoute();
  else location.hash = hash;
}

function hydrateCatalog(cat) {
  const sources = cat.sources || [];
  const indicators = cat.rows.map((r) => {
    const vals = Array.isArray(r[11]) ? r[11].map(Number).filter((v) => !Number.isNaN(v)) : [];
    const points = vals.map((v, i) => [String(i), v]);
    const min = vals.length ? Math.min(...vals) : null;
    const max = vals.length ? Math.max(...vals) : null;
    const changeAbs = r[8];
    const src = sources[r[3]] || ['', '', ''];
    return {
      id: r[0], titleZh: r[1], titleEn: '', group: r[2], sourceId: src[0], sourceZh: src[1], sourceUrl: src[2],
      frequency: r[4], unitZh: r[5], unitEn: '',
      series: [{ key: 'spark', nameZh: '', points }],
      _stub: true, _shard: r[10],
      _stats: { latest: r[6] ? [r[6], r[7]] : null, prev: null, base: null, hasYear: changeAbs != null, changeAbs, changePct: r[9], min, max, points }
    };
  });
  state.macro = { snapshotId: cat.snapshotId, retrievedAt: cat.retrievedAt || '', freshness: cat.freshness || null, indicators };
  state.shardFiles = cat.files || [];
  state.byId = new Map(indicators.map((x, i) => [x.id, i]));
  state.loadedShards = new Map();
  state.shardPromises = new Map();
  applyStoredPrefs();
}

function applyStoredPrefs() {
  const p = state.prefs;
  if (!p) return;
  state.explore.range = p.exploreRange || 'ALL';
  state.explore.palette = p.explorePalette || 'vivid';
  state.explore.chartType = p.exploreType || 'area';
  if (p.pairingCat) state.compareCat = p.pairingCat;
  if (Array.isArray(p.pairingIds) && p.pairingIds.length >= 2) {
    const valid = p.pairingIds.filter((id) => state.byId.has(id));
    if (valid.length >= 2) state.compareIds = valid.slice(0, 10);
  }
  state.worldGroup = p.worldGroup || 'all';
  state.worldFreq = p.worldFreq || 'all';
  state.worldTheme = p.worldTheme || 'all';
  state.curiosityGrade = p.curiosityGrade || 'all';
}

async function ensureShard(idx) {
  if (state.loadedShards.has(idx)) return;
  if (state.shardPromises.has(idx)) return state.shardPromises.get(idx);
  const file = state.shardFiles[idx];
  if (!file) throw new Error(`missing shard ${idx}`);
  const p = fetch(`data/${file}?v=${DATA_VER}`).then((r) => { if (!r.ok) throw new Error(`shard ${r.status}`); return r.json(); }).then((j) => {
    for (const full of j.indicators || []) {
      const i = state.byId.get(full.id);
      if (i !== undefined) { full.titleEn = full.titleEn || ''; state.macro.indicators[i] = full; }
    }
    state.loadedShards.set(idx, true);
  }).catch((e) => { state.shardPromises.delete(idx); throw e; });
  state.shardPromises.set(idx, p);
  return p;
}

async function ensureIndicator(id) {
  const i = state.byId.get(id);
  const ind = i !== undefined ? state.macro.indicators[i] : null;
  if (!ind) return null;
  if (!ind._stub) return ind;
  await ensureShard(ind._shard);
  return state.macro.indicators[state.byId.get(id)] || ind;
}

async function ensureIdsLoaded(ids) {
  const set = new Set();
  for (const id of ids) {
    const ind = state.macro.indicators[state.byId.get(id)];
    if (ind?._stub) set.add(ind._shard);
  }
  await Promise.all([...set].map((idx) => ensureShard(idx)));
}

async function ensureAllShards() {
  await Promise.all(state.shardFiles.map((_, idx) => ensureShard(idx)));
}

async function ensureRooms() {
  if (state.rooms) return;
  state.rooms = await fetch(`data/rooms.json?v=${DATA_VER}`).then((r) => r.ok ? r.json() : { rooms: [] }).catch(() => ({ rooms: [] }));
}

async function ensureCuriosities() {
  if (state.curiosities) return;
  state.curiosities = await fetch(`data/curiosities.json?v=${DATA_VER}`).then((r) => r.ok ? r.json() : { curiosities: [] }).catch(() => ({ curiosities: [] }));
}

async function ensureCuriosityIndex() {
  if (state.curiosityIndex) return;
  state.curiosityIndex = await fetch(`data/curiosity-index.json?v=${DATA_VER}`).then((r) => { if (!r.ok) throw new Error(`curiosity index ${r.status}`); return r.json(); });
}

async function ensureCuriosityCards(items) {
  if (!items.length) return;
  const need = [];
  for (const idx of new Set(items.map((x) => x.chunk))) {
    if (state.curiosityChunks.has(idx)) continue;
    if (state.curiosityChunkPromises.has(idx)) { need.push(state.curiosityChunkPromises.get(idx)); continue; }
    const meta = state.curiosityIndex.chunks.find((c) => c.part === idx) || state.curiosityIndex.chunks[idx];
    if (!meta) continue;
    const p = fetch(`data/${meta.file}?v=${DATA_VER}`).then((r) => { if (!r.ok) throw new Error(`curiosity chunk ${r.status}`); return r.json(); }).then((j) => {
      for (const card of j.cards || []) state.curiosityCards.set(card.c.slug, card);
      state.curiosityChunks.set(idx, true);
    }).catch((e) => { state.curiosityChunkPromises.delete(idx); throw e; });
    state.curiosityChunkPromises.set(idx, p);
    need.push(p);
  }
  await Promise.all(need);
  await ensureIdsLoaded(items.flatMap((x) => [x.indicatorA, x.indicatorB]));
}

function loadWatch() {
  try { const w = JSON.parse(localStorage.getItem('tw-watch')) || {}; return { indicators: Array.isArray(w.indicators) ? w.indicators : [] }; }
  catch { return { indicators: [] }; }
}
function saveWatch() { try { localStorage.setItem('tw-watch', JSON.stringify(state.watch)); } catch {} }
function toast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => { el.hidden = true; }, 1800);
}

/* ---------- formatting ---------- */
const fmt = (v, d = 2) => (v == null || Number.isNaN(Number(v))) ? '—' : Number(v).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
const fmtVal = (v, d = 2) => {
  if (v == null || Number.isNaN(Number(v))) return '—';
  const n = Number(v);
  if (Math.abs(n) >= 10000) return Math.round(n).toLocaleString('en-US');
  if (Math.abs(n) < 0.01 && n !== 0) return fmt(n, 4);
  return fmt(n, Math.min(d, 2) === d ? d : 2);
};
const fmtSigned = (v, d = 2) => (v == null || Number.isNaN(Number(v))) ? '—' : `${v > 0 ? '+' : ''}${fmt(v, d)}`;
const fmtBig = (v) => {
  if (v == null || Number.isNaN(Number(v))) return '—';
  const n = Number(v);
  const a = Math.abs(n);
  if (a >= 1e12) return `$${fmt(n / 1e12, 2)}T`;
  if (a >= 1e9) return `$${fmt(n / 1e9, 1)}B`;
  if (a >= 1e6) return `$${fmt(n / 1e6, 0)}M`;
  return `$${fmt(n, 0)}`;
};
const fmtShares = (v) => (v == null ? '—' : `${fmt(v / 1e8, 1)} 亿股`);
const pctChange = (ind, stats) => {
  if (!stats.hasYear) return '—';
  const isPctUnit = String(ind.unitZh || '').includes('%');
  if (isPctUnit) return `${fmtSigned(stats.changeAbs)} pp`;
  if (String(ind.unitZh || '').includes('千人')) return `${fmtSigned(stats.changeAbs, 1)} 千人`;
  if (!stats.changePct && stats.changePct !== 0) return `${fmtSigned(stats.changeAbs)}`;
  return `${stats.changePct > 0 ? '+' : ''}${fmt(stats.changePct)}%`;
};
const trendClass = (v) => v > 0 ? 'up' : v < 0 ? 'down' : '';

/* ---------- indicator stats ---------- */
function seriesStats(ind) {
  if (ind?._stub && ind._stats) return { ...ind._stats, points: ind._stats.points || ind.series?.[0]?.points || [] };
  const s = ind.series?.[0];
  const all = (s?.points || []).filter((p) => p && p[1] != null && !Number.isNaN(Number(p[1])));
  if (!all.length) return { latest: null, prev: null, hasYear: false, min: null, max: null, points: [] };
  const latest = all[all.length - 1];
  const prev = all.length > 1 ? all[all.length - 2] : null;
  const lastDate = toTs(latest[0]);
  const cutoff = lastDate - 365 * 86400000;
  let base = null;
  for (let i = all.length - 2; i >= 0; i--) {
    if (toTs(all[i][0]) <= cutoff) { base = all[i]; break; }
  }
  if (!base && all.length > 1) base = all[0];
  const changeAbs = base ? latest[1] - base[1] : null;
  const changePct = base && base[1] !== 0 ? (latest[1] - base[1]) / Math.abs(base[1]) * 100 : null;
  const vals = all.map((p) => Number(p[1]));
  return { latest, prev, base, hasYear: !!base, changeAbs, changePct, min: Math.min(...vals), max: Math.max(...vals), points: all };
}

/* ---------- SVG charts ---------- */
let gradSeq = 0;
function sparklineSVG(points, { w = 108, h = 34, trend = '', area = true, color = '' } = {}) {
  if (!points || points.length < 2) return '';
  const vals = points.map((p) => Number(p[1]));
  const min = Math.min(...vals), max = Math.max(...vals);
  const span = max - min || 1;
  // downsample to <= 90 points
  const step = Math.max(1, Math.ceil(points.length / 90));
  const sampled = points.filter((_, i) => i % step === 0 || i === points.length - 1);
  const n = sampled.length;
  const x = (i) => (i / (n - 1)) * w;
  const y = (v) => h - 3 - ((v - min) / span) * (h - 6);
  const d = sampled.map((p, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(Number(p[1])).toFixed(1)}`).join(' ');
  const areaD = `${d} L${w},${h} L0,${h} Z`;
  const id = `sg${++gradSeq}`;
  return `<svg class="spark ${trend}"${color ? ` style="color:${color}"` : ''} width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true">
    <defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="currentColor" stop-opacity="0.22"/><stop offset="100%" stop-color="currentColor" stop-opacity="0"/></linearGradient></defs>
    ${area ? `<path d="${areaD}" fill="url(#${id})"/>` : ''}
    <path d="${d}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/>
  </svg>`;
}

function lineChartSVG(points, { height = 300, width = 900, color = 'var(--accent)', showArea = true, yFormat = (v) => fmtVal(v), zeroLine = false } = {}) {
  const pts = points.filter((p) => p && p[1] != null && !Number.isNaN(Number(p[1]))).map((p) => [p[0], Number(p[1])]);
  if (pts.length < 2) return '<div class="muted" style="padding:30px 0">数据不足</div>';
  const m = { l: 56, r: 14, t: 16, b: 28 };
  const pw = width - m.l - m.r, ph = height - m.t - m.b;
  const vals = pts.map((p) => p[1]);
  let min = Math.min(...vals), max = Math.max(...vals);
  if (zeroLine) { min = Math.min(min, 0); max = Math.max(max, 0); }
  if (min === max) { min -= 1; max += 1; }
  const pad = (max - min) * 0.08;
  min -= pad; max += pad;
  const t0 = new Date(`${pts[0][0]}T00:00:00Z`).getTime();
  const t1 = new Date(`${pts[pts.length - 1][0]}T00:00:00Z`).getTime();
  const tspan = t1 - t0 || 1;
  const X = (d) => m.l + ((new Date(`${d}T00:00:00Z`).getTime() - t0) / tspan) * pw;
  const Y = (v) => m.t + (1 - (v - min) / (max - min)) * ph;
  const path = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${X(p[0]).toFixed(1)},${Y(p[1]).toFixed(1)}`).join(' ');
  const baseY = Y(Math.max(min, Math.min(max, 0)));
  const areaD = `${path} L${X(pts[pts.length - 1][0]).toFixed(1)},${m.t + ph} L${X(pts[0][0]).toFixed(1)},${m.t + ph} Z`;
  const ticks = 4;
  const grid = [];
  for (let i = 0; i <= ticks; i++) {
    const v = min + (max - min) * (i / ticks);
    const yy = Y(v);
    grid.push(`<line x1="${m.l}" x2="${width - m.r}" y1="${yy.toFixed(1)}" y2="${yy.toFixed(1)}" stroke="var(--grid-line)" stroke-width="1"/>`);
    grid.push(`<text x="${m.l - 8}" y="${(yy + 3.5).toFixed(1)}" text-anchor="end" font-size="10" fill="var(--muted)" font-family="var(--font-mono)">${esc(yFormat(v))}</text>`);
  }
  // x ticks
  const xticks = [];
  const nX = 5;
  for (let i = 0; i < nX; i++) {
    const idx = Math.round((pts.length - 1) * (i / (nX - 1)));
    const p = pts[idx];
    const anchor = i === 0 ? 'start' : i === nX - 1 ? 'end' : 'middle';
    xticks.push(`<text x="${X(p[0]).toFixed(1)}" y="${height - 8}" text-anchor="${anchor}" font-size="10" fill="var(--muted)" font-family="var(--font-mono)">${esc(p[0].slice(0, 7))}</text>`);
  }
  const gid = `lg${++gradSeq}`;
  return `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="折线图" data-line-chart>
    <defs><linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="${color}" stop-opacity="0.22"/><stop offset="100%" stop-color="${color}" stop-opacity="0"/></linearGradient></defs>
    ${grid.join('')}
    ${showArea ? `<path d="${areaD}" fill="url(#${gid})"/>` : ''}
    ${zeroLine ? `<line x1="${m.l}" x2="${width - m.r}" y1="${baseY.toFixed(1)}" y2="${baseY.toFixed(1)}" stroke="var(--muted)" stroke-width="1" stroke-dasharray="3 4" opacity="0.6"/>` : ''}
    ${xticks.join('')}
    <path d="${path}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>
    <circle cx="${X(pts[pts.length - 1][0]).toFixed(1)}" cy="${Y(pts[pts.length - 1][1]).toFixed(1)}" r="3.5" fill="${color}"/>
    <line class="hover-line" x1="0" x2="0" y1="${m.t}" y2="${m.t + ph}" stroke="var(--accent)" stroke-width="1" stroke-dasharray="3 3" opacity="0"/>
    <circle class="hover-dot" cx="0" cy="0" r="4" fill="${color}" stroke="var(--surface)" stroke-width="2" opacity="0"/>
    <rect class="hover-rect" x="${m.l}" y="${m.t}" width="${pw}" height="${ph}" fill="transparent"/>
  </svg>`;
}

function attachLineChartHover(container, points, { yFormat = (v) => fmtVal(v), color = 'var(--accent)' } = {}) {
  const box = container.querySelector('.chart-box');
  if (!box) return;
  const svg = box.querySelector('svg');
  if (!svg) return;
  const pts = points.filter((p) => p && p[1] != null && !Number.isNaN(Number(p[1]))).map((p) => [p[0], Number(p[1])]);
  if (pts.length < 2) return;
  const W = 900, H = Number(svg.getAttribute('viewBox').split(' ')[3]);
  const m = { l: 56, r: 14, t: 16, b: 28 };
  const pw = W - m.l - m.r, ph = H - m.t - m.b;
  const vals = pts.map((p) => p[1]);
  let min = Math.min(...vals), max = Math.max(...vals);
  if (min === max) { min -= 1; max += 1; }
  const pad = (max - min) * 0.08; min -= pad; max += pad;
  const t0 = new Date(`${pts[0][0]}T00:00:00Z`).getTime();
  const t1 = new Date(`${pts[pts.length - 1][0]}T00:00:00Z`).getTime();
  const tspan = t1 - t0 || 1;
  const tip = box.querySelector('.chart-tip');
  const line = svg.querySelector('.hover-line');
  const dot = svg.querySelector('.hover-dot');
  const move = (ev) => {
    const rect = svg.getBoundingClientRect();
    const px = ((ev.clientX - rect.left) / rect.width) * W;
    const t = t0 + ((Math.max(m.l, Math.min(W - m.r, px)) - m.l) / pw) * tspan;
    let lo = 0, hi = pts.length - 1;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (new Date(`${pts[mid][0]}T00:00:00Z`).getTime() < t) lo = mid; else hi = mid; }
    const idx = Math.abs(new Date(`${pts[lo][0]}T00:00:00Z`).getTime() - t) < Math.abs(new Date(`${pts[hi][0]}T00:00:00Z`).getTime() - t) ? lo : hi;
    const p = pts[idx];
    const x = m.l + ((new Date(`${p[0]}T00:00:00Z`).getTime() - t0) / tspan) * pw;
    const y = m.t + (1 - (p[1] - min) / (max - min)) * ph;
    line.setAttribute('x1', x); line.setAttribute('x2', x); line.setAttribute('opacity', '1');
    dot.setAttribute('cx', x); dot.setAttribute('cy', y); dot.setAttribute('opacity', '1');
    tip.innerHTML = `<small>${esc(p[0])}</small>${esc(yFormat(p[1]))}`;
    tip.style.left = `${(x / W) * 100}%`;
    tip.style.top = `${(y / H) * 100}%`;
    tip.style.opacity = '1';
  };
  svg.addEventListener('pointermove', move);
  svg.addEventListener('pointerleave', () => {
    line.setAttribute('opacity', '0'); dot.setAttribute('opacity', '0'); tip.style.opacity = '0';
  });
}

function multiLineChartSVG(seriesList, { height = 300, width = 900, colors = paletteColors('vivid'), yFormat = (v) => fmtVal(v), showArea = true, type = 'line' } = {}) {
  const validLists = seriesList.map((s) => ({ name: s.name, map: new Map((s.points || []).filter((p) => p && p[1] != null && !Number.isNaN(Number(p[1]))).map((p) => [String(p[0]), Number(p[1])])) }));
  const dates = [...new Set(validLists.flatMap((s) => [...s.map.keys()]))].sort((a, b) => toTs(a) - toTs(b));
  if (dates.length < 2) return '<div class="muted" style="padding:30px 0">数据不足</div>';
  const vals = validLists.flatMap((s) => [...s.map.values()]);
  let min = Math.min(...vals), max = Math.max(...vals);
  if (type === 'bar') { min = Math.min(0, min); max = Math.max(0, max); }
  if (min === max) { min -= 1; max += 1; }
  const pad = (max - min) * 0.08; min -= pad; max += pad;
  const m = { l: 58, r: 16, t: 16, b: 30 };
  const pw = width - m.l - m.r, ph = height - m.t - m.b;
  const t0 = toTs(dates[0]), t1 = toTs(dates[dates.length - 1]);
  const tspan = t1 - t0 || 1;
  const X = (d) => m.l + ((toTs(d) - t0) / tspan) * pw;
  const Y = (v) => m.t + (1 - (v - min) / (max - min)) * ph;
  const grid = [];
  for (let i = 0; i <= 4; i++) {
    const v = min + (max - min) * (i / 4);
    const yy = Y(v);
    grid.push(`<line x1="${m.l}" x2="${width - m.r}" y1="${yy.toFixed(1)}" y2="${yy.toFixed(1)}" stroke="var(--grid-line)" stroke-width="1"/>`);
    grid.push(`<text x="${m.l - 8}" y="${(yy + 3.5).toFixed(1)}" text-anchor="end" font-size="10" fill="var(--muted)" font-family="var(--font-mono)">${esc(yFormat(v))}</text>`);
  }
  const xticks = [];
  for (let i = 0; i < 5; i++) {
    const idx = Math.round((dates.length - 1) * (i / 4));
    const d = dates[idx];
    const anchor = i === 0 ? 'start' : i === 4 ? 'end' : 'middle';
    xticks.push(`<text x="${X(d).toFixed(1)}" y="${height - 8}" text-anchor="${anchor}" font-size="10" fill="var(--muted)" font-family="var(--font-mono)">${esc(String(d).slice(0, 10))}</text>`);
  }
  const lines = type === 'bar'
    ? dates.map((d, di) => {
        const groupW = pw / dates.length;
        const barW = Math.max(0.8, (groupW * 0.78) / validLists.length);
        return validLists.map((s, si) => {
          const v = s.map.get(d);
          if (v == null) return '';
          const color = colors[si % colors.length];
          const x = m.l + di * groupW + groupW * 0.11 + si * barW;
          const y0 = Y(0), y1 = Y(v);
          return `<rect x="${x.toFixed(2)}" y="${Math.min(y0, y1).toFixed(1)}" width="${Math.max(0.6, barW - 0.5).toFixed(2)}" height="${Math.max(0.6, Math.abs(y1 - y0)).toFixed(1)}" fill="${color}" opacity="0.86"/>`;
        }).join('');
      }).join('')
    : validLists.map((s, i) => {
        const color = colors[i % colors.length];
        const pts = dates.map((d) => [d, s.map.get(d)]).filter((p) => p[1] !== undefined);
        if (pts.length < 2) return '';
        const d = pts.map((p, idx) => `${idx === 0 ? 'M' : 'L'}${X(p[0]).toFixed(1)},${Y(p[1]).toFixed(1)}`).join(' ');
        const area = showArea && pts.length > 1 ? `${d} L${X(pts[pts.length - 1][0]).toFixed(1)},${m.t + ph} L${X(pts[0][0]).toFixed(1)},${m.t + ph} Z` : '';
        const last = pts[pts.length - 1];
        return `${showArea ? `<path d="${area}" fill="${color}" opacity="0.08"/>` : ''}<path d="${d}" fill="none" stroke="${color}" stroke-width="${i === 0 ? 2.2 : 1.7}" stroke-linejoin="round" stroke-linecap="round"/><circle cx="${X(last[0]).toFixed(1)}" cy="${Y(last[1]).toFixed(1)}" r="3" fill="${color}"/>`;
      }).join('');
  const legend = validLists.map((s, i) => `<span><i style="background:${colors[i % colors.length]}"></i>${esc(s.name)}</span>`).join('');
  return `<div class="multi-chart"><svg viewBox="0 0 ${width} ${height}" role="img" aria-label="多系列数据图">${grid.join('')}${xticks.join('')}${lines}</svg><div class="chart-legend">${legend}</div></div>`;
}

function drawBarChart(container, rows, { height = 290, width = 900 } = {}) {
  // rows: ascending [{label, revenue, netIncome}]
  const data = rows.map((r) => ({ label: r.label, revenue: Number(r.revenue) || 0, netIncome: Number(r.netIncome) || 0 }));
  if (!data.length) { container.innerHTML = '<div class="muted">暂无年度数据</div>'; return; }
  const m = { l: 58, r: 14, t: 18, b: 34 };
  const pw = width - m.l - m.r, ph = height - m.t - m.b;
  const maxVal = Math.max(...data.flatMap((d) => [d.revenue, d.netIncome]), 1);
  const niceMax = Math.pow(10, Math.floor(Math.log10(maxVal))) * Math.ceil(maxVal / Math.pow(10, Math.floor(Math.log10(maxVal))) * 10) / 10;
  const Y = (v) => m.t + ph - (v / niceMax) * ph;
  const groupW = pw / data.length;
  const barW = Math.min(30, groupW * 0.28);
  const parts = [];
  for (let i = 0; i <= 4; i++) {
    const v = (niceMax * i) / 4;
    const y = Y(v);
    parts.push(`<line x1="${m.l}" x2="${width - m.r}" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}" stroke="var(--grid-line)" stroke-width="1"/>`);
    parts.push(`<text x="${m.l - 8}" y="${(y + 3.5).toFixed(1)}" text-anchor="end" font-size="10" fill="var(--muted)" font-family="var(--font-mono)">$${(v / 1e9).toFixed(0)}B</text>`);
  }
  data.forEach((d, i) => {
    const cx = m.l + groupW * i + groupW / 2;
    const revH = Math.max(1, (d.revenue / niceMax) * ph);
    const niH = Math.max(1, (Math.max(0, d.netIncome) / niceMax) * ph);
    parts.push(`<rect x="${(cx - barW - 3).toFixed(1)}" y="${(Y(d.revenue)).toFixed(1)}" width="${barW}" height="${revH.toFixed(1)}" rx="3" fill="var(--accent)" opacity="0.88"/>`);
    if (d.netIncome >= 0) parts.push(`<rect x="${(cx + 3).toFixed(1)}" y="${(Y(d.netIncome)).toFixed(1)}" width="${barW}" height="${niH.toFixed(1)}" rx="3" fill="var(--series-2)" opacity="0.9"/>`);
    parts.push(`<text x="${cx.toFixed(1)}" y="${height - 10}" text-anchor="middle" font-size="10" fill="var(--muted)" font-family="var(--font-mono)">${esc(d.label)}</text>`);
  });
  container.innerHTML = `<div class="chart-box"><svg viewBox="0 0 ${width} ${height}" role="img" aria-label="年度营收与净利润柱状图">${parts.join('')}</svg></div>
    <div class="legend"><span><i style="background:var(--accent)"></i>营业收入</span><span><i style="background:var(--series-2)"></i>净利润</span></div>`;
}

function drawPortfolioChart(container, dates, values) {
  const pts = dates.map((d, i) => [d, values[i]]);
  const html = lineChartSVG(pts, { height: 280, yFormat: (v) => fmt(v, 1), color: 'var(--accent)' });
  container.innerHTML = `<div class="chart-box">${html}<div class="chart-tip"></div></div>`;
  attachLineChartHover(container, pts, { yFormat: (v) => fmt(v, 1) });
}

/* ---------- watchlist ---------- */
function isWatched(type, id) { return state.watch[type].includes(id); }
function toggleWatch(type, id) {
  const arr = state.watch[type];
  const i = arr.indexOf(id);
  if (i >= 0) arr.splice(i, 1); else arr.push(id);
  saveWatch();
  renderWatch();
}
function renderWatch() {
  const box = $('#watchList');
  if (!box) return;
  const parts = [];
  for (const id of state.watch.indicators) {
    const ind = state.macro?.indicators.find((x) => x.id === id);
    if (!ind) continue;
    const st = seriesStats(ind);
    parts.push(`<button class="watch-item" data-watch-ind="${esc(id)}" type="button"><span>${esc(ind.titleZh)}</span><span class="mono">${esc(fmtVal(st.latest?.[1]))}</span></button>`);
  }
  box.innerHTML = parts.length ? parts.join('') : '<div class="watch-empty">点击指标卡片上的 ☆，把关注项加到这里（仅保存在本机浏览器）。</div>';
  $$('[data-watch-ind]', box).forEach((b) => b.addEventListener('click', () => openIndicator(b.dataset.watchInd)));
}

/* ---------- modal & indicator detail (R101–R104) ---------- */
function rangeButtonsHTML(ind) {
  if (ind.frequency === 'annual') return `<button data-range="10Y">10Y</button><button data-range="30Y">30Y</button><button data-range="ALL" class="active">${esc(L('全部年份', 'All years'))}</button>`;
  return '<button data-range="1Y">1Y</button><button data-range="3Y" class="active">3Y</button><button data-range="5Y">5Y</button><button data-range="ALL">ALL</button>';
}
function asOfText() {
  const snap = state.macro?.snapshotId || '';
  return L(`快照 ${snap} · 非实时`, `Snapshot ${snap} · not live`);
}
function indicatorChartsUrl(id) {
  const prefix = uiLang() === 'en' ? '/en' : '';
  return `https://charts.51invest.com${prefix}/i/${encodeURIComponent(String(id).toLowerCase())}/`;
}
function indicatorShareUrl(id) {
  return `${location.origin}${location.pathname}#/i/${encodeURIComponent(id)}`;
}
function copyText(text, okMsg) {
  const done = () => toast(okMsg);
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(done).catch(() => window.prompt(L('复制链接：', 'Copy link:'), text));
  } else window.prompt(L('复制链接：', 'Copy link:'), text);
}
function exportIndicatorCsv(ind) {
  const rows = [['series', 'date', 'value']];
  for (const s of ind.series || []) {
    const name = String(s.nameZh || s.key || '').replace(/"/g, '""');
    for (const p of s.points || []) if (p && p[1] != null) rows.push([`"${name}"`, String(p[0]), String(p[1])]);
  }
  const blob = new Blob([`\ufeff${rows.map((r) => r.join(',')).join('\n')}\n`], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = `51invest-${ind.id}.csv`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1200);
  toast(L('已导出 CSV', 'CSV exported'));
}
function indicatorDetailHTML(ind, opts = {}) {
  const page = !!opts.page;
  const en = uiLang() === 'en';
  const st = seriesStats(ind);
  const change = pctChange(ind, st);
  const trend = trendClass(st.changeAbs);
  const watched = isWatched('indicators', ind.id);
  const tag = page ? 'h1' : 'h2';
  const titleClass = page ? 'page-title detail-title' : 'detail-title';
  const snap = state.macro.snapshotId;
  const asof = L(`快照 ${snap} · 最新 ${st.latest?.[0] || '—'}`, `Snapshot ${snap} · latest ${st.latest?.[0] || '—'}`);
  const shownTitle = en && ind.titleEn ? ind.titleEn : ind.titleZh;
  const unit = en && ind.unitEn ? ind.unitEn : ind.unitZh;
  const sourceText = en && ind.sourceEn ? ind.sourceEn : ind.sourceZh;
  const methodText = en ? (ind.methodEn || ind.methodZh || ind.shortEn || ind.shortZh || '') : (ind.methodZh || ind.shortZh || '');
  const reads = (en && Array.isArray(ind.readEn) && ind.readEn.length ? ind.readEn : (ind.readZh || []));
  const limits = (en && Array.isArray(ind.limitsEn) && ind.limitsEn.length ? ind.limitsEn : (ind.limitsZh || []));
  const licenseText = en ? (ind.licenseEn || ind.licenseZh || '') : (ind.licenseZh || '');
  const groupText = en ? groupLabelLocalized(ind.group) : groupLabel(ind.group);
  return `
    <div class="detail-head">
      <div>
        <div class="eyebrow">${esc(groupText)} · ${esc(ind.frequency || '')}</div>
        <${tag} class="${titleClass}" id="indTitle">${esc(shownTitle)}</${tag}>
        <div class="detail-source">${esc(sourceText)}</div>
      </div>
      <div class="detail-latest"><div class="v">${esc(fmtVal(st.latest?.[1]))} <span style="font-size:12px;font-weight:500;color:var(--muted)">${esc(unit)}</span></div>
        <div class="c ${trend}">${esc(L('近一年', '1Y'))} ${esc(change)} · ${esc(L('最新', 'latest'))} ${esc(st.latest?.[0] || '—')}</div></div>
    </div>
    <div class="chart-box detail-chart" id="indDetailChart"><div class="chart-tip"></div></div>
    <div class="toolbar detail-toolbar" style="margin:10px 0 0;justify-content:space-between">
      <div class="range-row" id="indRange">${rangeButtonsHTML(ind)}</div>
      <div class="detail-actions" style="margin:0">
        <button class="btn btn-sm star-btn ${watched ? 'on' : ''}" id="indStar" type="button">${watched ? L('★ 已加入观察', '★ Watching') : L('☆ 加入观察', '☆ Watch')}</button>
        <button class="btn btn-sm" id="indCopyLink" type="button">${esc(L('复制链接', 'Copy link'))}</button>
        <button class="btn btn-sm" id="indExportCsv" type="button">${esc(L('导出 CSV', 'Export CSV'))}</button>
        ${page ? '' : `<a class="btn btn-sm" href="#/i/${esc(encodeURIComponent(ind.id))}" data-open-fullpage="${esc(ind.id)}">${esc(L('在新页面打开', 'Open full page'))}</a>`}
        <a class="btn btn-sm" href="${esc(ind.sourceUrl || '#')}" target="_blank" rel="noopener">${esc(L('原始来源 ↗', 'Original source ↗'))}</a>
      </div>
    </div>
    <p class="asof-line"><span class="asof-badge">${esc(asof)}</span> <span class="muted">· ${esc(L('快照制，非实时行情', 'Snapshot-based, not live'))}</span></p>
    <div class="detail-meta">
      <div><span>${esc(L('最新值', 'Latest'))}</span><b>${esc(fmtVal(st.latest?.[1]))} ${esc(unit)}</b></div>
      <div><span>${esc(L('区间高 / 低', 'Range high / low'))}</span><b>${esc(fmtVal(st.max))} / ${esc(fmtVal(st.min))}</b></div>
      <div><span>${esc(L('频率', 'Frequency'))}</span><b>${esc(ind.frequency || '—')}</b></div>
      <div><span>${esc(L('最新观测 / 快照', 'Latest obs. / snapshot'))}</span><b>${esc(st.latest?.[0] || '—')} · ${esc(snap)}</b></div>
    </div>
    <div class="detail-prose">
      <div><h4>${esc(L('口径 / 方法', 'Definition / method'))}</h4><p>${esc(methodText)}</p></div>
      <div><h4>${esc(L('怎么读', 'How to read'))}</h4><ul>${reads.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>
      <div><h4>${esc(L('局限 / 边界', 'Limits / boundaries'))}</h4><ul>${limits.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>
      <div><h4>${esc(L('来源与许可', 'Source & licence'))}</h4><p>${esc(licenseText)} · <a class="link-ext" href="${esc(indicatorChartsUrl(ind.id))}" target="_blank" rel="noopener">${esc(L('图表站完整口径与数据表 ↗', 'Full definition & data table on Charts ↗'))}</a></p></div>
    </div>`;
}
function bindIndicatorDetail(root, ind) {
  const st = seriesStats(ind);
  const showRange = (range) => {
    const chart = $('#indDetailChart', root);
    if (!chart) return;
    if (ind.frequency === 'annual') {
      const latestYear = Math.max(...ind.series.flatMap((s) => s.points.map((p) => Number(p[0])).filter(Number.isFinite)));
      const cutoff = range === '10Y' ? latestYear - 10 : range === '30Y' ? latestYear - 30 : null;
      const seriesList = ind.series.map((s) => ({
        name: s.nameZh || s.key,
        points: s.points.filter((p) => p[1] != null && (cutoff == null || Number(p[0]) >= cutoff))
      }));
      chart.innerHTML = multiLineChartSVG(seriesList, { height: 300, colors: paletteColors('vivid'), yFormat: (v) => fmtVal(v), showArea: true });
      return;
    }
    const s = ind.series[0];
    const all = s.points.filter((p) => p[1] != null);
    const last = toTs(all.at(-1)[0]);
    const days = range === '1Y' ? 365 : range === '3Y' ? 1095 : range === '5Y' ? 1826 : 99999;
    const pts = range === 'ALL' ? all : all.filter((p) => toTs(p[0]) >= last - days * 86400000);
    chart.innerHTML = lineChartSVG(pts, { height: 280, yFormat: (v) => fmtVal(v), zeroLine: st.min < 0 && st.max > 0 }) + '<div class="chart-tip"></div>';
    attachLineChartHover(chart, pts, { yFormat: (v) => `${fmtVal(v)} ${ind.unitZh}` });
  };
  $$('#indRange button', root).forEach((b) => b.addEventListener('click', () => {
    $$('#indRange button', root).forEach((x) => x.classList.remove('active'));
    b.classList.add('active');
    showRange(b.dataset.range);
  }));
  const star = $('#indStar', root);
  if (star) star.addEventListener('click', () => {
    toggleWatch('indicators', ind.id);
    const on = isWatched('indicators', ind.id);
    star.classList.toggle('on', on);
    star.textContent = on ? L('★ 已加入观察', '★ Watching') : L('☆ 加入观察', '☆ Watch');
    refreshStarButtons();
  });
  $('#indCopyLink', root)?.addEventListener('click', () => copyText(indicatorShareUrl(ind.id), L('已复制指标链接', 'Indicator link copied')));
  $('#indExportCsv', root)?.addEventListener('click', () => exportIndicatorCsv(ind));
  showRange(ind.frequency === 'annual' ? 'ALL' : '3Y');
}
async function openIndicator(id) {
  const ind = await ensureIndicator(id);
  if (!ind) return;
  recordRecent('indicator', ind.id, ind.titleZh, `#/i/${encodeURIComponent(ind.id)}`);
  const modal = $('#indicatorModal');
  const body = $('#indicatorModalBody');
  body.innerHTML = indicatorDetailHTML(ind, { page: false });
  bindIndicatorDetail(body, ind);
  modal.hidden = false;
  document.body.style.overflow = 'hidden';
}
function indicatorPageHTML(ind) {
  const sameAll = state.macro.indicators.filter((x) => x.id !== ind.id && x.sourceId === ind.sourceId);
  const sameSource = sameAll.slice(0, 12);
  const chips = sameSource.length
    ? `<div class="ind-related"><div class="card-title"><span>${esc(L('同来源的其它指标', 'More indicators from this source'))}</span><span class="tag muted">${sameSource.length} / ${sameAll.length + 1}</span></div><div class="chip-row">${sameSource.map((x) => `<a class="chip" href="#/i/${esc(encodeURIComponent(x.id))}">${esc(x.titleZh)}</a>`).join('')}</div></div>`
    : '';
  return `
    <div class="page-head ind-page-head">
      <div>
        <div class="eyebrow">${uiLang() === 'en' ? 'Indicator' : '指标'} · ${esc(groupLabelLocalized(ind.group))}</div>
        <div class="ind-page-crumb"><a href="#/macro">← ${esc(L('宏观指标', 'Macro Dashboard'))}</a> · <a href="#/explore?dataset=${esc(encodeURIComponent(ind.id))}">${esc(L('在数据画板打开', 'Open in Data Studio'))}</a></div>
      </div>
      <div class="page-head-right"><span class="pill pill-data">${esc(asOfText())}</span></div>
    </div>
    <div class="card ind-page-card" style="padding:18px 20px">
      ${indicatorDetailHTML(ind, { page: true })}
      <div class="ind-related-links">
        <a class="btn btn-sm" href="${esc(indicatorChartsUrl(ind.id))}" target="_blank" rel="noopener">${esc(L('在图表站查看完整口径、数据表与相关指标 ↗', 'Full definition, data table & related indicators on Charts ↗'))}</a>
        <span class="muted">${esc(L('仅供学习研究，不构成投资建议。', 'For learning and research only; not investment advice.'))}</span>
      </div>
      ${chips}
    </div>`;
}
function closeModals() {
  $('#indicatorModal').hidden = true;
  const mbody = $('#indicatorModalBody'); if (mbody) mbody.innerHTML = '';
  $('#paletteModal').hidden = true;
  const shortcuts = $('#shortcutsModal'); if (shortcuts) shortcuts.hidden = true;
  document.body.style.overflow = '';
}

function groupLabel(g) { return { economy: '经济与产业', market: '市场与风险', real: '实体与通胀', global: '利率与全球', society: '人口与社会', environment: '环境与能源', daily: '日常生活' }[g] || '其他'; }
function groupLabelLocalized(g) { return uiLang() === 'en' ? ({ economy: 'Economy & industry', market: 'Markets & risk', real: 'Real economy & inflation', global: 'Rates & global', society: 'Population & society', environment: 'Environment & energy', daily: 'Everyday life' }[g] || 'Other') : groupLabel(g); }
const GROUP_CHOICES = [['all','全部'],['economy','经济与产业'],['society','人口与社会'],['environment','环境与能源'],['daily','日常生活'],['market','市场与风险'],['real','实体与通胀'],['global','利率与全球']];
const SERIES_COLORS = Array.from({length:14},(_,i)=>'var(--chart-'+(i+1)+')');

/* ---------- views ---------- */
function viewOverview() {
  const inds = state.macro.indicators;
  const byId = Object.fromEntries(inds.map((i) => [i.id, i]));
  const tickerIds = ['us-10y', 'us-2y', 't10y2y', 'us-cpi-yoy', 'fed-funds', 'vix', 'nasdaq-composite', 'usdcny'];
  const tickers = tickerIds.map((id) => {
    const ind = byId[id]; if (!ind) return '';
    const st = seriesStats(ind);
    return `<button class="ticker" type="button" data-open-ind="${esc(id)}">
      <div class="ticker-label">${esc(ind.titleZh)}</div>
      <div class="ticker-val">${esc(fmtVal(st.latest?.[1]))}<span style="font-size:10px;font-weight:500;color:var(--muted);margin-left:3px">${esc(ind.unitZh === '%' ? '%' : ind.unitZh === '点' ? '' : '')}</span></div>
      <div class="ticker-chg ${trendClass(st.changeAbs)}">${esc(pctChange(ind, st))} <span class="muted">近1年</span></div>
    </button>`;
  }).join('');

  const featured = ['us-cpi-yoy', 'fed-funds', 'vix', 'usdcny'].map((id) => byId[id]).filter(Boolean);
  const featuredCards = featured.map(indCardHTML).join('');

  const overviewIds = ['us-10y', 'us-cpi-yoy', 'fed-funds', 'vix', 'nasdaq-composite', 'us-unemployment'];
  const overviewRows = overviewIds.map((id) => {
    const ind = byId[id]; if (!ind) return '';
    const st = seriesStats(ind);
    return `<tr class="clickable" data-open-ind="${esc(id)}"><td>${esc(ind.titleZh)}</td><td class="num">${esc(fmtVal(st.latest?.[1]))} <span class="muted">${esc(ind.unitZh)}</span></td><td class="num ${trendClass(st.changeAbs)}">${esc(pctChange(ind, st))}</td></tr>`;
  }).join('');

  const snapshot = esc(state.macro.snapshotId);
  const statusItems = [
    ['DATASET', `${inds.length} indicators`],
    ['SNAPSHOT', snapshot],
    ['VIEWS', `${Object.keys(ROUTE_TITLES).length} routes`],
    ['MODE', 'research · public beta']
  ];

  return `
    <div class="terminal-home">
      <section class="term-window" aria-labelledby="termTitle">
        <div class="term-bar">
          <span class="term-lights" aria-hidden="true"><i></i><i></i><i></i></span>
          <span class="term-bar-title">visitor@51invest-terminal: ~ / overview</span>
          <span class="term-bar-meta">tty0 · utf-8 · ${snapshot}</span>
        </div>
        <div class="term-body">
          <div class="term-hero">
            <div class="term-hero-copy">
              <p class="term-kicker"><span class="term-prompt-mark">$</span> whoami <span class="term-sep">→</span> 51invest research terminal <em>// 公开测试版 · beta</em></p>
              <h1 class="page-title term-title" id="termTitle">巫妖终端<span class="term-cursor" aria-hidden="true">▋</span></h1>
              <p class="page-sub">把宏观周期、世界切片与另类数据放进一个命令行研究台。数据来自 51invest 经济数据观象台快照；不含实时行情，不构成投资建议。</p>
            </div>
            <div class="term-status" aria-label="终端状态">
              ${statusItems.map(([k, v]) => `<div><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join('')}
            </div>
          </div>
          <form class="term-command" id="termCommandForm" autocomplete="off">
            <label class="term-command-label" for="termCommandInput"><span class="term-user">visitor@51invest</span><span class="term-path">:~$</span></label>
            <input id="termCommandInput" name="command" type="text" spellcheck="false" autocomplete="off" placeholder="/dataset us-10y  ·  /compare 通胀  ·  /room debt-growth-mirror  ·  help" aria-label="终端命令输入，例如 /dataset us-10y" />
            <button type="submit" class="term-run" aria-label="执行命令">↵ run</button>
          </form>
          <div class="term-chips" aria-label="快捷命令">
            <button type="button" class="term-chip" data-term-cmd="/dataset us-10y">/dataset us-10y</button>
            <button type="button" class="term-chip" data-term-cmd="/compare 通胀">/compare 通胀</button>
            <button type="button" class="term-chip" data-term-cmd="/room debt-growth-mirror">/room debt-growth-mirror</button>
            <button type="button" class="term-chip" data-term-cmd="status">status</button>
            <button type="button" class="term-chip" data-term-cmd="ls">ls</button>
            <button type="button" class="term-chip" data-term-cmd="help">help</button>
          </div>
          <div class="term-output" id="termOutput" role="log" aria-live="polite" hidden></div>
        </div>
      </section>

      <div class="term-strip-label"><span>MARKET TAPE</span><span class="muted">点击任一项打开指标详情 · ${inds.length} 项可用</span></div>
      <div class="ticker-strip">${tickers}</div>

      <div class="two-col term-panels">
        <div class="card term-panel">
          <div class="card-title term-panel-title"><span><span class="term-sig">┌─</span> FOCUS <span class="muted">/ 美国 10 年期国债收益率</span></span><div class="range-row" id="focusRange"><button data-range="1Y">1Y</button><button data-range="3Y" class="active">3Y</button><button data-range="5Y">5Y</button><button data-range="ALL">ALL</button></div></div>
          <div class="chart-box" id="focusChart"><div class="chart-tip"></div></div>
          <div class="term-panel-note">${esc(byId['us-10y']?.sourceZh || '')} · 快照 ${snapshot}</div>
        </div>
        <div class="card term-panel">
          <div class="card-title term-panel-title"><span><span class="term-sig">┌─</span> KEY READINGS</span><a class="more" href="#/macro">全部 ${inds.length} 项 →</a></div>
          <div class="table-wrap" style="border:0"><table class="data"><thead><tr><th>指标</th><th class="num">最新</th><th class="num">近1年</th></tr></thead><tbody>${overviewRows}</tbody></table></div>
          <div class="term-panel-note"><span class="term-prompt-mark">#</span> 所有数值来自观象台合并快照（最新 ${snapshot}），点击任意行查看历史走势、口径与局限。</div>
        </div>
      </div>

      <div class="section-head term-section-head"><h2><span class="term-sig">$</span> 核心指标 <span class="muted">/ watchlist</span></h2><a class="more" href="#/macro">进入宏观工作台 →</a></div>
      <div class="ind-grid">${featuredCards}</div>

      <div class="section-head term-section-head"><h2><span class="term-sig">$</span> 世界切片 <span class="muted">/ not only macro</span></h2><a class="more" href="#/explore">打开数据画板 ↗</a></div>
      <div class="ind-grid">${['life-expectancy', 'co2-per-capita', 'internet-users', 'population-growth'].map((id, i) => { const ind = byId[id]; return ind ? indCardHTML(ind, i + 1) : ''; }).join('')}</div>

      <div class="section-head term-section-head"><h2><span class="term-sig">$</span> 研究工具 <span class="muted">/ commands</span></h2><span class="term-hint">也可以直接在上面的命令行输入 /help</span></div>
      <div class="grid grid-3 term-tools">
        <a class="card flat term-tool" href="#/explore"><span class="term-tool-cmd">$ open explore</span><div class="card-title">数据画板 <span class="tag muted">Data Studio →</span></div><div class="muted" style="font-size:12px">选择任一项宏观、生活、环境与日常指标，切换区间、配色与图型，导出 CSV 或复制分享链接。</div></a>
        <a class="card flat term-tool" href="#/valuation"><span class="term-tool-cmd">$ open valuation</span><div class="card-title">DCF 教育测算器 <span class="tag muted">Valuation →</span></div><div class="muted" style="font-size:12px">用自定义营收、利润率、增速与折现率假设做五年现金流教学测算与敏感性分析。</div></a>
        <a class="card flat term-tool" href="#/portfolio"><span class="term-tool-cmd">$ open portfolio</span><div class="card-title">组合风险实验室 <span class="tag muted">Portfolio lab →</span></div><div class="muted" style="font-size:12px">用历史日频数据调整资产权重，查看年化收益、波动、最大回撤、夏普与相关性。</div></a>
      </div>
      <div class="term-endline"><span class="term-user">visitor@51invest</span><span class="term-path">:~$</span> <span class="muted">数据来自公开来源快照 · 仅供研究与学习 · 不构成投资建议</span><span class="term-cursor" aria-hidden="true">▋</span></div>
    </div>`;
}

async function bindOverview() {
  const box = $('#focusChart');
  if (!box) return;
  const ind = await ensureIndicator('us-10y');
  if (!ind || !document.body.contains(box)) return;
  const show = (range) => {
    const all = ind.series[0].points.filter((p) => p[1] != null);
    const last = new Date(`${all.at(-1)[0]}T00:00:00Z`).getTime();
    const days = range === '1Y' ? 365 : range === '3Y' ? 1095 : range === '5Y' ? 1826 : 99999;
    const pts = range === 'ALL' ? all : all.filter((p) => new Date(`${p[0]}T00:00:00Z`).getTime() >= last - days * 86400000);
    box.innerHTML = lineChartSVG(pts, { height: 250, yFormat: (v) => `${fmt(v, 2)}%`, zeroLine: false }) + '<div class="chart-tip"></div>';
    attachLineChartHover(box, pts, { yFormat: (v) => `${fmt(v, 2)}%` });
  };
  show('3Y');
  $$('#focusRange button').forEach((b) => b.addEventListener('click', () => {
    $$('#focusRange button').forEach((x) => x.classList.remove('active'));
    b.classList.add('active'); show(b.dataset.range);
  }));

  // R85: inline terminal prompt on the overview page.
  const form = $('#termCommandForm');
  const input = $('#termCommandInput');
  const out = $('#termOutput');
  if (!form || !input || !out) return;
  const line = (text, cls = 'term-line-out') => {
    const div = document.createElement('div');
    div.className = `term-line ${cls}`;
    div.textContent = text;
    out.appendChild(div);
    out.scrollTop = out.scrollHeight;
  };
  const echo = (text) => {
    const div = document.createElement('div');
    div.className = 'term-line term-line-cmd';
    const prompt = document.createElement('span');
    prompt.className = 'term-line-prompt';
    prompt.textContent = 'visitor@51invest:~$ ';
    div.appendChild(prompt);
    div.appendChild(document.createTextNode(text));
    out.appendChild(div);
  };
  const runLine = (raw) => {
    const text = String(raw || '').trim();
    if (!text) return;
    out.hidden = false;
    echo(text);
    const parts = text.replace(/^\//, '').split(/\s+/);
    const head = parts[0].toLowerCase();
    const arg = parts.slice(1).join(' ').trim();
    if (head === 'clear') { out.innerHTML = ''; out.hidden = true; return; }
    if (head === 'status') {
      line(`snapshot ${state.macro.snapshotId} · dataset ${state.macro.indicators.length} indicators · routes 11 · forecasts 0`);
      line('mode: research-only · public beta · no realtime data · local-only preferences', 'term-line-dim');
      return;
    }
    if (head === 'ls') {
      line('overview  explore  world  pairing  rooms  curiosities  macro  valuation  portfolio  sources  about');
      line('next: open explore · /dataset us-10y · /compare 通胀 · /room debt-growth-mirror', 'term-line-dim');
      return;
    }
    if (head === 'theme') {
      const btn = $('#themeToggle'); if (btn) btn.click();
      line('theme toggled (saved in this browser only)');
      return;
    }
    if (head === 'open') {
      const target = { overview: '#/overview', explore: '#/explore', world: '#/world', pairing: '#/pairing', rooms: '#/rooms', curiosities: '#/curiosities', macro: '#/macro', valuation: '#/valuation', portfolio: '#/portfolio', sources: '#/sources', about: '#/about' }[arg.toLowerCase()];
      if (target) { line(`→ ${target}`); location.hash = target; return; }
      line(`open: unknown view "${arg}". try: ls`, 'term-line-err');
      return;
    }
    if (head === 'help') {
      line('commands: /dataset <id> · /compare <kw> · /room <slug> · /source <kw> · /curiosities [kw] · /help · status · ls · open <view> · theme · clear');
      line('keyboard: / command palette · Ctrl K search · ? shortcuts · Esc close', 'term-line-dim');
      return;
    }
    if (!text.startsWith('/')) {
      line(`command not found: ${text}. try: help`, 'term-line-err');
      return;
    }
    line(`→ dispatch ${text}`);
    runCommand(text);
  };
  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const value = input.value;
    input.value = '';
    runLine(value);
  });
  $$('[data-term-cmd]').forEach((btn) => btn.addEventListener('click', () => runLine(btn.dataset.termCmd || '')));
}

function indCardHTML(ind, colorIndex = 0) {
  const st = seriesStats(ind);
  const trend = trendClass(st.changeAbs);
  const watched = isWatched('indicators', ind.id);
  const series = st.points;
  const color = `var(--chart-${(colorIndex % 14) + 1})`;
  return `<div class="ind-card" role="button" tabindex="0" data-open-ind="${esc(ind.id)}" style="--card-color:${color}">
    <div class="ind-card-top">
      <div><div class="ind-card-title">${esc(ind.titleZh)}</div><div class="ind-card-source">${esc(ind.frequency || '')} · ${esc(ind.unitZh || '')}</div></div>
      <button class="btn btn-sm star-btn ${watched ? 'on' : ''}" type="button" data-star-ind="${esc(ind.id)}" aria-label="加入观察">${watched ? '★' : '☆'}</button>
    </div>
    <div class="ind-card-bottom">
      <div>
        <div class="ind-card-val">${esc(fmtVal(st.latest?.[1]))}</div>
        <div class="ind-card-chg ${trend}">${esc(pctChange(ind, st))} <span class="muted">近1年</span></div>
      </div>
      ${sparklineSVG(series.slice(-Math.min(series.length, 260)), { trend, color })}
    </div>
    <div class="ind-card-meta">${esc(st.latest?.[0] || '')} · ${esc(ind.sourceZh || '').slice(0, 26)}</div>
  </div>`;
}

const annualSeries=(ind)=>{const m=new Map();for(const [d,v] of (ind.series?.[0]?.points||[])){const y=String(d).slice(0,4);if(!m.has(y))m.set(y,[]);m.get(y).push(Number(v));}const o={};for(const [y,a] of m)o[y]=a.reduce((x,z)=>x+z,0)/a.length;return o;};
const corrCalc=(a,b)=>{const n=a.length;if(n<5)return null;const ma=a.reduce((x,z)=>x+z,0)/n,mb=b.reduce((x,z)=>x+z,0)/n;let num=0,da=0,db=0;for(let i=0;i<n;i++){const x=a[i]-ma,y=b[i]-mb;num+=x*y;da+=x*x;db+=y*y;}return da>0&&db>0?Math.round(num/Math.sqrt(da*db)*100)/100:null;};
function pairChartSVG(aId,bId,height=210){
 const a=state.macro.indicators.find(x=>x.id===aId),b=state.macro.indicators.find(x=>x.id===bId);
 if(!a||!b)return '<div class="muted">数据不足</div>';
 const ma=annualSeries(a),mb=annualSeries(b);const years=Object.keys(ma).filter(y=>mb[y]!==undefined).sort();
 if(years.length<2)return '<div class="muted">共同年份不足</div>';
 const va=years.map(y=>ma[y]),vb=years.map(y=>mb[y]);
 const sa=years.map((y,i)=>[y,va[i]/va[0]*100]), sb=years.map((y,i)=>[y,vb[i]/vb[0]*100]);
 return '<div class="chart-box">'+multiLineChartSVG([{name:a.titleZh,points:sa},{name:b.titleZh,points:sb}],{height,showArea:false,yFormat:(v)=>fmt(v,0)})+'</div>';
}
function indicatorMultiSVG(ind,height=200){
 const keys=[['world','世界'],['china','中国'],['india','印度'],['usa','美国'],['eu','欧盟']];
 const series=keys.map(([k,n])=>{const sr=ind.series.find(x=>x.key===k);if(!sr||!sr.points?.length)return null;return {name:n,points:sr.points.filter(p=>p[1]!=null).map(p=>[String(p[0]),Number(p[1])])};}).filter(Boolean);
 if(series.length<2){const sr=ind.series?.[0];if(!sr)return '';return '<div class="chart-box">'+lineChartSVG(sr.points.map(p=>[String(p[0]),Number(p[1])]),{height:height-20,yFormat:(v)=>fmtVal(v)})+'</div>';}
 return '<div class="chart-box">'+multiLineChartSVG(series,{height,showArea:false,yFormat:(v)=>fmtVal(v)})+'</div>';
}
const WORLD_THEMES = [
 ['all','全部',''],['prices','通胀与物价','price|cpi|inflation|deflat|food|commodity|crude|gasoline|oil|natural-gas|bread|milk|coffee|eggs|banana'],
 ['work','工资与工时','wage|work|labor|labour|unemploy|employ|hours|participation|payroll|claims|income|savings'],
 ['people','人口与寿命','population|life-expect|mortality|fertility|age|dependency|birth|death|migration|urban|rural|density'],
 ['health','健康与医疗','health|hospital|doctor|physician|immun|stunting|out-of-pocket|disease|maternal|infant|sanitation|water'],
 ['food','食品与农业','food|agricult|cereal|crop|land|fertil|irrigat|undernourish|calor|nutri|fish|forestry'],
 ['energy','能源与电力','energy|electric|renewable|power|oil|gas|coal|fuel|consumption-per-capita'],
 ['climate','环境与气候','co2|carbon|emission|forest|water|protected|temperature|climate|pollution|pm25|freshwater|ghg|greenhouse|nasa|noaa'],
 ['trade','贸易与产业','export|import|trade|manufactur|industry|industr|services|value-added|investment|capital|gdp|consumption|saving|current-account|debt|tax|revenue|tariff'],
 ['finance','货币与市场','vix|yield|rate|spread|index|nasdaq|stock|credit|exchange|dollar|sofr|eurusd|gold|silver|copper|mortgage|claims|sentiment|fear|greed|market-cap|stocks-turnover|domestic-credit|lending'],
 ['tech','科技与教育','internet|mobile|patent|research|rd|educat|school|literacy|enrollment|teacher|tertiary|broadband|technology|high-tech'],
 ['resources','资源与矿产','copper|gold|silver|crude|oil|natural-gas|coal|resource|rents|mineral|electricity-consumption|energy-imports|fertilizer|arable'],
 ['world','世界与对比','gdp|population|life-expectancy|co2-per-capita|electricity-access|internet-users|urbanization|forest-area|renewable|gender|gini|poverty']
].map(([key,label,re])=>[key,label,re?new RegExp(re,'i'):null]);
function viewWorld(){
 const sourceCount=new Set(state.macro.indicators.map(x=>x.sourceId||x.sourceZh||'')).size;
 return '<div class="page-head"><div><div class="eyebrow">World Atlas</div><h1 class="page-title">世界切片</h1><p class="page-sub">'+state.macro.indicators.length+' 项真实指标按 '+WORLD_THEMES.length+' 个主题、7 个领域、20 个来源组织；每一项都是可交互的多国走势图，支持主题、领域、频率与关键词多重筛选，点开任意图卡查看区间、方法与来源。</p></div><div class="page-head-right"><span class="pill pill-data">'+esc(asOfText())+'</span><button class="btn" id="worldShare" type="button">复制当前视图链接</button><span class="pill pill-data" id="worldCount"></span></div></div><div class="card" style="margin-bottom:12px"><div class="chip-row" id="worldThemeChips" style="margin-bottom:10px">'+WORLD_THEMES.map(([k,l])=>'<button class="chip '+(state.worldTheme===k?'active':'')+'" type="button" data-wtheme="'+k+'">'+l+'</button>').join('')+'</div><div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center"><select id="worldGroupSel" class="select"><option value="all">全部领域</option>'+GROUP_CHOICES.slice(1).map(([g,l])=>'<option value="'+g+'" '+(state.worldGroup===g?'selected':'')+'>'+l+'</option>').join('')+'</select><select id="worldFreqSel" class="select"><option value="all">全部频率</option><option value="daily" '+(state.worldFreq==='daily'?'selected':'')+'>日度</option><option value="weekly" '+(state.worldFreq==='weekly'?'selected':'')+'>周度</option><option value="monthly" '+(state.worldFreq==='monthly'?'selected':'')+'>月度</option><option value="annual" '+(state.worldFreq==='annual'?'selected':'')+'>年度</option></select><input class="input input-search" id="worldSearch" type="search" placeholder="搜索 '+state.macro.indicators.length+' 项指标名称、代码或来源…" value="'+esc(state.worldQuery)+'" style="max-width:300px" /><button class="btn" id="worldRandom" type="button">随机看一张 ✦</button></div></div><div class="ind-grid" id="worldGrid" style="grid-template-columns:repeat(auto-fill,minmax(340px,1fr))"></div><div style="text-align:center;margin-top:16px"><button class="btn" id="worldMore" type="button">显示更多主题</button></div>';
}
function worldFiltered(){
 const q=state.worldQuery.trim().toLowerCase();
 const theme=(WORLD_THEMES.find(t=>t[0]===state.worldTheme)||WORLD_THEMES[0])[2];
 return state.macro.indicators.filter(ind=>{
  if(state.worldGroup!=='all'&&ind.group!==state.worldGroup)return false;
  if(state.worldFreq!=='all'&&ind.frequency!==state.worldFreq)return false;
  if(q&&!((ind.titleZh+' '+(ind.titleEn||'')+' '+(ind.sourceZh||'')+' '+ind.id).toLowerCase().includes(q)))return false;
  if(theme){ const hay=(ind.titleZh+' '+(ind.titleEn||'')+' '+ind.id).toLowerCase(); if(!theme.test(hay))return false; }
  return true;
 });
}
let worldRenderSeq = 0;
async function renderWorldGrid(){
 const grid=$('#worldGrid'); if(!grid)return; const seq=++worldRenderSeq; const list=worldFiltered(); const shown=list.slice(0,state.worldLimit);
 grid.innerHTML='<div class="muted" style="padding:20px">正在加载图卡…</div>';
 try { await ensureIdsLoaded(shown.map(x=>x.id)); } catch(e) { if(seq===worldRenderSeq) grid.innerHTML='<div class="notice">图卡加载失败：'+esc(e.message)+'</div>'; return; }
 if(seq!==worldRenderSeq||!document.body.contains(grid))return;
 const shownNow=worldFiltered().slice(0,state.worldLimit);
 grid.innerHTML=shownNow.map(ind=>'<div class="card" style="margin-bottom:0;cursor:pointer" data-open-ind="'+esc(ind.id)+'"><div class="card-title"><span>'+esc(ind.titleZh)+'</span><span class="tag muted">'+esc(groupLabel(ind.group))+' · '+esc(ind.frequency||'annual')+'</span></div>'+indicatorMultiSVG(ind,180)+'<div class="muted" style="font-size:11px;margin-top:6px">'+esc(ind.unitZh||'')+' · '+(ind.series?.length||0)+' 条序列 · 点击看图与来源</div></div>').join('');
 bindGlobalOpeners(grid);
 const c=$('#worldCount'); if(c)c.textContent='已显示 '+shownNow.length+' / 筛选 '+worldFiltered().length+' / 共 '+state.macro.indicators.length+' 项';
 const more=$('#worldMore'); if(more){ more.style.display=list.length>state.worldLimit?'inline-flex':'none'; more.textContent='显示更多（已显示 '+shownNow.length+' / '+worldFiltered().length+'）'; }
}
function syncWorldUrl(){
  const p=new URLSearchParams();
  if(state.worldGroup!=='all')p.set('group',state.worldGroup);
  if(state.worldFreq!=='all')p.set('freq',state.worldFreq);
  if(state.worldTheme!=='all')p.set('theme',state.worldTheme);
  if(state.worldQuery.trim())p.set('q',state.worldQuery.trim());
  updateHashQuery('/world',p);
  state.prefs.worldGroup=state.worldGroup; state.prefs.worldFreq=state.worldFreq; state.prefs.worldTheme=state.worldTheme; savePrefs();
}
function bindWorld(){
  syncWorldUrl();
  renderWorldGrid();
  $$('#worldThemeChips .chip').forEach(c=>c.addEventListener('click',()=>{ state.worldTheme=c.dataset.wtheme; state.worldLimit=48; $$('#worldThemeChips .chip').forEach(x=>x.classList.toggle('active',x===c)); syncWorldUrl(); renderWorldGrid(); }));
  $('#worldGroupSel')?.addEventListener('change',()=>{ state.worldGroup=$('#worldGroupSel').value; state.worldLimit=48; syncWorldUrl(); renderWorldGrid(); });
  $('#worldFreqSel')?.addEventListener('change',()=>{ state.worldFreq=$('#worldFreqSel').value; state.worldLimit=48; syncWorldUrl(); renderWorldGrid(); });
  const inp=$('#worldSearch'); if(inp)inp.addEventListener('input',()=>{ state.worldQuery=inp.value; state.worldLimit=48; syncWorldUrl(); renderWorldGrid(); });
  $('#worldMore')?.addEventListener('click',()=>{ state.worldLimit+=48; renderWorldGrid(); });
  $('#worldRandom')?.addEventListener('click',()=>{ const list=worldFiltered(); if(!list.length)return; const ind=list[Math.floor(Math.random()*list.length)]; openIndicator(ind.id); });
  $('#worldShare')?.addEventListener('click',copyCurrentLink);
}
const COMPARE_PRESETS = [
 ['price-basket','日常生活价格 6 项',['price-eggs','price-coffee','price-milk','price-gasoline','price-bread','price-bananas']],
 ['wage-inflation','工资与通胀 6 项',['wage-ahe','us-cpi-yoy','us-unemployment','fed-funds','us-10y','us-sentiment']],
 ['world-development','世界发展 6 项',['life-expectancy','gdp-per-capita','co2-per-capita','electricity-access','internet-users','urbanization']],
 ['energy-climate','能源与气候 6 项',['renewable-energy','co2-per-capita','forest-area','energy-use-per-capita','co2-mauna-loa-monthly','nasa-temperature-anomaly']],
 ['market-risk','市场与风险 6 项',['vix','hy-spread','t10y2y','nasdaq-composite','usdcny','gold-silver']]
];
function viewPairing(){
 return '<div class="page-head"><div><div class="eyebrow">Multi-Topic Comparison</div><h1 class="page-title">多主题对比</h1><p class="page-sub">按分类或搜索直接点击主题即可加入，最多 10 项同时叠加在一张归一化走势图里；也可以先用“主题组合”一键带入 6 条线。</p></div><div class="page-head-right"><span class="pill pill-data">'+esc(asOfText())+'</span><button class="btn" id="compareShare" type="button">复制当前视图链接</button></div></div><div class="card preset-card"><div class="card-title"><span>一键主题组合</span><span class="muted" style="font-size:11px">每组 6 条线，可继续增删</span></div><div class="preset-grid" id="comparePresets">'+COMPARE_PRESETS.map(([k,l])=>'<button class="preset-btn" type="button" data-cpreset="'+k+'"><strong>'+l+'</strong><small>6 条线同图叠加</small></button>').join('')+'</div></div><div class="compare-picker"><div class="card picker-card"><div class="card-title"><span>挑选主题</span><span class="muted" id="compareCount" style="font-size:11px"></span></div><div class="chip-row" id="compareCatTabs"></div><input class="input input-search" id="compareSearch" type="search" placeholder="搜索主题名称或英文名…" value="'+esc(state.compareQuery)+'" style="margin:8px 0 10px" /><div class="topic-option-grid" id="compareOptions"></div></div><div class="card selected-card"><div class="card-title"><span>已选主题</span><span class="tag muted" id="compareSelectedCount"></span></div><div id="compareSelected" class="compare-tray"></div><button class="btn btn-sm" id="compareClear" type="button" style="margin-top:10px">清空已选</button><div class="muted" style="font-size:11px;margin-top:8px">点已选卡片上的 × 可移除；颜色与图中线条一一对应。</div></div></div><div id="compareOut"></div>';
}
function multiTopicChartSVG(ids, height=360){
 const inds=ids.map(id=>state.macro.indicators.find(x=>x.id===id)).filter(Boolean); if(inds.length<2)return '';
 const maps=inds.map(annualSeries); let years=Object.keys(maps[0]).sort(); for(let i=1;i<maps.length;i++){ const set=new Set(Object.keys(maps[i])); years=years.filter(y=>set.has(y)); }
 if(years.length<2)return '<div class="notice">共同年份不足 2 年，换几个主题或检查频率差异。</div>';
 const series=inds.map((ind,i)=>{ const base=maps[i][years[0]]; return {name:ind.titleZh, points:years.map(y=>[y, base?maps[i][y]/base*100:0])}; });
 return '<div class="chart-box">'+multiLineChartSVG(series,{height,colors:SERIES_COLORS,showArea:false,yFormat:(v)=>fmt(v,0)})+'</div>';
}
function syncPairingUrl(){
  const p=new URLSearchParams();
  if(state.compareQuery.trim())p.set('q',state.compareQuery.trim());
  if(state.compareCat!=='all')p.set('cat',state.compareCat);
  p.set('ids',state.compareIds.join(','));
  updateHashQuery('/pairing',p);
  state.prefs.pairingIds=state.compareIds.slice(0,10); state.prefs.pairingCat=state.compareCat||'all'; savePrefs();
}
function bindPairing(){
 const groups=[...new Set(state.macro.indicators.map(x=>x.group))];
 const renderCatTabs=()=>{
  const box=$('#compareCatTabs'); if(!box)return;
  box.innerHTML=GROUP_CHOICES.map(([g,l])=>{ const count=g==='all'?state.macro.indicators.length:state.macro.indicators.filter(x=>x.group===g).length; return '<button class="chip '+(state.compareCat===g?'active':'')+'" type="button" data-ccat="'+g+'">'+l+' <span class="muted" style="font-size:10px">'+count+'</span></button>'; }).join('');
  $$('[data-ccat]',box).forEach(b=>b.addEventListener('click',()=>{ state.compareCat=b.dataset.ccat; syncPairingUrl(); renderCatTabs(); renderOptions(); }));
 };
 const filteredTopics=()=>{
  const q=state.compareQuery.trim().toLowerCase();
  return state.macro.indicators.filter(ind=>{ if(state.compareCat!=='all'&&ind.group!==state.compareCat)return false; if(!q)return true; return (ind.titleZh+' '+(ind.titleEn||'')+' '+ind.id).toLowerCase().includes(q); });
 };
 const renderOptions=()=>{
  const box=$('#compareOptions'); if(!box)return; const st=box.scrollTop; const items=filteredTopics();
  box.innerHTML=items.map(ind=>{ const on=state.compareIds.includes(ind.id); return '<button class="topic-option '+(on?'on':'')+'" type="button" data-topic-id="'+esc(ind.id)+'"><span class="topic-opt-main"><span class="topic-opt-title">'+esc(ind.titleZh)+'</span><span class="topic-opt-meta">'+esc(groupLabel(ind.group))+' · '+esc(ind.frequency||'annual')+' · '+esc(ind.unitZh||'')+'</span></span><span class="topic-opt-check">'+(on?'✓':'+')+'</span></button>'; }).join('')||'<div class="muted" style="padding:20px">没有匹配主题，换个关键词或分类。</div>';
  box.scrollTop=st;
  $$('[data-topic-id]',box).forEach(b=>b.addEventListener('click',async()=>{ const id=b.dataset.topicId; if(state.compareIds.includes(id)){ state.compareIds=state.compareIds.filter(x=>x!==id); } else { if(state.compareIds.length>=10){ toast('最多同时对比 10 个主题'); return; } state.compareIds.push(id); await ensureIndicator(id).catch(()=>{}); } syncPairingUrl(); renderOptions(); renderSelected(); drawOut(); }));
  const c=$('#compareCount'); if(c)c.textContent=items.length+' 个可选主题';
 };
 const renderSelected=()=>{
  const box=$('#compareSelected'); if(!box)return;
  box.innerHTML=state.compareIds.length?state.compareIds.map((id,i)=>{const ind=state.macro.indicators.find(x=>x.id===id); return ind?'<div class="compare-tray-item"><span class="tray-dot" style="background:'+SERIES_COLORS[i%14]+'"></span><span class="tray-text"><strong>'+esc(ind.titleZh)+'</strong><small>'+esc(groupLabel(ind.group))+'</small></span><button class="tray-remove" type="button" data-rm-topic="'+esc(id)+'" aria-label="移除">×</button></div>':'';}).join(''):'<div class="muted" style="font-size:12px;padding:10px 0">还没有选择主题，从左侧点击加入。</div>';
  $$('[data-rm-topic]',box).forEach(b=>b.addEventListener('click',()=>{ state.compareIds=state.compareIds.filter(id=>id!==b.dataset.rmTopic); syncPairingUrl(); renderOptions(); renderSelected(); drawOut(); }));
  const cnt=$('#compareSelectedCount'); if(cnt)cnt.textContent=state.compareIds.length+' / 10 项';
 };
 const drawOut=()=>{
  const out=$('#compareOut'); if(!out)return; const ids=state.compareIds;
  if(ids.length<2){ out.innerHTML='<div class="notice">至少选择 2 个主题才能生成对比图。</div>'; return; }
  const inds=ids.map(id=>state.macro.indicators.find(x=>x.id===id)).filter(Boolean); const maps=inds.map(annualSeries); let years=Object.keys(maps[0]).sort(); for(let i=1;i<maps.length;i++){const st=new Set(Object.keys(maps[i]));years=years.filter(y=>st.has(y));}
  out.innerHTML='<div class="card"><div class="card-title"><span>'+esc(ids.length)+' 个主题 · 归一化走势（首年=100）</span><span class="tag muted">'+esc(years.length?years[0]+'–'+years.at(-1):'无共同年份')+' · '+years.length+' 年</span></div>'+multiTopicChartSVG(ids,380)+'<div class="muted" style="font-size:11px;margin-top:6px">所有序列按共同年度对齐并指数化首年=100；仅作探索性比较，相关性不等于因果，不构成投资建议。</div></div>';
 };
 const markPreset=()=>{ $$('#comparePresets [data-cpreset]').forEach(x=>{ const preset=COMPARE_PRESETS.find(p=>p[0]===x.dataset.cpreset); const same=preset&&preset[2].length===state.compareIds.length&&preset[2].every(id=>state.compareIds.includes(id)); x.classList.toggle('active',!!same); }); };
 $$('#comparePresets [data-cpreset]').forEach(b=>b.addEventListener('click',async()=>{ const preset=COMPARE_PRESETS.find(x=>x[0]===b.dataset.cpreset); if(!preset)return; state.compareIds=preset[2].slice(0,10).filter(id=>state.macro.indicators.some(x=>x.id===id)); await ensureIdsLoaded(state.compareIds).catch(()=>{}); syncPairingUrl(); markPreset(); renderOptions(); renderSelected(); drawOut(); }));
 $('#compareSearch')?.addEventListener('input',()=>{ state.compareQuery=$('#compareSearch').value; syncPairingUrl(); renderOptions(); });
 $('#compareClear')?.addEventListener('click',()=>{ state.compareIds=[]; syncPairingUrl(); markPreset(); renderOptions(); renderSelected(); drawOut(); });
 $('#compareShare')?.addEventListener('click',copyCurrentLink);
 syncPairingUrl(); renderCatTabs(); renderOptions(); renderSelected(); markPreset(); drawOut();
}
function viewTranslator(){
 const opts=[['electricity','人均用电量（千瓦时/年）'],['co2','人均 CO₂（吨/年）'],['gas','汽油（加仑）']].map(([k,n])=>'<option value="'+k+'">'+n+'</option>').join('');
 return '<div class="page-head"><div><div class="eyebrow">Everyday Ruler</div><h1 class="page-title">数字换日常</h1><p class="page-sub">输入一个数字，自动生成一张生活尺度图卡；换算系数是公开近似值，仅用于感知数量级。</p></div></div><div class="card" style="margin-bottom:12px"><label class="muted">主题 <select id="trKind" class="select">'+opts+'</select></label> <label class="muted">数值 <input id="trVal" class="input" type="number" value="1000" step="1" /></label> <button class="btn btn-primary" id="trRun" type="button">生成图卡</button></div><div id="trOut"></div>';
}
function translatorSVG(title,big,sub,color){
 return '<svg viewBox="0 0 420 180" role="img" aria-label="'+esc(title)+'" style="width:100%;height:auto;display:block"><rect width="420" height="180" rx="16" fill="var(--surface-2,#1b1f2a)"/><circle cx="52" cy="52" r="24" fill="'+color+'" opacity="0.25"/><circle cx="52" cy="52" r="9" fill="'+color+'"/><text x="90" y="46" font-size="14" fill="var(--muted,#9aa3b2)" font-family="sans-serif">'+esc(title)+'</text><text x="90" y="92" font-size="38" font-weight="700" fill="var(--text,#fff)" font-family="sans-serif">'+esc(big)+'</text><text x="90" y="124" font-size="13" fill="var(--secondary,#c2c8d4)" font-family="sans-serif">'+esc(sub)+'</text></svg>';
}
function bindTranslator(){
 const run=()=>{const k=$('#trKind')?.value||'electricity',v=Number($('#trVal')?.value||0);let html='';if(k==='electricity'){html=translatorSVG('相当于手机充电','≈ '+(v/0.012).toFixed(0)+' 次','假设每次充电 12 Wh；公式：用电量 ÷ 12 Wh','var(--chart-1, #e4572e)')+translatorSVG('相当于 LED 照明','≈ '+(v/0.01).toFixed(0)+' 小时','假设 10 W LED 灯；公式：用电量 ÷ 10 W','var(--chart-2, #2d6cdf)');}else if(k==='co2'){html=translatorSVG('相当于汽油排放','≈ '+(v/0.17).toFixed(0)+' 升','假设 2.3 kg CO₂/升；公式：排放量 ÷ 2.3','var(--chart-1, #e4572e)')+translatorSVG('相当于树木吸收','≈ '+(v/4.6).toFixed(0)+' 棵·年','假设 4.6 kg CO₂/棵/年，示意值','var(--chart-3, #2e8b57)');}else{html=translatorSVG('相当于多少升','≈ '+(v*3.785).toFixed(1)+' 升','1 加仑 = 3.785 升','var(--chart-2, #2d6cdf)')+translatorSVG('相当于多少 CO₂','≈ '+(v*3.785*2.3).toFixed(0)+' kg','假设 2.3 kg CO₂/升','var(--chart-1, #e4572e)');}$('#trOut').innerHTML='<div class="grid grid-2" style="align-items:start">'+html+'</div><div class="muted" style="font-size:11px;margin-top:8px">换算系数为公开近似值，仅用于感知数量级，不构成精确核算或投资建议。</div>';};
 $('#trRun')?.addEventListener('click',run); run();
}
function roomsFiltered(){
  const q=state.roomQuery.trim().toLowerCase();
  const rooms=state.rooms?.rooms||[];
  return q?rooms.filter(r=>[r.titleZh,r.titleEn||'',r.subtitleZh,r.subtitleEn||'',...(r.tags||[])].join(' ').toLowerCase().includes(q)):rooms;
}
function syncRoomsUrl(){
  const p=new URLSearchParams();
  if(state.roomQuery.trim())p.set('q',state.roomQuery.trim());
  updateHashQuery('/rooms',p);
}
function viewRooms() {
  const allRooms = state.rooms?.rooms || [];
  const rooms = roomsFiltered();
  const cards = rooms.map((r) => '<article class="card room-card" style="padding:14px;margin-bottom:12px"><a href="#/room/' + esc(r.slug) + '" style="text-decoration:none;color:inherit;display:block"><div class="room-thumb" style="border-radius:10px;overflow:hidden;background:rgba(127,127,127,.08);margin-bottom:10px">' + r.variants[0].svg + '</div><div class="card-title"><span>' + esc(r.titleZh) + '</span><span class="tag muted">' + r.variants.length + ' 图</span></div><p class="muted" style="font-size:12px;margin:4px 0 0">' + esc(r.subtitleZh) + '</p><div class="muted" style="font-size:11px;margin-top:6px">' + (r.tags || []).map((t) => '#' + esc(t)).join(' ') + '</div></a></article>').join('') || '<div class="notice">没有匹配的图室，换个关键词试试。</div>';
  return '<div class="page-head"><div><div class="eyebrow">Visual Rooms</div><h1 class="page-title">奇异图室</h1><p class="page-sub">' + allRooms.length + ' 个主题房间：先看图，再读方法与边界；与图表站同源，全部由真实公开指标预计算生成。</p></div><div class="page-head-right"><span class="pill pill-data">'+esc(asOfText())+'</span><button class="btn" id="roomsShare" type="button">复制当前视图链接</button><a class="btn" href="#/duel">国家对决</a></div></div><div class="card" style="padding:12px;margin-bottom:12px;display:flex;flex-wrap:wrap;gap:10px;align-items:center"><input class="input input-search" id="roomsSearch" type="search" placeholder="搜索图室名称、说明或标签…" value="' + esc(state.roomQuery) + '" style="max-width:340px" /><span class="muted" id="roomsCount" style="font-size:11px">显示 ' + rooms.length + ' / 共 ' + allRooms.length + ' 个图室</span></div><div class="grid grid-2 room-grid" style="align-items:start">' + cards + '</div>';
}
function bindRooms(){
  syncRoomsUrl();
  const inp = $('#roomsSearch');
  if (inp) inp.addEventListener('input', () => {
    state.roomQuery = inp.value; const pos = inp.selectionStart;
    const view = $('#view'); view.innerHTML = viewRooms(); bindGlobalOpeners(view); bindRooms();
    const ni = $('#roomsSearch'); if (ni) { ni.focus(); try { ni.setSelectionRange(pos, pos); } catch {} }
  });
  $('#roomsShare')?.addEventListener('click', copyCurrentLink);
}
function viewRoom(slug) {
  const rooms = state.rooms?.rooms || [];
  const room = rooms.find((r) => r.slug === slug);
  if (!room) return '<div class="page-head"><div><h1 class="page-title">未找到图室</h1><p class="page-sub"><a href="#/rooms">返回奇异图室</a></p></div></div>';
  const cards = room.variants.map((v) => '<article class="card" style="padding:14px;margin-bottom:12px"><div class="card-title"><span>' + esc(v.labelZh) + '</span></div><div class="room-chart" style="border-radius:10px;overflow:hidden;background:rgba(127,127,127,.05);margin:8px 0">' + v.svg + '</div><p class="muted" style="font-size:12px;margin:4px 0 8px">' + esc(v.captionZh) + '</p><div class="chip-row">' + (v.indicatorIds || []).map((id) => '<button class="chip" type="button" data-open-ind="' + esc(id) + '">' + esc(id) + '</button>').join('') + '</div></article>').join('');
  const links = (room.indicatorIds || []).map((id) => '<button class="chip" type="button" data-open-ind="' + esc(id) + '">' + esc(id) + '</button>').join('');
  return '<div class="page-head"><div><div class="eyebrow">Visual Room · ' + esc(room.slug) + '</div><h1 class="page-title">' + esc(room.titleZh) + '</h1><p class="page-sub">' + esc(room.subtitleZh) + '</p></div><div class="page-head-right"><span class="pill pill-data">'+esc(asOfText())+'</span><a class="btn" href="#/rooms">← 全部图室</a></div></div><div class="notice" style="margin-bottom:12px"><strong>如何读：</strong>' + esc(room.howZh) + '</div><div class="grid grid-2" style="align-items:start">' + cards + '</div><div class="card" style="padding:14px;margin-top:12px"><div class="card-title"><span>数据与方法</span></div><p style="font-size:13px">' + esc(room.methodZh) + '</p><p class="muted" style="font-size:12px">边界：' + esc((room.limitsZh || []).join(' ')) + '</p><div class="chip-row" style="margin-top:8px">' + links + '</div><p class="muted" style="font-size:11px;margin-top:8px">与图表站同源：' + esc('https://charts.51invest.com/rooms/' + room.slug + '/') + '</p></div>';
}
function viewDuel() {
  const room = (state.rooms?.rooms || []).find((r) => r.slug === 'country-duel');
  if (!room) return viewRooms();
  const cards = room.variants.map((v) => '<article class="card" style="padding:14px;margin-bottom:12px"><div class="card-title"><span>' + esc(v.labelZh) + '</span></div><div class="room-chart" style="border-radius:10px;overflow:hidden;background:rgba(127,127,127,.05);margin:8px 0">' + v.svg + '</div><p class="muted" style="font-size:12px">' + esc(v.captionZh) + '</p></article>').join('');
  return '<div class="page-head"><div><div class="eyebrow">Country Duel</div><h1 class="page-title">国家对决卡</h1><p class="page-sub">' + esc(room.subtitleZh) + '</p></div><div class="page-head-right"><a class="btn" href="#/rooms">← 全部图室</a></div></div><p class="muted" style="font-size:12px;margin-bottom:12px">' + esc(room.howZh) + '</p><div class="grid grid-2" style="align-items:start">' + cards + '</div>';
}
function curiosityFiltered() {
  const idx = state.curiosityIndex;
  if (!idx) return [];
  const q = state.curiosityQuery.trim().toLowerCase();
  return idx.items.filter((it) => {
    if (state.curiosityGrade !== 'all' && it.grade !== state.curiosityGrade) return false;
    if (!q) return true;
    return `${it.titleZh} ${it.titleEn || ''} ${it.indicatorA} ${it.indicatorB} ${it.slug}`.toLowerCase().includes(q);
  });
}
function viewCuriosities() {
  const idx = state.curiosityIndex;
  const total = idx?.count || 0;
  const grades = idx?.grades || {};
  const defs = [['all', '全部', total], ['contemporaneous', '同期相关', grades.contemporaneous || 0], ['descriptive', '描述性', grades.descriptive || 0], ['lead-signal', '领先信号', grades['lead-signal'] || 0]];
  const chips = defs.map(([k, l, n]) => `<button class="chip ${state.curiosityGrade === k ? 'active' : ''}" type="button" data-cgrade="${k}">${l} <span class="muted" style="font-size:10px">${n}</span></button>`).join('');
  return `<div class="page-head"><div><div class="eyebrow">Curiosity Atlas</div><h1 class="page-title">奇趣图集</h1><p class="page-sub">${total} 组真实主题两两成图，并附研究笔记：首屏只加载 24 组卡片、所需研究笔记与指标分片，其余按需读取；相关不等于因果，不构成投资建议。</p></div><div class="page-head-right"><span class="pill pill-data">${esc(asOfText())}</span><button class="btn" id="curiosityShare" type="button">复制当前视图链接</button><button class="btn btn-primary" id="randomCuriosity" type="button">随机看一张 ✦</button></div></div>
    <div class="card" style="margin-bottom:12px"><div class="chip-row" id="curiosityGradeChips" style="margin-bottom:10px">${chips}</div><div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center"><input class="input input-search" id="curiositySearch" type="search" placeholder="搜索主题名称、指标代码…" value="${esc(state.curiosityQuery)}" style="max-width:320px" /><span class="muted" id="curiosityCount" style="font-size:11px"></span></div></div>
    <div class="grid grid-2" id="curiosityGrid" style="align-items:start"><div class="muted" style="padding:20px">正在加载图卡与研究笔记…</div></div>
    <div style="text-align:center;margin-top:16px"><button class="btn" id="curiosityMore" type="button">显示更多</button></div>`;
}
let curiosityRenderSeq = 0;
async function renderCuriosityGrid() {
  const grid = $('#curiosityGrid');
  if (!grid) return;
  const seq = ++curiosityRenderSeq;
  const list = curiosityFiltered();
  const shown = list.slice(0, state.curiosityLimit);
  grid.innerHTML = '<div class="muted" style="padding:20px">正在加载图卡与研究笔记…</div>';
  try { await ensureCuriosityCards(shown); } catch (e) {
    if (seq === curiosityRenderSeq) grid.innerHTML = `<div class="notice">图卡加载失败：${esc(e.message)}</div>`;
    return;
  }
  if (seq !== curiosityRenderSeq || !document.body.contains(grid)) return;
  const cards = shown.map((it) => {
    const rec = state.curiosityCards.get(it.slug);
    if (!rec) return '';
    const { c, n } = rec;
    const r = c.correlation == null ? '—' : esc(String(c.correlation));
    const gradeLabel = esc(n?.gradeZh || it.gradeZh || it.grade);
    const roll = n?.rolling?.windows?.length ? n.rolling.windows.slice(0, 4).map((w) => `${w.period}: r=${w.r}`).join('；') : '';
    const note = n ? `<details class="curiosity-note" style="margin-top:8px"><summary style="cursor:pointer;font-size:12px;color:var(--accent)">研究笔记：${esc(n.gradeZh || '')} · ${esc(n.period || '')}</summary><div style="font-size:12px;line-height:1.65;color:var(--secondary);margin-top:6px"><p style="margin:4px 0"><strong>假设：</strong>${esc(n.hypothesisZh || '')}</p><p style="margin:4px 0"><strong>对齐：</strong>${esc(n.alignmentZh || '')}</p>${roll ? `<p style="margin:4px 0"><strong>滚动窗口：</strong>${esc(roll)}</p>` : ''}<p style="margin:4px 0"><strong>结论：</strong>${esc(n.conclusionZh || '')}</p><p style="margin:4px 0"><strong>反例与边界：</strong>${esc((n.counterexamplesZh || []).join(' '))}</p><p style="margin:4px 0"><strong>复算：</strong>${esc(n.reproducible?.script || '')}${n.reproducible?.formula ? ' · ' + esc(n.reproducible.formula) : ''}</p></div></details>` : '';
    return `<div class="card" style="margin-bottom:12px" data-curiosity-slug="${esc(c.slug)}"><div class="card-title"><span>${esc(c.titleZh)}</span><span class="tag muted">r = ${r}</span></div>${pairChartSVG(c.indicatorA, c.indicatorB, 200)}<div class="muted" style="font-size:11px">${esc(c.period)} · 来源：${esc(c.sourceA)} / ${esc(c.sourceB)} · ${gradeLabel}</div>${note}</div>`;
  }).join('');
  grid.innerHTML = cards || '<div class="muted" style="padding:20px">没有匹配的对照，换个关键词或分级。</div>';
  const cEl = $('#curiosityCount');
  if (cEl) cEl.textContent = `已显示 ${shown.length} / 筛选 ${list.length} / 共 ${state.curiosityIndex?.count || 0} 组`;
  const more = $('#curiosityMore');
  if (more) { more.style.display = list.length > state.curiosityLimit ? 'inline-flex' : 'none'; more.textContent = `显示更多（已显示 ${shown.length} / ${list.length}）`; }
}
function syncCuriositiesUrl(){
  const p=new URLSearchParams();
  if(state.curiosityQuery.trim())p.set('q',state.curiosityQuery.trim());
  if(state.curiosityGrade!=='all')p.set('grade',state.curiosityGrade);
  updateHashQuery('/curiosities',p);
  state.prefs.curiosityGrade=state.curiosityGrade; savePrefs();
}
function bindCuriosities() {
  syncCuriositiesUrl();
  const gradeChips = $('#curiosityGradeChips');
  if (gradeChips) {
    $$('[data-cgrade]', gradeChips).forEach((b) => b.addEventListener('click', () => {
      state.curiosityGrade = b.dataset.cgrade; state.curiosityLimit = 24;
      $$('[data-cgrade]', gradeChips).forEach((x) => x.classList.toggle('active', x === b));
      syncCuriositiesUrl();
      renderCuriosityGrid();
    }));
  }
  const search = $('#curiositySearch');
  if (search) search.addEventListener('input', () => { state.curiosityQuery = search.value; state.curiosityLimit = 24; syncCuriositiesUrl(); renderCuriosityGrid(); });
  $('#curiosityShare')?.addEventListener('click', copyCurrentLink);
  $('#curiosityMore')?.addEventListener('click', () => { state.curiosityLimit += 24; renderCuriosityGrid(); });
  $('#randomCuriosity')?.addEventListener('click', async () => {
    const list = curiosityFiltered(); if (!list.length) return;
    const it = list[Math.floor(Math.random() * list.length)];
    try { await ensureCuriosityCards([it]); } catch {}
    toast('随机：' + it.titleZh + '（r = ' + (it.correlation ?? '—') + '）');
    const el = document.querySelector(`[data-curiosity-slug="${typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(it.slug) : it.slug}"]`);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  });
  renderCuriosityGrid();
}

function viewMacro() {
  return `
    <div class="page-head">
      <div>
        <div class="eyebrow">Macro Dashboard</div>
        <h1 class="page-title">宏观指标</h1>
        <p class="page-sub">${state.macro.indicators.length} 项来自 51invest 数据观象台快照的指标：涵盖利率、通胀、汇率与市场风险，也加入世界银行 WDI 的人口、寿命、环境、能源与日常生活主题。点击任意指标查看走势、方法和局限。</p>
      </div>
      <div class="page-head-right"><span class="pill pill-data">${esc(asOfText())}</span></div>
    </div>
    <div class="toolbar">
      <div class="chip-row" id="macroChips">
        ${[['all', '全部'], ['society', '人口与社会'], ['environment', '环境与能源'], ['daily', '日常生活'], ['market', '市场与风险'], ['real', '实体与通胀'], ['global', '利率与全球']].map(([g, label]) => `<button class="chip ${state.macroGroup === g ? 'active' : ''}" type="button" data-group="${g}">${label}</button>`).join('')}
      </div>
      <input class="input input-search" id="macroSearch" type="search" placeholder="筛选指标名称或来源…" value="${esc(state.macroQuery)}" />
      <span class="muted mono" id="macroCount" style="font-size:11px"></span>
    </div>
    <div class="ind-grid" id="macroGrid"></div>`;
}
function renderMacroGrid() {
  const q = state.macroQuery.trim().toLowerCase();
  const list = state.macro.indicators.filter((ind) => {
    if (state.macroGroup !== 'all' && ind.group !== state.macroGroup) return false;
    if (!q) return true;
    return `${ind.titleZh} ${ind.titleEn || ''} ${ind.sourceZh || ''} ${ind.id}`.toLowerCase().includes(q);
  });
  const grid = $('#macroGrid');
  if (!grid) return;
  grid.innerHTML = list.length ? list.map((ind, i) => indCardHTML(ind, i)).join('') : '<div class="muted" style="padding:30px">没有匹配的指标，试试其他关键词。</div>';
  bindGlobalOpeners(grid);
  const count = $('#macroCount');
  if (count) count.textContent = `${list.length} / ${state.macro.indicators.length} 项`;
}
function bindMacro() {
  renderMacroGrid();
  $$('#macroChips .chip').forEach((c) => c.addEventListener('click', () => {
    state.macroGroup = c.dataset.group;
    $$('#macroChips .chip').forEach((x) => x.classList.toggle('active', x === c));
    renderMacroGrid();
  }));
  const input = $('#macroSearch');
  if (input) input.addEventListener('input', () => { state.macroQuery = input.value; renderMacroGrid(); });
}

/* ---------- valuation: DCF + bond ---------- */
function dcfDefaults() {
  return { revenue: 10, growth: 8, terminal: 2.5, margin: 20, tax: 21, wacc: 9, netCash: 0, shares: 10 };
}
function readDCFInputs() {
  const num = (id, d) => { const v = parseFloat($(id)?.value); return Number.isFinite(v) ? v : d; };
  return {
    revenue: num('#dcfRevenue', 0), growth: num('#dcfGrowth', 0), terminal: num('#dcfTerminal', 0),
    margin: num('#dcfMargin', 0), tax: num('#dcfTax', 0), wacc: num('#dcfWacc', 0),
    netCash: num('#dcfNetCash', 0), shares: num('#dcfShares', 0)
  };
}
function computeDCF(i) {
  const g = i.growth / 100, tg = i.terminal / 100, m = i.margin / 100, tax = i.tax / 100, r = i.wacc / 100;
  const fcfs = [];
  let pvSum = 0;
  for (let t = 1; t <= 5; t++) {
    const rev = i.revenue * Math.pow(1 + g, t);
    const fcf = rev * m * (1 - tax);
    const pv = fcf / Math.pow(1 + r, t);
    fcfs.push({ t, rev, fcf, pv });
    pvSum += pv;
  }
  const valid = r > tg && i.shares > 0 && i.revenue > 0;
  const tv = valid ? (fcfs[4].fcf * (1 + tg)) / (r - tg) : null;
  const pvTv = valid ? tv / Math.pow(1 + r, 5) : null;
  const ev = valid ? pvSum + pvTv : null;
  const equity = valid ? ev + i.netCash : null;
  const perShare = valid ? (equity / i.shares) * 10 : null;
  return { fcfs, pvSum, tv, pvTv, ev, equity, perShare, valid, tvShare: valid ? pvTv / ev * 100 : null };
}
function dcfSensitivity(base) {
  const waccs = [-1, -0.5, 0, 0.5, 1].map((x) => base.wacc + x);
  const tgs = [-0.5, -0.25, 0, 0.25, 0.5].map((x) => base.terminal + x);
  return { waccs, tgs, grid: waccs.map((w) => tgs.map((tg) => computeDCF({ ...base, wacc: w, terminal: tg }).perShare)) };
}
function updateDCF() {
  const inputs = readDCFInputs();
  const out = computeDCF(inputs);
  const result = $('#dcfResult');
  if (!result) return;
  if (!out.valid) {
    result.innerHTML = '<div class="notice">请输入有效假设（营收 > 0、股数 > 0，且折现率 WACC > 永续增长率）。</div>';
    $('#dcfSens').innerHTML = '';
    $('#dcfFcfChart').innerHTML = '';
    return;
  }
  result.innerHTML = `
    <div class="eyebrow">每股内在价值（教学测算）</div>
    <div class="big-result">$${fmt(out.perShare, 2)}</div>
    <div class="result-note">自定义假设 · 不是目标价或投资建议</div>
    <div class="result-split">
      <div><span>企业价值 EV</span><b>${fmtBig(out.ev * 1e9)}</b></div>
      <div><span>股权价值</span><b>${fmtBig(out.equity * 1e9)}</b></div>
      <div><span>终值占 EV</span><b>${fmt(out.tvShare, 1)}%</b></div>
      <div><span>第 5 年自由现金流</span><b>${fmtBig(out.fcfs[4].fcf * 1e9)}</b></div>
    </div>`;
  // FCF bar chart
  drawBarChart($('#dcfFcfChart'), out.fcfs.map((f) => ({ label: `Y${f.t}`, revenue: f.fcf * 1e9, netIncome: f.pv * 1e9 })), { height: 220 });
  // add custom legend
  const ch = $('#dcfFcfChart');
  if (ch && ch.querySelector('.legend')) ch.querySelector('.legend').innerHTML = '<span><i style="background:var(--accent)"></i>自由现金流 FCF</span><span><i style="background:var(--series-2)"></i>折现到今天的现值</span>';
  // sensitivity table
  const sens = dcfSensitivity(inputs);
  const rows = sens.waccs.map((w, ri) => `<tr><th>${fmt(w, 2)}%</th>${sens.tgs.map((tg, ci) => `<td class="${Math.abs(w - inputs.wacc) < 1e-6 && Math.abs(tg - inputs.terminal) < 1e-6 ? 'cur' : ''}">${sens.grid[ri][ci] == null ? '—' : '$' + fmt(sens.grid[ri][ci], 2)}</td>`).join('')}</tr>`).join('');
  $('#dcfSens').innerHTML = `<table class="data sens-table"><thead><tr><th>WACC ↓ / 永续增长 →</th>${sens.tgs.map((tg) => `<th>${fmt(tg, 2)}%</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table>`;
  state.dcfInputs = inputs;
}
function viewValuation(tab = 'dcf') {
  const d = state.dcfInputs || dcfDefaults();
  const b = state.bondInputs;
  const tabs = `<div class="tool-tabs"><button type="button" data-vtab="dcf" class="${tab === 'dcf' ? 'active' : ''}">DCF 估值</button><button type="button" data-vtab="bond" class="${tab === 'bond' ? 'active' : ''}">债券计算器</button></div>`;
  if (tab === 'bond') {
    return `
      <div class="page-head"><div><div class="eyebrow">Fixed Income Toolkit · 教学测算</div><h1 class="page-title">债券定价测算</h1><p class="page-sub">债券定价、到期收益率、久期与凸性；纯浏览器计算，输入不离开本机，仅供学习研究。</p></div></div>
      ${tabs}
      <div class="two-col">
        <div class="card">
          <div class="card-title"><span>债券参数</span></div>
          <div class="form-grid">
            <div class="field"><label>面值 <small>每张</small></label><input class="input" id="bondFace" type="number" step="1" value="${b.face}" /></div>
            <div class="field"><label>票面利率 <small>年化 %</small></label><input class="input" id="bondCoupon" type="number" step="0.1" value="${b.coupon}" /></div>
            <div class="field"><label>剩余期限 <small>年</small></label><input class="input" id="bondYears" type="number" step="1" value="${b.years}" /></div>
            <div class="field"><label>到期收益率 <small>年化 %</small></label><input class="input" id="bondYtm" type="number" step="0.1" value="${b.ytm}" /></div>
            <div class="field"><label>付息频率 <small>次/年</small></label><select class="input" id="bondFreq"><option value="2" ${b.freq === 2 ? 'selected' : ''}>半年一次 (2)</option><option value="1" ${b.freq === 1 ? 'selected' : ''}>每年一次 (1)</option><option value="4" ${b.freq === 4 ? 'selected' : ''}>每季一次 (4)</option></select></div>
          </div>
          <div class="notice" style="margin-top:12px">债券价格 = 未来票息与本金按到期收益率折现之和。假设收益率曲线平坦、无违约、无税收与流动性调整。</div>
        </div>
        <div class="stack">
          <div class="card result-card" id="bondResult"></div>
          <div class="card"><div class="card-title"><span>价格—收益率曲线</span><span class="tag muted">教学示意</span></div><div class="chart-box" id="bondChart"><div class="chart-tip"></div></div></div>
        </div>
      </div>`;
  }
  return `
    <div class="page-head"><div><div class="eyebrow">Valuation Workbench · 教学测算</div><h1 class="page-title">DCF 估值测算</h1><p class="page-sub">输入自定义的营收、利润率、税率、折现率与股数假设，查看五年现金流测算与敏感性表。纯浏览器计算，所有结果仅供学习研究，不构成投资建议，也不是目标价或估值意见。</p></div></div>
    ${tabs}
    <div class="two-col">
      <div class="card">
        <div class="card-title"><span>DCF 假设</span><span class="tag muted">5 年现金流 + 终值</span></div>
        <div class="form-grid">
          <div class="field"><label>基期营业收入 <small>十亿美元</small></label><input class="input" id="dcfRevenue" type="number" step="0.1" value="${d.revenue}" /></div>
          <div class="field"><label>前 5 年营收增速 <small>年化 %</small></label><input class="input" id="dcfGrowth" type="number" step="0.1" value="${d.growth}" /></div>
          <div class="field"><label>营业利润率 <small>%</small></label><input class="input" id="dcfMargin" type="number" step="0.1" value="${d.margin}" /></div>
          <div class="field"><label>有效税率 <small>%</small></label><input class="input" id="dcfTax" type="number" step="0.1" value="${d.tax}" /></div>
          <div class="field"><label>折现率 WACC <small>%</small></label><input class="input" id="dcfWacc" type="number" step="0.1" value="${d.wacc}" /></div>
          <div class="field"><label>永续增长率 <small>%</small></label><input class="input" id="dcfTerminal" type="number" step="0.1" value="${d.terminal}" /></div>
          <div class="field"><label>净现金 / 净债务 <small>十亿美元，现金为正</small></label><input class="input" id="dcfNetCash" type="number" step="0.1" value="${d.netCash}" /></div>
          <div class="field"><label>稀释股数 <small>亿股</small></label><input class="input" id="dcfShares" type="number" step="0.1" value="${d.shares}" /></div>
        </div>
        <div class="notice" style="margin-top:12px"><strong>简化假设：</strong>自由现金流 = 营业收入 × 营业利润率 × (1 − 税率)；未单独建模资本开支、折旧与营运资本变化；净现金与股数需要按自己的假设填写；<strong>不是投资建议或目标价</strong>。</div>
      </div>
      <div class="stack">
        <div class="card result-card" id="dcfResult"></div>
        <div class="card"><div class="card-title"><span>预测自由现金流与现值</span><span class="tag muted">十亿美元</span></div><div id="dcfFcfChart"></div></div>
      </div>
    </div>
    <div class="section-head"><h2>敏感性分析 · 每股价值（美元）</h2><span class="muted" style="font-size:11px">行：WACC；列：永续增长率；黄框为当前假设</span></div>
    <div class="table-wrap"><table class="data sens-table" id="dcfSens"></table></div>`;
}
function updateBond() {
  const num = (id, d) => { const v = parseFloat($(id)?.value); return Number.isFinite(v) ? v : d; };
  const face = num('#bondFace', 100), cpn = num('#bondCoupon', 4.5) / 100, years = Math.max(0.01, num('#bondYears', 10)), y = num('#bondYtm', 4.2) / 100, f = Math.max(1, Math.round(num('#bondFreq', 2)));
  state.bondInputs = { face, coupon: cpn * 100, years, ytm: y * 100, freq: f };
  const N = Math.max(1, Math.round(years * f));
  const i = y / f, c = face * cpn / f;
  let price = 0, mac = 0, conv = 0;
  for (let k = 1; k <= N; k++) {
    const cf = c + (k === N ? face : 0);
    const pv = cf / Math.pow(1 + i, k);
    price += pv;
    mac += (k / f) * pv;
    conv += (k * (k + 1) / (f * f)) * pv / Math.pow(1 + i, 2);
  }
  mac /= price; conv /= price;
  const mod = mac / (1 + i);
  const curY = (face * cpn) / price * 100;
  const el = $('#bondResult');
  if (!el) return;
  el.innerHTML = `<div class="eyebrow">债券理论价格</div><div class="big-result">${fmt(price, 2)}</div><div class="result-note">每 ${fmt(face, 0)} 面值 · 到期收益率 ${fmt(y * 100, 2)}% · 票面利率 ${fmt(cpn * 100, 2)}%</div>
    <div class="result-split">
      <div><span>当前收益率</span><b>${fmt(curY, 2)}%</b></div>
      <div><span>麦考利久期</span><b>${fmt(mac, 2)} 年</b></div>
      <div><span>修正久期</span><b>${fmt(mod, 2)}</b></div>
      <div><span>凸性</span><b>${fmt(conv, 2)}</b></div>
    </div>`;
  drawBondCurve(y, f, c, face, N);
}
function drawBondCurve(y, f, c, face, N) {
  const pts = [];
  for (let k = -20; k <= 20; k++) {
    const yy = Math.max(0.0001, y + k * 0.003);
    let p = 0; const ii = yy / f;
    for (let t = 1; t <= N; t++) p += (c + (t === N ? face : 0)) / Math.pow(1 + ii, t);
    pts.push({ y: yy * 100, p });
  }
  const box = $('#bondChart');
  if (!box) return;
  const W = 900, H = 230, m = { l: 56, r: 14, t: 14, b: 28 };
  const pw = W - m.l - m.r, ph = H - m.t - m.b;
  const ps = pts.map((p) => p.p);
  let min = Math.min(...ps), max = Math.max(...ps);
  const pad = (max - min) * 0.1 || 1; min -= pad; max += pad;
  const X = (i) => m.l + (i / (pts.length - 1)) * pw;
  const Y = (v) => m.t + (1 - (v - min) / (max - min)) * ph;
  const path = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${X(i).toFixed(1)},${Y(p.p).toFixed(1)}`).join(' ');
  const grid = [];
  for (let i = 0; i <= 4; i++) {
    const v = min + (max - min) * (i / 4);
    grid.push(`<line x1="${m.l}" x2="${W - m.r}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}" stroke="var(--grid-line)"/><text x="${m.l - 8}" y="${(Y(v) + 3.5).toFixed(1)}" text-anchor="end" font-size="10" fill="var(--muted)" font-family="var(--font-mono)">${fmt(v, 2)}</text>`);
  }
  const xlab = [0, 10, 20, 30, 40].map((i) => `<text x="${X(i).toFixed(1)}" y="${H - 8}" text-anchor="${i === 0 ? 'start' : i === 40 ? 'end' : 'middle'}" font-size="10" fill="var(--muted)" font-family="var(--font-mono)">${fmt(pts[i].y, 2)}%</text>`).join('');
  box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="债券价格—收益率曲线">${grid.join('')}${xlab}<path d="${path}" fill="none" stroke="var(--accent)" stroke-width="2"/><circle cx="${X(20).toFixed(1)}" cy="${Y(pts[20].p).toFixed(1)}" r="4" fill="var(--accent)"/><line class="hover-line" x1="0" x2="0" y1="${m.t}" y2="${m.t + ph}" stroke="var(--accent)" stroke-dasharray="3 3" opacity="0"/><rect class="hover-rect" x="${m.l}" y="${m.t}" width="${pw}" height="${ph}" fill="transparent"/></svg><div class="chart-tip"></div>`;
  const svg = box.querySelector('svg'), tip = box.querySelector('.chart-tip'), line = box.querySelector('.hover-line');
  svg.addEventListener('pointermove', (ev) => {
    const rect = svg.getBoundingClientRect();
    const vx = ((ev.clientX - rect.left) / rect.width) * W;
    const ratio = Math.max(0, Math.min(1, (vx - m.l) / pw));
    const idx = Math.round(ratio * (pts.length - 1));
    const x = X(idx), yy = Y(pts[idx].p);
    line.setAttribute('x1', x); line.setAttribute('x2', x); line.setAttribute('opacity', '1');
    tip.innerHTML = `<small>到期收益率 ${fmt(pts[idx].y, 2)}%</small>价格 ${fmt(pts[idx].p, 2)}`;
    tip.style.left = `${(x / W) * 100}%`; tip.style.top = `${(yy / H) * 100}%`; tip.style.opacity = '1';
  });
  svg.addEventListener('pointerleave', () => { line.setAttribute('opacity', '0'); tip.style.opacity = '0'; });
}
function bindValuation(tab) {
  $$('.tool-tabs button').forEach((b) => b.addEventListener('click', () => {
    const t = b.dataset.vtab;
    location.hash = `#/valuation?tab=${t}`;
  }));
  if (tab === 'bond') {
    ['bondFace', 'bondCoupon', 'bondYears', 'bondYtm', 'bondFreq'].forEach((id) => $('#' + id)?.addEventListener('input', updateBond));
    updateBond();
    return;
  }
  ['dcfRevenue', 'dcfGrowth', 'dcfMargin', 'dcfTax', 'dcfWacc', 'dcfTerminal', 'dcfNetCash', 'dcfShares'].forEach((id) => $('#' + id)?.addEventListener('input', updateDCF));
  updateDCF();
}

/* ---------- portfolio lab ---------- */
const ASSETS = [
  { key: 'nasdaq', name: '纳斯达克综合指数', indId: 'nasdaq-composite', seriesKey: 'nasdaq', color: 'var(--accent)', assetClass: '股票', assetClassEn: 'Equity', region: '美国', regionEn: 'United States' },
  { key: 'brent', name: '布伦特原油现货', indId: 'crude-oil', seriesKey: 'brent', color: 'var(--gold)', assetClass: '商品', assetClassEn: 'Commodity', region: '全球', regionEn: 'Global' },
  { key: 'usdcny', name: '美元兑人民币', indId: 'usdcny', seriesKey: 'usdcny', color: 'var(--down)', assetClass: '外汇', assetClassEn: 'FX', region: '中国', regionEn: 'China' },
  { key: 'usdjpy', name: '美元兑日元', indId: 'usdjpy', seriesKey: 'usdjpy', color: 'var(--chart-series-4, #8a5fa6)', assetClass: '外汇', assetClassEn: 'FX', region: '日本', regionEn: 'Japan' }
];
function buildPortfolioData() {
  const maps = ASSETS.map((a) => {
    const ind = state.macro.indicators.find((i) => i.id === a.indId);
    const s = ind?.series.find((x) => x.key === a.seriesKey) || ind?.series[0];
    return new Map((s?.points || []).filter((p) => p[1] != null && !Number.isNaN(Number(p[1]))).map((p) => [p[0], Number(p[1])]));
  });
  let common = [...maps[0].keys()].filter((d) => maps.every((m) => m.has(d))).sort();
  // last 3 years
  const last = new Date(`${common.at(-1)}T00:00:00Z`).getTime();
  common = common.filter((d) => new Date(`${d}T00:00:00Z`).getTime() >= last - 3 * 365 * 86400000);
  return { maps, dates: common };
}
function renderPortfolioView() {
  const pd = buildPortfolioData();
  return `
    <div class="page-head">
      <div>
        <div class="eyebrow">Portfolio Lab · 教学演示</div>
        <h1 class="page-title">组合测算</h1>
        <p class="page-sub">用 51invest 宏观快照中的日频价格序列，调整一个 4 资产教学组合的权重，观察历史年化收益、波动率、最大回撤、夏普比率与相关性。价格指数与汇率并非直接可投资标的，历史结果不代表未来。</p>
      </div>
      <div class="page-head-right"><span class="pill pill-data">样本 ${esc(pd.dates[0] || '')} → ${esc(pd.dates.at(-1) || '')}</span></div>
    </div>
    <div class="portfolio-layout">
      <div class="card">
        <div class="card-title"><span>资产权重</span><button class="btn btn-sm" type="button" id="resetWeights">等权重置</button></div>
        <div id="weightSliders"></div>
        <div class="notice" style="margin-top:10px">权重会自动按合计归一化。输入只在本机浏览器计算，不会上传。</div>
      </div>
      <div class="stack">
        <div class="grid grid-4" id="portfolioStats"></div>
        <div class="card" id="portfolioDecomp"></div>
        <div class="card"><div class="card-title"><span>组合累计净值（基期 = 100）</span><span class="tag muted">近 3 年 · 日频</span></div><div class="chart-box" id="portfolioChart"><div class="chart-tip"></div></div></div>
        <div class="card"><div class="card-title"><span>日收益率相关性矩阵</span><span class="tag muted">近 3 年</span></div><div class="table-wrap" style="border:0"><table class="data heat" id="corrTable"></table></div></div>
        <div class="card" id="portfolioBench"></div>
        <div class="card" id="portfolioXray"></div>
        <div class="card"><div class="card-title"><span>TTWROR 与 IRR：两种收益口径</span><span class="tag muted">教育解释</span></div>
          <p style="font-size:12.5px;line-height:1.65;color:var(--secondary);margin:6px 0">TTWROR（时间加权收益率）把每个子区间收益连乘，消除外部现金流时点的影响，适合评价策略/组合本身；IRR（内部收益率/资金加权收益率）按每笔投入与取出的大小和时点解方程，反映投资者实际资金的回报。两者在本页这种“期初一次性投入、期间无申赎”的教学组合里数值相同；一旦有定投、赎回或再平衡现金流，IRR 可能显著偏离 TTWROR。</p>
          <p style="font-size:12px;color:var(--muted);margin:0">本页不建模申赎与再平衡，因此 IRR 示例从略；这是口径教育，不是个性化投资建议。</p>
        </div>
      </div>
    </div>`;
}
function updatePortfolio() {
  const pd = buildPortfolioData();
  const dates = pd.dates;
  if (dates.length < 30) { $('#portfolioStats').innerHTML = '<div class="muted">数据不足</div>'; return; }
  const w = { ...state.portfolioWeights };
  const total = ASSETS.reduce((s, a) => s + Math.max(0, Number(w[a.key]) || 0), 0) || 1;
  const weights = Object.fromEntries(ASSETS.map((a) => [a.key, Math.max(0, Number(w[a.key]) || 0) / total]));
  const returns = [];
  for (let i = 1; i < dates.length; i++) {
    returns.push(ASSETS.map((a) => {
      const p0 = pd.maps[ASSETS.indexOf(a)].get(dates[i - 1]), p1 = pd.maps[ASSETS.indexOf(a)].get(dates[i]);
      return p1 / p0 - 1;
    }));
  }
  const n = returns.length;
  const portR = returns.map((r) => ASSETS.reduce((s, a, j) => s + r[j] * weights[a.key], 0));
  const mean = portR.reduce((s, x) => s + x, 0) / n;
  const variance = portR.reduce((s, x) => s + (x - mean) ** 2, 0) / (n - 1);
  const vol = Math.sqrt(variance * 252) * 100;
  const annRet = (Math.pow(1 + portR.reduce((acc, r) => acc * (1 + r), 1), 252 / n) - 1) * 100;
  const rfInd = state.macro.indicators.find((i) => i.id === 'fed-funds');
  const rf = (seriesStats(rfInd).latest?.[1] || 0) / 100;
  const sharpe = vol > 0 ? (annRet / 100 - rf) / (vol / 100) : null;
  let cum = 100, peak = 100, maxDd = 0;
  const curve = [100];
  for (const r of portR) { cum *= 1 + r; curve.push(cum); peak = Math.max(peak, cum); maxDd = Math.min(maxDd, cum / peak - 1); }
  const statHTML = `
    <div class="card kpi"><div class="kpi-label">年化收益</div><div class="kpi-value ${trendClass(annRet)}">${fmt(annRet, 1)}%</div><div class="kpi-sub">几何年化，近 3 年</div></div>
    <div class="card kpi"><div class="kpi-label">年化波动</div><div class="kpi-value">${fmt(vol, 1)}%</div><div class="kpi-sub">日收益标准差 × √252</div></div>
    <div class="card kpi"><div class="kpi-label">最大回撤</div><div class="kpi-value down">${fmt(maxDd * 100, 1)}%</div><div class="kpi-sub">历史峰值到谷底</div></div>
    <div class="card kpi"><div class="kpi-label">夏普比率</div><div class="kpi-value">${sharpe == null ? '—' : fmt(sharpe, 2)}</div><div class="kpi-sub">无风险利率 ${fmt(rf * 100, 2)}%</div></div>`;
  $('#portfolioStats').innerHTML = statHTML;
  drawPortfolioChart($('#portfolioChart'), dates, curve);
  // correlation matrix
  const cols = ASSETS.map((_, j) => returns.map((r) => r[j]));
  const corr = ASSETS.map((a, i) => ASSETS.map((b, j) => {
    const x = cols[i], y = cols[j];
    const mx = x.reduce((s, v) => s + v, 0) / n, my = y.reduce((s, v) => s + v, 0) / n;
    let cov = 0, vx = 0, vy = 0;
    for (let k = 0; k < n; k++) { cov += (x[k] - mx) * (y[k] - my); vx += (x[k] - mx) ** 2; vy += (y[k] - my) ** 2; }
    return cov / Math.sqrt(vx * vy);
  }));
  const cell = (v) => {
    const alpha = Math.min(0.55, Math.abs(v) * 0.5);
    const bg = v >= 0 ? `rgba(var(--accent-rgb), ${alpha})` : `rgba(7, 119, 105, ${alpha})`;
    return `<td style="background:${bg}">${fmt(v, 2)}</td>`;
  };
  $('#corrTable').innerHTML = `<thead><tr><th></th>${ASSETS.map((a) => `<th style="text-align:center">${esc(a.name)}</th>`).join('')}</tr></thead><tbody>${ASSETS.map((a, i) => `<tr><td class="rowh">${esc(a.name)}</td>${corr[i].map(cell).join('')}</tr>`).join('')}</tbody>`;
  // R83 / Wave E3: configuration decomposition, benchmark comparison and risk X-ray (educational only)
  const classW = {}, regionW = {};
  for (const a of ASSETS) { classW[a.assetClass] = (classW[a.assetClass] || 0) + weights[a.key]; regionW[a.region] = (regionW[a.region] || 0) + weights[a.key]; }
  const bar = (label, v) => `<div style="display:grid;grid-template-columns:86px 1fr 56px;gap:8px;align-items:center;margin:5px 0"><span style="font-size:12px;color:var(--secondary)">${esc(label)}</span><span style="height:8px;border-radius:4px;background:var(--surface-3);overflow:hidden"><span style="display:block;height:100%;width:${Math.round(v * 100)}%;background:var(--accent);border-radius:4px"></span></span><b class="mono" style="font-size:11.5px;text-align:right">${fmt(v * 100, 0)}%</b></div>`;
  const decompEl = $('#portfolioDecomp');
  if (decompEl) decompEl.innerHTML = `<div class="card-title"><span>配置分解</span><span class="tag muted">资产类别 / 地区</span></div><div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:14px;margin-top:6px"><div><div class="muted" style="font-size:11px;font-weight:600;margin-bottom:4px">按资产类别（自动归一化）</div>${Object.entries(classW).map(([k, v]) => bar(k, v)).join('')}</div><div><div class="muted" style="font-size:11px;font-weight:600;margin-bottom:4px">按地区/敞口</div>${Object.entries(regionW).map(([k, v]) => bar(k, v)).join('')}</div></div>`;
  const benchR = returns.map((r) => r.reduce((s, x) => s + x, 0) / r.length);
  const meanB = benchR.reduce((s, x) => s + x, 0) / n;
  const varB = benchR.reduce((s, x) => s + (x - meanB) ** 2, 0) / (n - 1);
  const volB = Math.sqrt(varB * 252) * 100;
  const annB = (Math.pow(1 + benchR.reduce((acc, r) => acc * (1 + r), 1), 252 / n) - 1) * 100;
  let cumB = 100, peakB = 100, ddB = 0; for (const r of benchR) { cumB *= 1 + r; peakB = Math.max(peakB, cumB); ddB = Math.min(ddB, cumB / peakB - 1); }
  const benchEl = $('#portfolioBench');
  if (benchEl) benchEl.innerHTML = `<div class="card-title"><span>基准对比</span><span class="tag muted">等权基准 25 / 25 / 25 / 25</span></div><div class="table-wrap" style="border:0"><table class="data"><thead><tr><th>口径</th><th class="num">年化收益</th><th class="num">年化波动</th><th class="num">最大回撤</th><th class="num">与基准超额</th></tr></thead><tbody><tr><td>当前组合</td><td class="num">${fmt(annRet, 2)}%</td><td class="num">${fmt(vol, 2)}%</td><td class="num">${fmt(maxDd * 100, 2)}%</td><td class="num ${trendClass(annRet - annB)}">${fmt(annRet - annB, 2)} pp</td></tr><tr><td>等权基准（同四资产）</td><td class="num">${fmt(annB, 2)}%</td><td class="num">${fmt(volB, 2)}%</td><td class="num">${fmt(ddB * 100, 2)}%</td><td class="num">—</td></tr></tbody></table></div><p class="muted" style="font-size:11px;margin:8px 0 0">基准只是同一组教学资产的等权参照，不代表市场基准或可投资组合；历史超额不代表未来。</p>`;
  const maxWeight = Math.max(...ASSETS.map((a) => weights[a.key]));
  const fxWeight = classW['外汇'] || 0, commodityWeight = classW['商品'] || 0, equityWeight = classW['股票'] || 0;
  const maxCorrPair = (() => { let best = { a: '', b: '', v: 0 }; for (let i = 0; i < ASSETS.length; i++) for (let j = i + 1; j < ASSETS.length; j++) if (Math.abs(corr[i][j]) > Math.abs(best.v)) best = { a: ASSETS[i].name, b: ASSETS[j].name, v: corr[i][j] }; return best; })();
  const flags = [];
  if (maxWeight > 0.5) flags.push(`单一资产权重 ${fmt(maxWeight * 100, 0)}%（>50%）：集中度偏高——仅作教学提示，不是个性化建议`);
  if (fxWeight > 0.5) flags.push(`外汇相关资产合计 ${fmt(fxWeight * 100, 0)}%（>50%）：汇率敞口集中`);
  if (commodityWeight > 0.4) flags.push(`商品类资产 ${fmt(commodityWeight * 100, 0)}%（>40%）：商品波动与周期敏感`);
  if (equityWeight > 0.7) flags.push(`股票类资产 ${fmt(equityWeight * 100, 0)}%（>70%）：权益风险集中`);
  if (Math.abs(maxCorrPair.v) > 0.7) flags.push(`相关性最高的一组：${maxCorrPair.a} 与 ${maxCorrPair.b}（r=${fmt(maxCorrPair.v, 2)}），分散效果可能有限`);
  if (!flags.length) flags.push('当前权重未触发本页阈值规则；仍需结合自身期限、流动性与风险承受能力独立判断。');
  const xrayEl = $('#portfolioXray');
  if (xrayEl) xrayEl.innerHTML = `<div class="card-title"><span>X-ray 风险检查</span><span class="tag muted">规则化提示 · 非建议</span></div><ul style="font-size:12.5px;line-height:1.7;color:var(--secondary);margin:6px 0 0;padding-left:18px">${flags.map((f) => `<li>${esc(f)}</li>`).join('')}</ul><p class="muted" style="font-size:11px;margin:8px 0 0">X-ray 仅检查权重集中度、资产类别/地区集中与样本相关性，不预测收益、不做适当性评估、不接券商账户。</p>`;
}
function bindPortfolio() {
  const box = $('#weightSliders');
  const total = () => ASSETS.reduce((s, a) => s + Number(state.portfolioWeights[a.key] || 0), 0);
  const renderSliders = () => {
    box.innerHTML = ASSETS.map((a) => `<div class="slider-row"><div class="slider-row-top"><span>${esc(a.name)}</span><span class="mono" data-wlabel="${a.key}">${state.portfolioWeights[a.key]}%</span></div><input type="range" min="0" max="100" step="5" value="${state.portfolioWeights[a.key]}" data-wkey="${a.key}" aria-label="${esc(a.name)}权重" /></div>`).join('') + `<div class="muted mono" style="font-size:11px;margin-top:6px">当前合计：<span id="wsum">${total()}%</span>（自动归一化）</div>`;
    $$('input[type="range"]', box).forEach((el) => el.addEventListener('input', () => {
      state.portfolioWeights[el.dataset.wkey] = Number(el.value);
      $(`[data-wlabel="${el.dataset.wkey}"]`, box).textContent = `${el.value}%`;
      $('#wsum').textContent = `${total()}%`;
      updatePortfolio();
    }));
  };
  renderSliders();
  $('#resetWeights')?.addEventListener('click', () => {
    state.portfolioWeights = { nasdaq: 25, brent: 25, usdcny: 25, usdjpy: 25 };
    renderSliders(); updatePortfolio();
  });
  updatePortfolio();
}

/* ---------- sources & about ---------- */
const EXPLORE_PRESETS = [
  { key: 'demographic', label: '人口转变', datasetId: 'life-expectancy', range: 'ALL', palette: 'vivid', chartType: 'area' },
  { key: 'energy', label: '能源转型', datasetId: 'renewable-energy', range: 'ALL', palette: 'forest', chartType: 'area' },
  { key: 'digital', label: '数字连接', datasetId: 'internet-users', range: 'ALL', palette: 'ocean', chartType: 'line' },
  { key: 'daily', label: '日常生活', datasetId: 'clean-water', range: 'ALL', palette: 'sunset', chartType: 'bar' },
  { key: 'inflation', label: '美国通胀', datasetId: 'us-cpi-yoy', range: '5Y', palette: 'vivid', chartType: 'line' },
  { key: 'health', label: '全球健康', datasetId: 'infant-mortality', range: 'ALL', palette: 'sunset', chartType: 'area' }
];
let currentExploreSeries = [];

function exploreRangeOptions(ind) {
  return ind.frequency === 'annual' ? [['10Y', '近 10 年'], ['30Y', '近 30 年'], ['ALL', '全部年份']] : [['1Y', '1Y'], ['3Y', '3Y'], ['5Y', '5Y'], ['ALL', 'ALL']];
}
function normalizeExploreState(ind) {
  const validRanges = exploreRangeOptions(ind).map(([k]) => k);
  if (!validRanges.includes(state.explore.range)) state.explore.range = 'ALL';
  const validTypes = ['line', 'area', 'bar'];
  if (!validTypes.includes(state.explore.chartType)) state.explore.chartType = 'line';
  if (!PALETTES[state.explore.palette]) state.explore.palette = 'vivid';
  if (Array.isArray(state.explore.selectedSeries)) {
    const keys = ind.series.map((s) => s.key);
    state.explore.selectedSeries = state.explore.selectedSeries.filter((k) => keys.includes(k));
    if (!state.explore.selectedSeries.length) state.explore.selectedSeries = null;
  }
}
function syncExploreUrl() {
  const params = new URLSearchParams();
  params.set('dataset', state.explore.datasetId);
  params.set('range', state.explore.range || 'ALL');
  params.set('palette', state.explore.palette || 'vivid');
  params.set('type', state.explore.chartType || 'area');
  if (Array.isArray(state.explore.selectedSeries) && state.explore.selectedSeries.length) params.set('series', state.explore.selectedSeries.join(','));
  try { history.replaceState(null, '', `#/explore?${params.toString()}`); } catch {}
  state.prefs.exploreRange = state.explore.range || 'ALL';
  state.prefs.explorePalette = state.explore.palette || 'vivid';
  state.prefs.exploreType = state.explore.chartType || 'area';
  savePrefs();
}
function exploreCsv() {
  const ind = state.macro.indicators.find((i) => i.id === state.explore.datasetId) || state.macro.indicators[0];
  if (!ind || !currentExploreSeries.length) return;
  const dates = [...new Set(currentExploreSeries.flatMap((s) => s.points.map((p) => p[0])))].sort((a, b) => toTs(a) - toTs(b));
  const maps = currentExploreSeries.map((s) => new Map(s.points.map((p) => [p[0], p[1]])));
  const header = ['date', ...currentExploreSeries.map((s) => `"${String(s.name).replace(/"/g, '""')}"`)].join(',');
  const rows = dates.map((d) => [d, ...maps.map((m) => (m.has(d) ? m.get(d) : ''))].join(','));
  const blob = new Blob([`\ufeff${header}\n${rows.join('\n')}\n`], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `51invest-${ind.id}-${state.explore.range || 'all'}-${state.explore.chartType}.csv`;
  document.body.appendChild(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1200);
  toast('已导出 CSV');
}

function viewExplore() {
  const inds = state.macro.indicators;
  const groups = [...new Set(inds.map((i) => i.group))];
  const current = inds.find((i) => i.id === state.explore.datasetId) || inds[0];
  normalizeExploreState(current);
  const options = groups.map((g) => `<optgroup label="${esc(groupLabel(g))}">${inds.filter((i) => i.group === g).map((i) => `<option value="${esc(i.id)}"${i.id === current.id ? ' selected' : ''}>${esc(i.titleZh)}</option>`).join('')}</optgroup>`).join('');
  const ranges = exploreRangeOptions(current);
  const palettes = [['vivid', '彩虹'], ['ocean', '海洋'], ['sunset', '暖霞'], ['forest', '森林']];
  const types = [['line', '折线'], ['area', '面积'], ['bar', '柱状']];
  const selected = state.explore.selectedSeries || current.series.map((s) => s.key);
  const quickIds = ['life-expectancy', 'population-growth', 'co2-per-capita', 'internet-users', 'infant-mortality', 'population-65-plus', 'health-expenditure-gdp', 'tertiary-enrollment', 'rd-expenditure-gdp', 'air-pollution-pm25', 'food-production', 'mobile-subscriptions', 'fertility-rate', 'forest-area', 'renewable-energy', 'clean-water'];
  const theInd = (id) => inds.find((i) => i.id === id);
  return `
    <div class="page-head">
      <div>
        <div class="eyebrow">Data Studio · Interactive</div>
        <h1 class="page-title">数据画板</h1>
        <p class="page-sub">选数据集、系列、区间、图型和配色，马上生成一张可读的图；还可以复制分享链接或导出 CSV。所有计算都在浏览器本地完成，数据来自观象台合并快照；不构成投资建议。</p>
      </div>
      <div class="page-head-right"><span class="pill pill-data">${esc(asOfText())}</span><span class="pill pill-data">${inds.length} 个数据集</span></div>
    </div>
    <div class="explore-presets" id="explorePresets">${EXPLORE_PRESETS.map((preset) => `<button type="button" class="chip" data-epreset="${preset.key}">${preset.label}</button>`).join('')}</div>
    <div class="explore-layout">
      <div class="card explore-controls" id="exploreControls">
        <div class="control-label">数据集</div>
        <select class="input" id="exploreDataset" aria-label="选择数据集">${options}</select>
        ${current.series.length > 1 ? `<div class="control-label">系列（可多选）</div><div class="chip-row" id="exploreSeries">${current.series.map((s) => `<button type="button" class="chip ${selected.includes(s.key) ? 'active' : ''}" data-skey="${esc(s.key)}">${esc(s.nameZh || s.key)}</button>`).join('')}</div>` : ''}
        <div class="control-label">时间区间</div>
        <div class="chip-row" id="exploreRanges">${ranges.map(([k, label]) => `<button type="button" class="chip ${state.explore.range === k ? 'active' : ''}" data-erange="${k}">${label}</button>`).join('')}</div>
        <div class="control-label">图表类型</div>
        <div class="chip-row" id="exploreTypes">${types.map(([k, label]) => `<button type="button" class="chip ${state.explore.chartType === k ? 'active' : ''}" data-etype="${k}">${label}</button>`).join('')}</div>
        <div class="control-label">配色</div>
        <div class="chip-row" id="explorePalettes">${palettes.map(([k, label]) => `<button type="button" class="chip ${state.explore.palette === k ? 'active' : ''}" data-epalette="${k}">${label}</button>`).join('')}</div>
        <div class="explore-tools"><button type="button" class="btn btn-sm" id="exploreShare">复制分享链接</button><button type="button" class="btn btn-sm" id="exploreExportCsv">导出 CSV</button></div>
      </div>
      <div class="card explore-stage">
        <div class="card-title"><span id="exploreTitle">${esc(current.titleZh)}</span><span class="tag muted">${esc(groupLabel(current.group))} · ${esc(current.frequency || '')}</span><span class="asof-badge" id="exploreAsof"></span></div>
        <div id="exploreChart"></div>
        <div id="exploreMeta" class="explore-meta"></div>
      </div>
    </div>
    <div class="section-head" style="margin-top:22px"><h2>快速换一张</h2><span class="muted" style="font-size:11px">人口 · 环境 · 日常生活</span></div>
    <div class="quick-grid">${quickIds.map((id) => theInd(id)).filter(Boolean).map((ind, i) => `<button type="button" class="quick-card ${ind.id === current.id ? 'active' : ''}" data-quick-dataset="${esc(ind.id)}" style="--quick-color:var(--chart-${(i % 14) + 1})"><strong>${esc(ind.titleZh)}</strong><span>${esc(groupLabel(ind.group))}</span></button>`).join('')}</div>`;
}
function renderExploreChart() {
  const ind = state.macro.indicators.find((i) => i.id === state.explore.datasetId) || state.macro.indicators[0];
  if (!ind) return;
  normalizeExploreState(ind);
  const isAnnual = ind.frequency === 'annual';
  let seriesList;
  if (isAnnual) {
    const latestYear = Math.max(...ind.series.flatMap((s) => s.points.map((p) => Number(p[0])).filter(Number.isFinite)));
    const cutoff = state.explore.range === '10Y' ? latestYear - 10 : state.explore.range === '30Y' ? latestYear - 30 : null;
    seriesList = ind.series.map((s) => ({ key: s.key, name: s.nameZh || s.key, points: s.points.filter((p) => p[1] != null && (cutoff == null || Number(p[0]) >= cutoff)) }));
  } else {
    const s = ind.series[0];
    const all = s.points.filter((p) => p[1] != null);
    const last = toTs(all[all.length - 1][0]);
    const days = state.explore.range === '1Y' ? 365 : state.explore.range === '3Y' ? 1095 : state.explore.range === '5Y' ? 1826 : 99999;
    seriesList = [{ key: s.key, name: s.nameZh || s.key || ind.titleZh, points: state.explore.range === 'ALL' ? all : all.filter((p) => toTs(p[0]) >= last - days * 86400000) }];
  }
  if (Array.isArray(state.explore.selectedSeries) && state.explore.selectedSeries.length) {
    const filtered = seriesList.filter((s) => state.explore.selectedSeries.includes(s.key));
    if (filtered.length) seriesList = filtered;
  }
  currentExploreSeries = seriesList;
  const colors = paletteColors(state.explore.palette);
  const box = $('#exploreChart');
  if (box) box.innerHTML = multiLineChartSVG(seriesList, { height: 310, colors, yFormat: (v) => fmtVal(v), showArea: state.explore.chartType === 'area', type: state.explore.chartType });
  const st = seriesStats({ ...ind, series: [{ points: seriesList[0]?.points || [] }] });
  const meta = $('#exploreMeta');
  if (meta) meta.innerHTML = `
    <div class="explore-stats">
      <div><span>最新值 · ${esc(seriesList[0]?.name || '主序列')}</span><b>${esc(fmtVal(st.latest?.[1]))} <small>${esc(ind.unitZh || '')}</small></b></div>
      <div><span>最新年份 / 日期</span><b>${esc(st.latest?.[0] || '—')}</b></div>
      <div><span>可见数据点</span><b>${seriesList.reduce((n, s) => n + s.points.length, 0)}</b></div>
      <div><span>来源</span><b>${esc(ind.sourceZh || '')}</b></div>
    </div>
    <p class="explore-note">${esc(ind.shortZh || '')}</p>
    <p class="explore-note"><strong>口径：</strong>${esc(ind.methodZh || '')}</p>
    <p class="explore-note"><strong>边界：</strong>${esc((ind.limitsZh || [])[0] || '')}</p>
    <div class="explore-actions"><button type="button" class="btn btn-sm" id="exploreOpenDetail">查看完整指标页 →</button><a class="btn btn-sm" href="#/i/${esc(encodeURIComponent(ind.id))}">整页打开 ↗</a><a class="btn btn-sm" href="${esc(ind.sourceUrl || '#')}" target="_blank" rel="noopener">原始来源 ↗</a></div>`;
  $('#exploreOpenDetail')?.addEventListener('click', () => openIndicator(ind.id));
  const title = $('#exploreTitle');
  if (title) title.textContent = ind.titleZh;
  const asof = $('#exploreAsof');
  if (asof) asof.textContent = L(`快照 ${state.macro.snapshotId} · 最新 ${st.latest?.[0] || '—'}`, `Snapshot ${state.macro.snapshotId} · latest ${st.latest?.[0] || '—'}`);
}
function rerenderExplore() {
  const view = $('#view');
  view.innerHTML = viewExplore();
  bindGlobalOpeners(view);
  bindExplore();
  renderWatch();
}
async function setExploreDataset(id) {
  state.explore.datasetId = id;
  state.explore.selectedSeries = null;
  await ensureIndicator(id).catch(() => {});
  rerenderExplore();
}
function bindExplore() {
  renderExploreChart();
  syncExploreUrl();
  const select = $('#exploreDataset');
  if (select) select.addEventListener('change', () => setExploreDataset(select.value));
  $$('#exploreSeries [data-skey]').forEach((b) => b.addEventListener('click', () => {
    const ind = state.macro.indicators.find((i) => i.id === state.explore.datasetId);
    if (!ind) return;
    const allKeys = ind.series.map((s) => s.key);
    let selected = Array.isArray(state.explore.selectedSeries) ? [...state.explore.selectedSeries] : [...allKeys];
    const key = b.dataset.skey;
    if (selected.includes(key)) {
      if (selected.length === 1) { toast('至少保留一个系列'); return; }
      selected = selected.filter((k) => k !== key);
    } else selected.push(key);
    state.explore.selectedSeries = selected.length === allKeys.length ? null : selected;
    $$('#exploreSeries [data-skey]').forEach((x) => x.classList.toggle('active', (state.explore.selectedSeries || allKeys).includes(x.dataset.skey)));
    syncExploreUrl();
    renderExploreChart();
  }));
  $$('#exploreRanges [data-erange]').forEach((b) => b.addEventListener('click', () => {
    state.explore.range = b.dataset.erange;
    $$('#exploreRanges .chip').forEach((x) => x.classList.toggle('active', x === b));
    syncExploreUrl(); renderExploreChart();
  }));
  $$('#exploreTypes [data-etype]').forEach((b) => b.addEventListener('click', () => {
    state.explore.chartType = b.dataset.etype;
    $$('#exploreTypes .chip').forEach((x) => x.classList.toggle('active', x === b));
    syncExploreUrl(); renderExploreChart();
  }));
  $$('#explorePalettes [data-epalette]').forEach((b) => b.addEventListener('click', () => {
    state.explore.palette = b.dataset.epalette;
    $$('#explorePalettes .chip').forEach((x) => x.classList.toggle('active', x === b));
    syncExploreUrl(); renderExploreChart();
  }));
  $$('#explorePresets [data-epreset]').forEach((b) => b.addEventListener('click', async () => {
    const preset = EXPLORE_PRESETS.find((item) => item.key === b.dataset.epreset);
    if (!preset) return;
    state.explore.datasetId = preset.datasetId;
    state.explore.range = preset.range;
    state.explore.palette = preset.palette;
    state.explore.chartType = preset.chartType;
    state.explore.selectedSeries = null;
    syncExploreUrl();
    await ensureIndicator(preset.datasetId).catch(() => {});
    rerenderExplore();
  }));
  const shareBtn = $('#exploreShare');
  if (shareBtn) shareBtn.addEventListener('click', async () => {
    const url = location.href;
    try { await navigator.clipboard.writeText(url); toast('已复制分享链接'); }
    catch { toast('请复制地址栏中的链接'); }
  });
  const csvBtn = $('#exploreExportCsv');
  if (csvBtn) csvBtn.addEventListener('click', exploreCsv);
  $$('[data-quick-dataset]').forEach((b) => b.addEventListener('click', () => setExploreDataset(b.dataset.quickDataset)));
}

function sourcesFiltered(){
  const q=state.sourceQuery.trim().toLowerCase();
  const all=state.macro.indicators;
  if(!q)return all;
  return all.filter(ind=>[ind.titleZh,ind.titleEn||'',ind.sourceZh||'',ind.sourceEn||'',ind.sourceId||'',ind.group||'',ind.id].join(' ').toLowerCase().includes(q));
}
function syncSourcesUrl(){
  const p=new URLSearchParams();
  if(state.sourceQuery.trim())p.set('q',state.sourceQuery.trim());
  updateHashQuery('/sources',p);
}
function freshnessCardHTML() {
  const f = state.macro?.freshness;
  if (!f) return '';
  const en = uiLang() === 'en';
  const n = (v) => Number(v).toLocaleString('en-US');
  const retrieved = String(f.retrievedAt || state.macro.retrievedAt || '').slice(0, 10) || '—';
  const freqMap = { daily: ['日度', 'daily'], weekly: ['周度', 'weekly'], monthly: ['月度', 'monthly'], quarterly: ['季度', 'quarterly'], annual: ['年度', 'annual'] };
  const freqs = (f.frequencies || []).map((x) => `${(freqMap[x.key] || [x.key, x.key])[en ? 1 : 0]} ${n(x.count)}`).join(' · ');
  const snaps = (f.snapshots || []).map((s) => L(`${s.date}（本期更新 ${s.updated} / 累计 ${n(s.total)}）`, `${s.date} (updated ${s.updated} / total ${n(s.total)})`)).join(' → ');
  const lo = f.latestObservation || {};
  const indCount = f.indicatorCount ?? state.macro.indicators.length;
  return `
    <div class="card" id="freshnessCard">
      <div class="card-title"><span>${esc(L('数据有多新', 'How fresh is the data'))}</span><span class="tag muted">${esc(L('快照制 · 非实时', 'Snapshot-based · not live'))}</span></div>
      <div class="detail-meta freshness-meta">
        <div><span>${esc(L('当前快照', 'Current snapshot'))}</span><b>${esc(String(f.snapshotId || state.macro.snapshotId))}</b></div>
        <div><span>${esc(L('抓取时间', 'Retrieved'))}</span><b>${esc(retrieved)}</b></div>
        <div><span>${esc(L('已清权来源', 'Cleared sources'))}</span><b>${esc(L(`${f.sourceCount ?? '—'} 源`, `${f.sourceCount ?? '—'} sources`))}</b></div>
        <div><span>${esc(L('指标', 'Indicators'))}</span><b>${esc(L(`${n(indCount)} 项`, `${n(indCount)} items`))}</b></div>
      </div>
      <p class="freshness-line"><strong>${esc(L('频率分布：', 'By frequency:'))}</strong> ${esc(freqs)}</p>
      <p class="freshness-line"><strong>${esc(L('最新观测日：', 'Latest observation:'))}</strong> ${esc(L(`最早 ${lo.min || '—'} · 中位 ${lo.median || '—'} · 最晚 ${lo.max || '—'}（不含预测年份）`, `earliest ${lo.min || '—'} · median ${lo.median || '—'} · latest ${lo.max || '—'} (projection years excluded)`))}</p>
      <p class="freshness-line"><strong>${esc(L('快照时间线：', 'Snapshot timeline:'))}</strong> ${esc(snaps)}</p>
      <p class="freshness-line muted">${esc(L('数据观象台以本地手动批次更新：抓取 → 原始文件存档 → 生成新快照 → 校验 → 重建静态页面；本终端不连接实时行情。', 'The Observatory updates via local manual batches: fetch → archive raw files → build a new snapshot → validate → rebuild static pages; this terminal does not connect to live quotes.'))} <a class="link-ext" href="https://charts.51invest.com/method/" target="_blank" rel="noopener">${esc(L('方法与边界 ↗', 'Method & limits ↗'))}</a> · <a class="link-ext" href="https://charts.51invest.com/ledger/" target="_blank" rel="noopener">${esc(L('来源总台账 ↗', 'Source ledger ↗'))}</a></p>
    </div>`;
}
function viewSources() {
  const all = state.macro.indicators;
  const list = sourcesFiltered();
  const rows = list.map((ind) => {
    const st = seriesStats(ind);
    return `<tr><td>${esc(ind.titleZh)}</td><td>${esc(groupLabel(ind.group))}</td><td>${esc(ind.frequency || '')}</td><td>${esc(ind.unitZh || '')}</td><td class="num">${esc(fmtVal(st.latest?.[1]))}</td><td class="mono">${esc(st.latest?.[0] || '')}</td><td><a class="link-ext" href="${esc(ind.sourceUrl || '#')}" target="_blank" rel="noopener">${esc(ind.sourceZh || '来源')} ↗</a></td></tr>`;
  }).join('') || '<tr><td colspan="7" class="muted" style="padding:18px">没有匹配的数据来源，换个关键词试试。</td></tr>';
  const sub = L(`每个数字都能追溯来源、日期和口径。公开测试版只使用 51invest 数据观象台合并快照：${all.length} 项宏观、金融、人口、环境、资源与日常生活指标，不包含公司财报数据。`, `Every number traces back to its source, date and definition. This public beta uses only the merged 51invest Data Observatory snapshot: ${all.length} macro, financial, demographic, environmental, resource and everyday-life indicators; no company financials.`);
  const notice = L('公开测试版边界：不接入实时行情、券商账户或交易；不构成任何投资建议。数据以只读静态快照发布；逐项来源与许可见上表与 51invest 公开来源总台账。', 'Public-beta boundaries: no live quotes, brokerage accounts or trading; not investment advice. Data is published as read-only static snapshots; per-item sources and licences are listed above and in the 51invest public source ledger.');
  return `
    <div class="page-head"><div><div class="eyebrow">Data & Provenance</div><h1 class="page-title">数据与来源</h1><p class="page-sub">${esc(sub)}</p></div><div class="page-head-right"><span class="pill pill-data">${esc(asOfText())}</span><button class="btn" id="sourcesShare" type="button">复制当前视图链接</button></div></div>
    ${freshnessCardHTML()}
    <div class="notice" style="margin-top:12px">${esc(notice)}</div>
    <div class="section-head"><h2>宏观指标来源清单</h2><span class="muted" style="font-size:11px" id="sourcesCount">筛选 ${list.length} / 共 ${all.length} 项</span></div>
    <div class="card" style="padding:10px;margin-bottom:10px;display:flex;flex-wrap:wrap;gap:8px;align-items:center"><input class="input input-search" id="sourceSearch" type="search" placeholder="搜索来源、指标名称或代码…例如 IMF / OECD / 加拿大" value="${esc(state.sourceQuery)}" style="max-width:380px" /><button class="btn" id="sourceClear" type="button">清空</button></div>
    <div class="table-wrap"><table class="data"><thead><tr><th>指标</th><th>分组</th><th>频率</th><th>单位</th><th class="num">最新值</th><th>最新日期</th><th>来源</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}
function bindSources(){
  syncSourcesUrl();
  const inp=$('#sourceSearch');
  if(inp) inp.addEventListener('input',()=>{
    state.sourceQuery=inp.value; const pos=inp.selectionStart;
    const view=$('#view'); view.innerHTML=viewSources(); bindGlobalOpeners(view); bindSources();
    const ni=$('#sourceSearch'); if(ni){ ni.focus(); try{ ni.setSelectionRange(pos,pos); }catch{} }
  });
  $('#sourceClear')?.addEventListener('click',()=>{ state.sourceQuery=''; const view=$('#view'); view.innerHTML=viewSources(); bindGlobalOpeners(view); bindSources(); });
  $('#sourcesShare')?.addEventListener('click',copyCurrentLink);
}
function viewAbout() {
  const f = state.macro.freshness || {};
  const snap = state.macro.snapshotId || '';
  const retrieved = String(state.macro.retrievedAt || f.retrievedAt || '').slice(0, 10) || '—';
  const snapCount = (f.snapshots || []).length;
  const count = state.macro.indicators.length;
  const n = (v) => Number(v).toLocaleString('en-US');
  const sub = L('巫妖终端（Wuyao Terminal）是 51invest 的公开测试版研究终端：把宏观周期、世界切片、另类数据洞察与教学测算放进一个纯静态的网页工作台，与 9 个内容站共用同一套快照、来源台账与设计系统。', 'Wuyao Terminal is 51invest’s public-beta research desk: macro cycles, world slices, alternative-data insights and educational calculators in a purely static workbench, sharing the same snapshots, source ledger and design system as the nine 51invest sites.');
  const items = [
    L(`浏览 ${n(count)} 项宏观、金融、人口、环境与日常生活指标：走势图、口径、局限、来源与 CSV 导出；`, `Browse ${n(count)} macro, financial, demographic, environmental and everyday-life indicators with charts, definitions, limits, sources and CSV export;`),
    L('数据画板、世界切片与多主题对比：最多 10 项同图叠加，筛选与显示偏好写入本机；', 'Data Studio, World Atlas and multi-topic comparison: overlay up to 10 series, with filters and display preferences stored locally;'),
    L('奇异图室与奇趣图集：成组的主题可视化图室，以及带研究笔记的两两奇趣对照；', 'Visual Rooms and Curiosity Atlas: themed visual rooms plus paired-topic charts with structured research notes;'),
    L('教学测算工具：DCF、债券定价与组合测算，全部在浏览器本地计算，输入不离开本机；', 'Educational calculators: DCF, bond pricing and portfolio lab, all computed locally in the browser; inputs never leave this device;'),
    L('工作区标签、观察清单与最近查看：把常看的指标、图室与画板钉成标签，刷新后仍在；', 'Workspace tabs, watchlist and recents: pin frequently used indicators, rooms and studio views as tabs that survive reload;'),
  ];
  const dataLine = L(`当前快照：${snap} · 抓取 ${retrieved} · ${n(count)} 项指标 · ${f.sourceCount ?? '—'} 个已清权来源${snapCount ? ` · 合并 ${snapCount} 期快照` : ''}`, `Current snapshot: ${snap} · retrieved ${retrieved} · ${n(count)} indicators · ${f.sourceCount ?? '—'} cleared sources${snapCount ? ` · ${snapCount} merged snapshots` : ''}`);
  const bounds = L('纯静态站点、无登录、无后端、无运行时 AI、无实时行情；所有计算在浏览器本地完成。', 'Fully static: no login, no backend, no runtime AI, no live quotes; all computation runs locally in the browser.');
  const disclaimer = L('仅供学习与研究参考，不构成投资、法律、税务或会计建议；据此决策风险自担。', 'For learning and research only; not investment, legal, tax or accounting advice; decisions are your own.');
  const localNote = L('观察清单、工作区标签、最近查看与显示偏好只保存在本机浏览器（localStorage），不上传、无统计脚本。', 'Watchlist, workspace tabs, recents and display preferences stay in this browser (localStorage); nothing is uploaded and there are no analytics.');
  return `
    <div class="page-head"><div><div class="eyebrow">About · Wuyao Terminal</div><h1 class="page-title">${esc(L('关于巫妖终端', 'About Wuyao Terminal'))}</h1><p class="page-sub">${esc(sub)}</p></div><div class="page-head-right"><span class="pill pill-data">${esc(asOfText())}</span></div></div>
    <div class="grid grid-2">
      <div class="card"><div class="card-title"><span>${esc(L('它能做什么', 'What it does'))}</span></div>
        <ul class="about-list">${items.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
      </div>
      <div class="card"><div class="card-title"><span>${esc(L('数据与边界', 'Data & boundaries'))}</span></div>
        <ul class="about-list">
          <li>${esc(dataLine)}</li>
          <li>${esc(bounds)}</li>
          <li>${esc(disclaimer)}</li>
          <li>${esc(localNote)}</li>
        </ul>
        <div class="chip-row" style="margin-top:10px"><a class="btn btn-sm" href="https://charts.51invest.com/method/" target="_blank" rel="noopener">${esc(L('方法与边界 ↗', 'Method & limits ↗'))}</a><a class="btn btn-sm" href="https://charts.51invest.com/ledger/" target="_blank" rel="noopener">${esc(L('来源总台账 ↗', 'Source ledger ↗'))}</a><a class="btn btn-sm" href="https://51invest.com/terms/" target="_blank" rel="noopener">${esc(L('条款与免责声明 ↗', 'Terms & disclaimer ↗'))}</a></div>
      </div>
    </div>`;
}

/* ---------- router ---------- */
function parseRoute() {
  const raw = location.hash.replace(/^#/, '') || '/overview';
  const [pathPart, queryPart = ''] = raw.split('?');
  const params = new URLSearchParams(queryPart);
  return { path: pathPart || '/overview', params };
}
let routeSeq = 0;
const ROUTE_TITLES = {
  '/overview': ['总览', 'Overview'], '/explore': ['数据画板', 'Explore Data Studio'], '/world': ['世界切片', 'World Atlas'],
  '/pairing': ['多主题对比', 'Multi-Topic Comparison'], '/curiosities': ['奇趣图集', 'Curiosity Atlas'], '/rooms': ['奇异图室', 'Visual Rooms'],
  '/duel': ['国家对决卡', 'Country Duel'], '/macro': ['宏观指标', 'Macro Dashboard'], '/valuation': ['估值测算', 'Valuation Lab'],
  '/portfolio': ['组合测算', 'Portfolio Lab'], '/sources': ['数据与来源', 'Data & Sources'], '/about': ['关于终端', 'About Terminal']
};
const TERMINAL_BASE_TITLE = { zh: '巫妖终端 · 51invest Terminal（公开测试版）', en: 'Wuyao Terminal · 51invest Research Desk (Public Beta)' };
function terminalBaseTitle() { return TERMINAL_BASE_TITLE[uiLang()]; }
function setDocTitle(label) { document.title = label ? `${label} · ${terminalBaseTitle()}` : terminalBaseTitle(); }
function normalizeHash(h) {
  let x = String(h || '').trim();
  if (!x) return '#/overview';
  if (!x.startsWith('#')) x = '#' + x;
  return x;
}
function currentRouteHash() {
  const h = location.hash;
  return (!h || h === '#') ? '#/overview' : h;
}
function viewTitleForHash(hash) {
  const raw = String(hash || '').replace(/^#/, '') || '/overview';
  const [pathPart, queryPart = ''] = raw.split('?');
  const params = new URLSearchParams(queryPart);
  const en = uiLang() === 'en';
  const indM = pathPart.match(/^\/(?:i|indicator)\/(.+)$/);
  if (indM) {
    const id = decodeURIComponent(indM[1]);
    const ind = state.macro?.indicators?.[state.byId?.get(id)];
    return { label: ind ? ((en && ind.titleEn) ? ind.titleEn : ind.titleZh) : id, sub: L('指标', 'Indicator') };
  }
  if (pathPart === '/explore') {
    const id = params.get('dataset') || state.explore.datasetId;
    const ind = state.macro?.indicators?.[state.byId?.get(id)];
    return { label: ind ? ((en && ind.titleEn) ? ind.titleEn : ind.titleZh) : L('数据画板', 'Data Studio'), sub: L('画板', 'Studio') };
  }
  if (pathPart.startsWith('/room/')) {
    const slug = decodeURIComponent(pathPart.slice('/room/'.length));
    const room = (state.rooms?.rooms || []).find((r) => r.slug === slug);
    return { label: room ? room.titleZh : slug, sub: L('图室', 'Room') };
  }
  const t = ROUTE_TITLES[pathPart];
  return t ? { label: t[en ? 1 : 0], sub: L('页面', 'Page') } : { label: L('巫妖终端', 'Wuyao Terminal'), sub: '' };
}
function renderTabs() {
  const box = $('#wsTabs'); const hint = $('#wsHint');
  if (!box) return;
  const cur = currentRouteHash();
  if (!state.tabs.length) { box.innerHTML = ''; if (hint) hint.hidden = false; return; }
  if (hint) hint.hidden = true;
  box.innerHTML = state.tabs.map((t) => {
    const active = t.hash === cur;
    return `<span class="term-tab${active ? ' active' : ''}">
      <button type="button" class="term-tab-open" role="tab" aria-selected="${active ? 'true' : 'false'}" data-tab-open="${esc(t.id)}" title="${esc(t.hash)}"><span class="term-tab-label">${esc(t.label)}</span><span class="term-tab-sub">${esc(t.sub || '')}</span></button>
      <button type="button" class="term-tab-close" data-tab-close="${esc(t.id)}" aria-label="${esc(L('关闭标签', 'Close tab'))}" title="${esc(L('关闭标签', 'Close tab'))}">×</button>
    </span>`;
  }).join('');
  const activeEl = box.querySelector('.term-tab.active');
  if (activeEl) {
    const left = activeEl.offsetLeft - box.clientWidth / 2 + activeEl.clientWidth / 2;
    box.scrollLeft = Math.max(0, left);
  }
}
function pinCurrentView() {
  const hash = currentRouteHash();
  if (state.tabs.some((t) => t.hash === hash)) { toast(L('已在标签中', 'Already pinned')); renderTabs(); return; }
  if (state.tabs.length >= MAX_TABS) { toast(L(`最多固定 ${MAX_TABS} 个标签，请先关掉一个`, `Up to ${MAX_TABS} tabs — close one first`)); return; }
  const info = viewTitleForHash(hash);
  state.tabs.push({ id: 't' + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36), hash, label: info.label, sub: info.sub || '', createdAt: Date.now() });
  saveTabs(); renderTabs(); toast(L('已固定为标签', 'Pinned as a tab'));
}
function closeTab(id) {
  const idx = state.tabs.findIndex((t) => t.id === id);
  if (idx < 0) return;
  const wasActive = state.tabs[idx].hash === currentRouteHash();
  state.tabs.splice(idx, 1);
  saveTabs(); renderTabs();
  if (wasActive && state.tabs.length) {
    const next = state.tabs[Math.min(idx, state.tabs.length - 1)];
    goHash(next.hash);
  }
}
function handleTabClick(ev) {
  const close = ev.target.closest('[data-tab-close]');
  if (close) { ev.stopPropagation(); closeTab(close.dataset.tabClose); return; }
  const open = ev.target.closest('[data-tab-open]');
  if (open) { const t = state.tabs.find((x) => x.id === open.dataset.tabOpen); if (t) goHash(t.hash); }
}
async function renderRoute() {
  if (!state.macro) return;
  const { path, params } = parseRoute();
  const seq = ++routeSeq;
  const view = $('#view');
  const indMatch = path.match(/^\/(?:i|indicator)\/(.+)$/);
  const indicatorId = indMatch ? decodeURIComponent(indMatch[1]) : null;
  if (path === '/explore') {
    const ds = params.get('dataset');
    if (ds) { state.explore.datasetId = ds; state.explore.selectedSeries = null; }
    const rg = params.get('range'); if (rg) state.explore.range = rg;
    const pl = params.get('palette'); if (pl) state.explore.palette = pl;
    const tp = params.get('type'); if (tp) state.explore.chartType = tp;
    if (params.has('series')) state.explore.selectedSeries = params.get('series').split(',').filter(Boolean);
  }
  if (path === '/pairing') {
    if (params.has('q')) state.compareQuery = params.get('q');
    if (params.has('cat')) state.compareCat = params.get('cat');
    if (params.has('ids')) {
      const valid = params.get('ids').split(',').filter((id) => state.macro.indicators.some((x) => x.id === id));
      if (valid.length) state.compareIds = valid.slice(0, 10);
    }
  }
  if (path === '/world') {
    if (params.has('group')) state.worldGroup = params.get('group');
    if (params.has('freq')) state.worldFreq = params.get('freq');
    if (params.has('theme')) state.worldTheme = params.get('theme');
    if (params.has('q')) state.worldQuery = params.get('q');
  }
  if (path === '/curiosities') {
    if (params.has('q')) state.curiosityQuery = params.get('q');
    if (params.has('grade')) state.curiosityGrade = params.get('grade');
  }
  if (path === '/sources') state.sourceQuery = params.get('q') || '';
  if (path === '/rooms') state.roomQuery = params.get('q') || '';
  try {
    if (path === '/explore') await ensureIndicator(state.explore.datasetId || 'life-expectancy');
    else if (indicatorId) {
      const ok = await ensureIndicator(indicatorId);
      if (!ok) { toast(L('未找到指标：' + indicatorId, 'Indicator not found: ' + indicatorId)); location.hash = '#/overview'; return; }
    }
    else if (path === '/pairing') await ensureIdsLoaded(state.compareIds);
    else if (path === '/curiosities') { await ensureCuriosityIndex(); }
    else if (path === '/rooms' || path.startsWith('/room/') || path === '/duel') await ensureRooms();
    else if (path === '/valuation') await ensureIndicator('fed-funds');
    else if (path === '/portfolio') await ensureIdsLoaded(['nasdaq-composite', 'crude-oil', 'usdcny', 'usdjpy', 'fed-funds']);
  } catch (e) {
    if (seq === routeSeq) { console.error(e); view.innerHTML = `<div class="notice" style="margin-top:40px">数据加载失败：${esc(e.message)}。</div>`; }
    return;
  }
  if (seq !== routeSeq) return;
  let html = '', after = null;
  let navKey = path.split('/')[1] || 'overview';
  const roomSlug = path.startsWith('/room/') ? decodeURIComponent(path.slice('/room/'.length)) : null;
  if (path === '/overview') { html = viewOverview(); after = bindOverview; }
  else if (path === '/explore') { html = viewExplore(); after = bindExplore; navKey = 'explore'; }
  else if (path === '/world') { html = viewWorld(); after = bindWorld; navKey = 'world'; }
  else if (path === '/pairing') { html = viewPairing(); after = bindPairing; navKey = 'pairing'; }
  else if (path === '/curiosities') { html = viewCuriosities(); after = bindCuriosities; navKey = 'curiosities'; }
  else if (path === '/rooms') { html = viewRooms(); after = bindRooms; navKey = 'rooms'; }
  else if (roomSlug !== null) { html = viewRoom(roomSlug); navKey = 'rooms'; }
  else if (path === '/duel') { html = viewDuel(); navKey = 'rooms'; }
  else if (path === '/macro') { html = viewMacro(); after = bindMacro; navKey = 'macro'; }
  else if (path === '/valuation') { const tab = params.get('tab') === 'bond' ? 'bond' : 'dcf'; html = viewValuation(tab); after = () => bindValuation(tab); navKey = 'valuation'; }
  else if (path === '/portfolio') { html = renderPortfolioView(); after = bindPortfolio; navKey = 'portfolio'; }
  else if (path === '/sources') { html = viewSources(); after = bindSources; navKey = 'sources'; }
  else if (path === '/about') { html = viewAbout(); navKey = 'about'; }
  else if (indicatorId) {
    const ind = state.macro.indicators[state.byId.get(indicatorId)];
    if (!ind) { location.hash = '#/overview'; return; }
    html = indicatorPageHTML(ind);
    after = () => bindIndicatorDetail(view, ind);
    navKey = 'macro';
  }
  else { location.hash = '#/overview'; return; }
  view.innerHTML = html;
  $$('#mainNav a').forEach((a) => a.classList.toggle('active', a.dataset.nav === navKey));
  bindGlobalOpeners(view);
  if (after) after();
  renderWatch();
  if (indicatorId && state.byId.has(indicatorId)) {
    const ind = state.macro.indicators[state.byId.get(indicatorId)];
    recordRecent('indicator', ind.id, ind.titleZh, `#/i/${encodeURIComponent(ind.id)}`);
  }
  if (roomSlug !== null) {
    const room = (state.rooms?.rooms || []).find((r) => r.slug === roomSlug);
    if (room) recordRecent('room', room.slug, room.titleZh, `#/room/${encodeURIComponent(room.slug)}`);
  }
  renderTabs();
  const en = uiLang() === 'en';
  let docLabel = '';
  if (indicatorId) {
    const ind = state.macro.indicators[state.byId.get(indicatorId)];
    if (ind) docLabel = (en && ind.titleEn) ? ind.titleEn : ind.titleZh;
  } else if (path === '/explore') {
    const ind = state.macro.indicators.find((i) => i.id === state.explore.datasetId);
    docLabel = ind ? ((en && ind.titleEn) ? ind.titleEn : ind.titleZh) : ROUTE_TITLES['/explore'][en ? 1 : 0];
  } else if (roomSlug !== null) {
    const room = (state.rooms?.rooms || []).find((r) => r.slug === roomSlug);
    docLabel = room ? room.titleZh : '';
  } else if (ROUTE_TITLES[path]) docLabel = ROUTE_TITLES[path][en ? 1 : 0];
  setDocTitle(docLabel);
  window.scrollTo({ top: 0, behavior: 'auto' });
}
function bindGlobalOpeners(root = document) {
  $$('[data-open-ind]', root).forEach((el) => {
    if (el.dataset.bound) return; el.dataset.bound = '1';
    el.addEventListener('click', (ev) => {
      if (ev.target.closest('[data-star-ind]')) return;
      openIndicator(el.dataset.openInd);
    });
    el.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); openIndicator(el.dataset.openInd); } });
  });
  $$('[data-star-ind]', root).forEach((btn) => {
    if (btn.dataset.bound) return; btn.dataset.bound = '1';
    btn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      const id = btn.dataset.starInd;
      toggleWatch('indicators', id);
      const on = isWatched('indicators', id);
      btn.classList.toggle('on', on); btn.textContent = on ? '★' : '☆';
      refreshStarButtons();
    });
  });
  $$('[data-go]', root).forEach((el) => {
    if (el.dataset.bound) return; el.dataset.bound = '1';
    el.addEventListener('click', () => { location.hash = el.dataset.go; });
  });
}
function refreshStarButtons() {
  $$('[data-star-ind]').forEach((btn) => {
    const on = isWatched('indicators', btn.dataset.starInd);
    btn.classList.toggle('on', on); btn.textContent = on ? '★' : '☆';
  });
}

/* ---------- command palette + command bar + shortcuts (R82 / Wave D1) ---------- */
const COMMAND_EXAMPLES = [
  { label: '/room debt-growth-mirror', sub: '打开图室：债务与增长双面镜' },
  { label: '/compare 通胀', sub: '多主题对比并搜索“通胀”' },
  { label: '/source imf', sub: '数据与来源中筛选 IMF' },
  { label: '/dataset imf-weo-inflation', sub: '数据画板打开 IMF WEO 通胀' },
  { label: '/i us-10y', sub: '打开指标整页（可分享 / 导出 CSV）' },
  { label: '/pin', sub: '把当前视图固定为工作区标签' },
  { label: '/reset prefs', sub: '清除本机显示偏好，回到默认' },
  { label: '/curiosities', sub: '打开奇趣图集' },
  { label: '/help', sub: '查看快捷键与命令说明' }
];
function buildPaletteIndex() {
  const items = [];
  const kindInd = L('指标', 'Indicator');
  for (const ind of state.macro.indicators) items.push({ kind: kindInd, label: ind.titleZh, sub: `${ind.frequency || ''} · ${ind.unitZh || ''}`, keys: `${ind.id} ${ind.sourceZh || ''}`, action: () => { closeModals(); openIndicator(ind.id); } });
  const kTool = L('工具', 'Tool'); const kPage = L('页面', 'Page');
  items.push({ kind: kTool, label: '数据画板', sub: '交互选数据出图', keys: 'explore dataset studio', action: () => { closeModals(); location.hash = '#/explore'; } });
  items.push({ kind: kTool, label: 'DCF 估值计算器', sub: '估值', keys: 'dcf valuation', action: () => { closeModals(); location.hash = '#/valuation'; } });
  items.push({ kind: kTool, label: '债券计算器', sub: '固定收益', keys: 'bond', action: () => { closeModals(); location.hash = '#/valuation?tab=bond'; } });
  items.push({ kind: kTool, label: '组合风险实验室', sub: 'Portfolio', keys: 'portfolio', action: () => { closeModals(); location.hash = '#/portfolio'; } });
  items.push({ kind: kTool, label: '奇异图室', sub: `${state.rooms?.rooms?.length || '36'} 个主题图室`, keys: 'rooms', action: () => { closeModals(); location.hash = '#/rooms'; } });
  items.push({ kind: kTool, label: '国家对决卡', sub: '国家平行对照', keys: 'duel country', action: () => { closeModals(); location.hash = '#/duel'; } });
  items.push({ kind: kTool, label: '奇趣图集', sub: `${state.curiosityIndex?.count || '357'} 组对照`, keys: 'curiosities atlas', action: () => { closeModals(); location.hash = '#/curiosities'; } });
  items.push({ kind: kTool, label: L('固定当前视图为标签', 'Pin current view as a tab'), sub: L('工作区', 'Workspace'), keys: 'pin tab 固定 标签', action: () => { closeModals(); pinCurrentView(); } });
  items.push({ kind: kPage, label: '数据与来源', sub: 'Provenance', keys: 'sources freshness 来源 新鲜度', action: () => { closeModals(); location.hash = '#/sources'; } });
  items.push({ kind: kPage, label: '关于终端', sub: 'About', keys: 'about', action: () => { closeModals(); location.hash = '#/about'; } });
  return items;
}
function runCommand(raw) {
  const text = String(raw || '').trim();
  if (!text) return;
  const normalized = text === '?' ? '/help' : text.startsWith('/') ? text : '/' + text;
  const parts = normalized.replace(/^\//, '').split(/\s+/);
  const name = parts[0].toLowerCase();
  const arg = parts.slice(1).join(' ').trim();
  try {
    const hist = JSON.parse(localStorage.getItem('tw-cmd-history') || '[]');
    const entry = '/' + name + (arg ? ' ' + arg : '');
    if (!Array.isArray(hist) || hist[0] !== entry) { const next = [entry, ...(Array.isArray(hist) ? hist.filter((x) => x !== entry) : [])].slice(0, 8); localStorage.setItem('tw-cmd-history', JSON.stringify(next)); }
  } catch {}
  if (name === 'help') { openShortcuts(); return; }
  if (name === 'room') {
    closeModals();
    if (!arg) { goHash('#/rooms'); return; }
    ensureRooms().then(() => {
      const rooms = state.rooms?.rooms || [];
      if (rooms.some((r) => r.slug === arg)) goHash('#/room/' + encodeURIComponent(arg));
      else { toast('未找到图室：' + arg); goHash('#/rooms'); }
    }).catch((e) => toast('图室加载失败：' + e.message));
    return;
  }
  if (name === 'compare') { closeModals(); state.compareQuery = arg; state.compareCat = 'all'; goHash('#/pairing' + (arg ? '?q=' + encodeURIComponent(arg) : '')); return; }
  if (name === 'source') { closeModals(); state.sourceQuery = arg; goHash('#/sources' + (arg ? '?q=' + encodeURIComponent(arg) : '')); return; }
  if (name === 'dataset') {
    closeModals();
    if (!arg) { goHash('#/explore'); return; }
    if (!state.macro.indicators.some((i) => i.id === arg)) { toast('未找到数据集：' + arg); return; }
    state.explore.datasetId = arg; state.explore.range = 'ALL'; state.explore.selectedSeries = null; state.explore.palette = 'vivid'; state.explore.chartType = 'area';
    goHash('#/explore?dataset=' + encodeURIComponent(arg) + '&range=ALL&palette=vivid&type=area');
    return;
  }
  if (name === 'curiosities') { closeModals(); state.curiosityQuery = arg; state.curiosityLimit = 24; state.curiosityGrade = 'all'; goHash('#/curiosities' + (arg ? '?q=' + encodeURIComponent(arg) : '')); return; }
  if (name === 'pin') { closeModals(); pinCurrentView(); return; }
  if (name === 'i' || name === 'indicator') {
    closeModals();
    if (!arg) { toast(L('用法：/i <指标 id>', 'Usage: /i <indicator id>')); return; }
    if (!state.byId.has(arg)) { toast(L('未找到指标：' + arg, 'Indicator not found: ' + arg)); return; }
    goHash('#/i/' + encodeURIComponent(arg));
    return;
  }
  if (name === 'reset' && (arg === 'prefs' || arg === '')) {
    try { localStorage.removeItem(PREF_KEY); } catch {}
    state.prefs = defaultPrefs();
    state.explore.range = 'ALL'; state.explore.palette = 'vivid'; state.explore.chartType = 'area'; state.explore.selectedSeries = null;
    state.compareIds = DEFAULT_COMPARE_IDS.slice(); state.compareCat = 'all'; state.compareQuery = '';
    state.worldGroup = 'all'; state.worldFreq = 'all'; state.worldTheme = 'all'; state.worldQuery = ''; state.worldLimit = 48;
    state.curiosityGrade = 'all'; state.curiosityQuery = ''; state.curiosityLimit = 24;
    closeModals();
    toast(L('已恢复默认显示偏好', 'Display preferences reset'));
    if (location.hash === '#/overview' || location.hash === '') renderRoute(); else goHash('#/overview');
    return;
  }
  closeModals();
  toast('未知命令 /' + name + '，输入 /help 查看可用命令');
}
function openShortcuts() {
  closeModals();
  const el = $('#shortcutsModal'); if (!el) return;
  el.hidden = false; document.body.style.overflow = 'hidden';
}
function openPalette(mode = 'search') {
  const modal = $('#paletteModal');
  state.paletteMode = mode;
  modal.hidden = false; document.body.style.overflow = 'hidden';
  const input = $('#paletteInput');
  input.value = '';
  input.placeholder = mode === 'command' ? '输入命令，如 /room debt-growth-mirror · /compare 通胀 · /source imf · ? 快捷键' : '搜索指标 / 工具…';
  input.focus();
  renderPalette('');
}
function renderPalette(q) {
  const ql = q.trim().toLowerCase();
  const box = $('#paletteResults');
  if (state.paletteMode === 'command') {
    let history = [];
    try { history = JSON.parse(localStorage.getItem('tw-cmd-history') || '[]') || []; } catch {}
    const allItems = [...(Array.isArray(history) ? history.map((h) => ({ label: h, sub: '最近命令' })) : []), ...COMMAND_EXAMPLES].filter((it, i, arr) => arr.findIndex((x) => x.label === it.label) === i);
    const results = allItems.filter((it) => !ql || it.label.toLowerCase().includes(ql) || it.sub.toLowerCase().includes(ql));
    state.paletteResults = results;
    state.paletteIndex = Math.max(0, Math.min(0, results.length - 1));
    box.innerHTML = (results.length ? results.map((it, i) => `<div class="palette-item ${i === 0 ? 'active' : ''}" data-ci="${i}"><span>${esc(it.label)}</span><span class="kind">${esc(it.kind || '命令')} · ${esc(it.sub)}</span></div>`).join('') : '<div class="palette-empty">自定义命令：输入 /room slug、/compare 关键词、/source 关键词、/dataset id、/curiosities 或 /help 后回车</div>') + `<div class="command-hint">直接输入命令后按 Enter 执行；最近命令只保存在本地浏览器（tw-cmd-history），不上传。</div>`;
    $$('.palette-item', box).forEach((el) => el.addEventListener('click', () => runCommand(results[Number(el.dataset.ci)].label)));
    return;
  }
  let results;
  if (!ql) {
    const kindInd = L('指标', 'Indicator');
    const recents = (state.recent || []).map((r) => ({ kind: L('最近', 'Recent'), label: r.label, sub: r.type === 'room' ? L('图室', 'Room') : kindInd, action: () => { closeModals(); goHash(r.hash); } }));
    const tools = state.paletteItems.filter((it) => it.kind !== kindInd);
    results = [...recents, ...tools];
  } else {
    results = state.paletteItems.filter((it) => `${it.label} ${it.sub} ${it.kind} ${it.keys || ''}`.toLowerCase().includes(ql)).slice(0, 40);
  }
  state.paletteResults = results;
  state.paletteIndex = Math.max(0, Math.min(state.paletteIndex, results.length - 1));
  const hint = L('输入关键词搜索指标（名称、代码、来源）；空搜索时显示最近查看与工具。', 'Type to search indicators (name, code, source); empty search shows recent views and tools.');
  box.innerHTML = results.length
    ? results.map((it, i) => `<div class="palette-item ${i === state.paletteIndex ? 'active' : ''}" data-pi="${i}"><span>${esc(it.label)}</span><span class="kind">${esc(it.kind)} · ${esc(it.sub)}</span></div>`).join('') + `<div class="command-hint">${esc(hint)}</div>`
    : '<div class="palette-empty">没有匹配项</div>';
  $$('.palette-item', box).forEach((el) => el.addEventListener('click', () => results[Number(el.dataset.pi)].action()));
}
function initPalette() {
  state.paletteItems = buildPaletteIndex();
  $('#searchTrigger').addEventListener('click', () => openPalette('search'));
  $('#commandTrigger')?.addEventListener('click', () => openPalette('command'));
  const input = $('#paletteInput');
  input.addEventListener('input', () => { state.paletteIndex = 0; renderPalette(input.value); });
  input.addEventListener('keydown', (ev) => {
    if (state.paletteMode === 'command') {
      if (ev.key === 'Enter') { ev.preventDefault(); runCommand(input.value); }
      else if (ev.key === 'Escape') closeModals();
      return;
    }
    const list = state.paletteResults || [];
    if (ev.key === 'ArrowDown') { ev.preventDefault(); state.paletteIndex = Math.min(list.length - 1, state.paletteIndex + 1); renderPalette(input.value); }
    else if (ev.key === 'ArrowUp') { ev.preventDefault(); state.paletteIndex = Math.max(0, state.paletteIndex - 1); renderPalette(input.value); }
    else if (ev.key === 'Enter') { ev.preventDefault(); list[state.paletteIndex]?.action(); }
    else if (ev.key === 'Escape') closeModals();
  });
}

/* ---------- global init ---------- */
function initTheme() {
  const saved = localStorage.getItem('tw-theme');
  const theme = saved || 'dark';
  document.documentElement.dataset.theme = theme;
  $('#themeToggle').addEventListener('click', () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem('tw-theme', next); } catch {}
    // redraw current route so SVG chart colors refresh
    renderRoute();
  });
}
function initGlobalEvents() {
  window.addEventListener('hashchange', renderRoute);
  document.addEventListener('keydown', (ev) => {
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'k') { ev.preventDefault(); openPalette('search'); return; }
    const tag = (ev.target && ev.target.tagName || '').toLowerCase();
    const typing = tag === 'input' || tag === 'textarea' || tag === 'select' || (ev.target && ev.target.isContentEditable);
    if (!typing && ev.key === '/') { ev.preventDefault(); openPalette('command'); return; }
    if (!typing && ev.key === '?') { ev.preventDefault(); openShortcuts(); return; }
    if (ev.key === 'Escape') closeModals();
  });
  $$('.modal-backdrop').forEach((bd) => bd.addEventListener('click', (ev) => { if (ev.target === bd) closeModals(); }));
  $$('[data-close-modal]').forEach((b) => b.addEventListener('click', closeModals));
  $('#pinCurrent')?.addEventListener('click', () => { pinCurrentView(); });
  $('#wsTabs')?.addEventListener('click', handleTabClick);
  // click on the top-level view: open indicator / star handlers are bound in renderRoute; watchlist indicator buttons handled in renderWatch
}

async function boot() {
  try {
    const cat = await fetch(`data/catalog.json?v=${DATA_VER}`).then((r) => { if (!r.ok) throw new Error(`catalog ${r.status}`); return r.json(); });
    hydrateCatalog(cat);
    const pill = $('#snapshotPill');
    if (pill) {
      pill.textContent = L(`快照 ${cat.snapshotId} · 非实时 · ${Number(cat.count).toLocaleString('en-US')} 项指标`, `Snapshot ${cat.snapshotId} · not live · ${Number(cat.count).toLocaleString('en-US')} indicators`);
      pill.title = L(`数据快照 ${cat.snapshotId}，非实时行情；点击查看数据有多新`, `Data snapshot ${cat.snapshotId}, not live quotes; click for freshness details`);
    }
    initTheme();
    initGlobalEvents();
    initPalette();
    await renderRoute();
    initLang();
    try { window.__terminalReadyMs = Math.round(performance.now()); } catch {}
  } catch (e) {
    console.error(e);
    $('#view').innerHTML = `<div class="notice" style="margin-top:40px">数据加载失败：${esc(e.message)}。请通过本地 HTTP 服务或线上站点打开本页。</div>`;
  }
}
/* ---------- R94D: English interface (zh default, EN toggle persisted locally) ---------- */
const EN_TEXT = {
  '终端': 'Terminal', '首页': 'Home', '图表': 'Charts', 'AI 工具': 'AI Tools', '经济学': 'Economics', '货币与市场': 'Money & Markets',
  '投资研究': 'Investing Research', '历史': 'History', '课程': 'Curriculum', '导航': 'Nav', '全站导航': 'Site navigation',
  '51invest 终端': '51invest Terminal', '关于终端': 'About Terminal', '打开命令栏（/）': 'Open command bar (/)',
  '巫妖': 'Wuyao', '巫妖终端': 'Wuyao Terminal', '巫妖终端 · 51invest': 'Wuyao Terminal · 51invest',
  '巫妖终端 · 公开测试版': 'Wuyao Terminal · Public beta',
  '巫妖终端 · 51invest Terminal（公开测试版）': 'Wuyao Terminal · 51invest Research Desk (Public Beta)',
  '51invest 终端 · 公开测试版': '51invest Terminal · Public beta',
  '数据来自 51invest 数据观象台快照；仅供学习研究，不构成投资建议。': 'Data from the 51invest Economic Data Observatory snapshot; for learning and research only, not investment advice.',
  '巫妖投资 51Invest': '51Invest', '巫妖投资 51invest.com': '51invest.com',
  '免费学习资料站；每篇标出来源与口径，仅用于学习研究，不构成投资建议；内容可能存在错误，请核对原始来源。': 'A free learning resource; sources and definitions are stated; for learning and research only, not investment advice. Content may contain errors — verify original sources.',
  '免费学习资料，非金融机构；不提供金融产品，不构成专业建议；风险自担。': 'Free learning resource; not a financial institution; no financial products or advice; use at your own risk.',
  '仅供学习研究参考，不构成投资、法律、税务或会计建议；据此决策风险自担。': 'For learning and research only; not investment, legal, tax or accounting advice; decisions are your own.',
  '除另有标注外，内容 CC BY 4.0（可免费商用）· 代码 MIT': 'Unless otherwise noted: content CC BY 4.0 (free commercial use) · code MIT',
  '仅供学习研究，不构成投资、法律、税务或会计建议；据此决策风险自担。': 'For learning and research only; not investment, legal, tax or accounting advice; decisions are your own.',
  '全站': 'Sites', '经济、市场与历史知识': 'Economics, markets & history', '经济学与金融知识': 'Economics & finance knowledge', '探索': 'Explore', '内容地图': 'Contents',
  '主题': 'Topics', '术语': 'Glossary', '搜索': 'Search', '来源台账': 'Sources', '图片来源': 'Image credits',
  '信任与法务': 'Trust & legal', '关于': 'About', '方法': 'Method', '更正': 'Corrections', '隐私': 'Privacy',
  '条款与免责声明': 'Terms & disclaimer', '隐私政策': 'Privacy', '数据来源台账': 'Source ledger',
  '本站全部内容仅供学习与研究参考，不构成投资、法律、税务或会计建议；据此作出的任何决定及后果由使用者自行承担。': 'All content is for learning and research only and is not investment, legal, tax or accounting advice; any decision and consequence is the reader’s own.',
  '总览': 'Overview', '数据画板': 'Explore', '世界切片': 'World Atlas', '多主题对比': 'Multi-Topic Comparison',
  '奇异图室': 'Visual Rooms', '奇趣图集': 'Curiosity Atlas', '宏观指标': 'Macro Dashboard', '估值测算': 'Valuation Lab',
  '组合测算': 'Portfolio Lab', '债券定价测算': 'Bond Pricing Lab', 'DCF 估值测算': 'DCF Valuation Lab', '数据来源': 'Data & Sources', '关于实验版': 'About this lab',
  '观察清单': 'Watchlist', '本地': 'local', '独立实验站，不接入 51invest 主站，不构成投资建议。': 'Independent lab, separate from the 51invest main site. Not investment advice.',
  '搜索指标、工具…': 'Search indicators, tools…', '命令': 'Commands', '实验版 · 公开测试': 'Lab · Public Beta',
  '数据加载中…': 'Loading data…', '正在加载终端数据…': 'Loading terminal data…',
  '工作区': 'Workspace', '工作区标签': 'Workspace tabs', '固定': 'Pin', '关闭标签': 'Close tab',
  '固定当前视图为标签': 'Pin current view as a tab', '把当前视图固定到工作区标签（/pin）': 'Pin the current view as a workspace tab (/pin)',
  '数据快照，非实时行情；点击查看数据有多新': 'Data snapshot, not live quotes; click for freshness details',
  '点「＋ 固定」把当前视图钉成标签，最多 8 个，刷新后仍在': 'Click “＋ Pin” to pin the current view as a tab — up to 8, kept after reload',
  '到工作区标签（最多 8 个）': 'to a workspace tab (up to 8)', '清除本机显示偏好，回到默认视图': 'Clear local display preferences and return to defaults',
  '主站导航': 'Main navigation', '关闭': 'Close', '搜索指标或工具': 'Search indicators or tools',
  '51invest Terminal · 研究终端（公开测试版）': '51invest Terminal · Research Terminal (Public Beta)',
  '键盘快捷键与命令栏': 'Keyboard shortcuts & command bar',
  '切换明暗主题': 'Toggle light/dark theme', '切换语言': 'Switch language',
  '巫妖终端': 'Wuyao Terminal', '研究终端': 'Research Terminal', '执行命令': 'Run command', '快捷命令': 'Quick commands', '终端状态': 'Terminal status',
  '世界切片': 'World Atlas', '多主题对比': 'Multi-Topic Comparison', '数字换日常': 'Everyday Ruler',
  '奇异图室': 'Visual Rooms', '国家对决卡': 'Country Duel', '奇趣图集': 'Curiosity Atlas', '宏观指标': 'Macro Dashboard',
  '数据画板': 'Explore Data Studio', '数据与来源': 'Data & Provenance', '关于实验版': 'About this lab',
  '组合实验室': 'Portfolio Lab', '资产权重': 'Asset weights', '等权重置': 'Reset to equal weights',
  '复制分享链接': 'Copy share link', '导出 CSV': 'Export CSV', '已导出 CSV': 'CSV exported', '已复制当前视图链接': 'View link copied',
  '快照日期': 'Snapshot date', '快照 ID': 'Snapshot ID', '来源': 'Source', '来源 ID': 'Source ID', '频率': 'Frequency',
  '单位': 'Unit', '方法': 'Method', '口径': 'Definition', '局限': 'Limitations', '最值': 'Extremes', '范围': 'Range',
  '图表类型': 'Chart type', '配色': 'Palette', '区间': 'Range', '系列': 'Series', '数据集': 'Dataset', '全部': 'All',
  '筛选指标名称或来源…': 'Filter by indicator name or source…', '搜索来源、指标名称或代码…': 'Search sources, indicators or codes…',
  '没有匹配项': 'No matches', '返回奇异图室': 'Back to Visual Rooms', '未找到图室': 'Room not found',
  '数据加载失败': 'Failed to load data', '快照': 'Snapshot', '项指标': 'indicators',
  '宏观与生活数据快照': 'Macro & everyday data snapshot', '世界图鉴画板': 'World Atlas canvas',
  '另类数据洞察': 'Alternative-data insights', '教学测算工具': 'Educational calculators',
  '仅供研究与学习，不构成投资建议': 'For research and learning only. Not investment advice.',
  '51invest Terminal Lab · 实验原型': '51invest Terminal Lab · Prototype',
  '数据：51invest 数据观象台快照（宏观 + 世界银行主题与生活数据）': 'Data: 51invest Economic Data Observatory snapshot (macro + World Bank themes & everyday data)',
  '独立实验站，不接入 51invest 主站，不构成投资建议。': 'Independent lab, separate from the 51invest main site. Not investment advice.',
  '把宏观周期、世界切片与另类数据放进一个命令行研究台。数据来自 51invest 经济数据观象台快照；不含实时行情，不构成投资建议。': 'A command-line research desk for macro cycles, world slices and alternative data. Data comes from the 51invest Economic Data Observatory snapshot; no live quotes, not investment advice.',
  '选数据集、系列、区间、图型和配色，马上生成一张可读的图；还可以复制分享链接或导出 CSV。所有计算都在浏览器本地完成，数据来自观象台合并快照；不构成投资建议。': 'Pick a dataset, series, range, chart type and palette to generate a readable chart; copy a share link or export CSV. All computation runs locally in the browser using the Observatory merged snapshot; not investment advice.',
  '债券定价、到期收益率、久期与凸性；纯浏览器计算，输入不离开本机。': 'Bond pricing, yield-to-maturity, duration and convexity; calculated in the browser, inputs never leave this device.',
  '输入自定义的营收、利润率、税率、折现率与股数假设，查看五年现金流估值与敏感性表。纯浏览器计算，所有结果仅供学习，不构成投资建议。': 'Enter your revenue, margin, tax, discount-rate and share-count assumptions to see a five-year cash-flow valuation and sensitivity table. Runs locally; for learning only, not investment advice.',
  '输入一个数字，自动生成一张生活尺度图卡；换算系数是公开近似值，仅用于感知数量级。': 'Enter a number to generate an everyday-scale picture card; conversion factors are public approximations for order-of-magnitude intuition.',
  '每个数字都能追溯来源、日期和口径。实验版只使用 51invest 数据观象台合并快照：': 'Every number traces back to its source, date and definition. The lab uses only the 51invest Observatory merged snapshot: '
};
const EN_RULES = [
  [/^快照 (\d{4}-\d{2}-\d{2}) · ([\d,]+) 项指标$/, 'Snapshot $1 · $2 indicators'],
  [/^快照 (\d{4}-\d{2}-\d{2})$/, 'Snapshot $1'],
  [/^(\d[\d,]*) 项真实指标按 .*$/, '$1 real indicators organized by theme, domain and source; every item is an interactive multi-line view.'],
  [/^(\d[\d,]*) 个主题房间：先看图，再读方法与边界；与图表站同源，全部由真实公开指标预计算生成。$/, '$1 themed rooms: see the chart first, then method and limits; same source as the Charts site, precomputed from real public indicators.'],
  [/^(\d[\d,]*) 组真实主题两两成图，并附研究笔记：.*$/, '$1 real paired-topic charts with research notes: 24 cards load first, the rest on demand; correlation is not causation, not investment advice.'],
  [/^(\d[\d,]*) 项来自 51invest 数据观象台快照的指标：.*$/, '$1 indicators from the 51invest Data Observatory snapshot: rates, inflation, FX and market risk, plus World Bank WDI population, life expectancy, environment, energy and everyday-life themes. Click any indicator for history, method and limits.'],
  [/^按分类或搜索直接点击主题即可加入，最多 10 项同时叠加在一张归一化走势图里；也可以先用“主题组合”一键带入 6 条线。$/, 'Click topics by category or search to add up to 10 series to one normalized chart; or load a 6-line preset.'],
  [/^用 51invest 宏观快照中的日频价格序列，调整一个 4 资产教学组合的权重，观察历史年化收益、波动率、最大回撤、夏普比率与相关性。价格指数与汇率并非直接可投资标的，历史结果不代表未来。$/, 'Adjust weights of a 4-asset educational portfolio using daily price series from the 51invest macro snapshot to inspect historical annualized return, volatility, max drawdown, Sharpe ratio and correlation. Price indices and FX are not directly investable; past results do not predict future returns.'],
  [/^数据加载失败：/, 'Failed to load data: '],
  [/^已复制当前视图链接$/, 'View link copied']
];
const EN_ATTR = {
  '搜索指标、工具…': 'Search indicators, tools…', '搜索指标 / 工具…': 'Search indicators / tools…',
  '切换明暗主题': 'Toggle light/dark theme', '切换语言': 'Switch language', '关闭': 'Close',
  '搜索指标或工具': 'Search indicators or tools', '主导航': 'Main navigation',
  '终端命令输入，例如 /dataset us-10y': 'Terminal command input, e.g. /dataset us-10y',
  '执行命令': 'Run command', '快捷命令': 'Quick commands', '终端状态': 'Terminal status',
  '选择数据集': 'Select dataset', '筛选指标名称或来源…': 'Filter indicator name or source…',
  '搜索来源、指标名称或代码…例如 IMF / OECD / World Bank': 'Search source, indicator name or code… e.g. IMF / OECD / World Bank',
  '关闭': 'Close', '折线图': 'Line chart', '多系列数据图': 'Multi-series chart'
};
function translateZhToEn(raw) {
  const s = String(raw ?? '');
  const trimmed = s.trim();
  if (!trimmed) return s;
  if (Object.prototype.hasOwnProperty.call(EN_TEXT, trimmed)) {
    return s.replace(trimmed, EN_TEXT[trimmed]);
  }
  for (const [re, repl] of EN_RULES) if (re.test(trimmed)) return s.replace(trimmed, trimmed.replace(re, repl));
  return s;
}
let i18nApplying = false;
function applyLangDom(root = document.body) {
  if (document.documentElement.dataset.lang !== 'en' || i18nApplying) return;
  i18nApplying = true;
  try {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode(n) {
        const p = n.parentElement;
        if (!p) return NodeFilter.FILTER_REJECT;
        const tag = p.tagName;
        if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT') return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      }
    });
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    for (const n of nodes) {
      if (n.nodeValue == null || !/[\u4e00-\u9fff]/.test(n.nodeValue)) continue;
      if (n.__zhText === undefined) n.__zhText = n.nodeValue;
      const next = translateZhToEn(n.__zhText);
      if (next !== n.nodeValue) n.nodeValue = next;
    }
    for (const el of root.querySelectorAll('[placeholder],[aria-label],[title]')) {
      for (const attr of ['placeholder', 'aria-label', 'title']) {
        if (!el.hasAttribute(attr)) continue;
        const v = el.getAttribute(attr);
        if (!/[\u4e00-\u9fff]/.test(v)) continue;
        const key = 'zh' + attr.replace(/-/g, '');
        if (el.dataset[key] === undefined) el.dataset[key] = v;
        const orig = el.dataset[key];
        let next = EN_ATTR[orig] || translateZhToEn(orig);
        if (next === orig && attr === 'title' && /命令栏：/.test(orig)) next = 'Command bar: /room /compare /source /dataset /curiosities, ? for shortcuts';
        if (next !== v) el.setAttribute(attr, next);
      }
    }
  } finally { i18nApplying = false; }
}
function initLang() {
  const root = document.documentElement;
  const lang = localStorage.getItem('tw-lang') === 'en' ? 'en' : 'zh';
  root.dataset.lang = lang;
  root.lang = lang === 'en' ? 'en' : 'zh-CN';
  const btn = $('#langToggle');
  if (btn) {
    btn.textContent = lang === 'en' ? '中文' : 'EN';
    btn.title = lang === 'en' ? '切换到中文 / Switch to Chinese' : 'Switch to English / 切换为英文';
    btn.setAttribute('aria-label', btn.title);
    btn.addEventListener('click', () => {
      try { localStorage.setItem('tw-lang', lang === 'en' ? 'zh' : 'en'); } catch {}
      location.reload();
    });
  }
  if (lang !== 'en') return;
  applyLangDom();
  let scheduled = false;
  const observer = new MutationObserver(() => {
    if (scheduled || i18nApplying) return;
    scheduled = true;
    requestAnimationFrame(() => { scheduled = false; applyLangDom(); });
  });
  for (const sel of ['#view', '#indicatorModalBody', '#paletteResults', '#watchList', '#snapshotPill', '#shortcutsModal', '#toast']) {
    const el = $(sel); if (el) observer.observe(el, { childList: true, subtree: true, characterData: true });
  }
}

boot();
