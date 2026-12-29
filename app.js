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

const state = {
  macro: null,
  companies: null,
  watch: loadWatch(),
  macroGroup: 'all',
  macroQuery: '',
  companyQuery: '',
  dcfInputs: null,
  bondInputs: { face: 100, coupon: 4.5, years: 10, ytm: 4.2, freq: 2 },
  portfolioWeights: { nasdaq: 40, brent: 20, usdcny: 20, usdjpy: 20 },
  paletteItems: [],
  paletteIndex: 0,
  explore: { datasetId: 'life-expectancy', range: 'ALL', palette: 'vivid', chartType: 'area', selectedSeries: null }
};

function loadWatch() {
  try { return JSON.parse(localStorage.getItem('tw-watch')) || { indicators: [], companies: [] }; }
  catch { return { indicators: [], companies: [] }; }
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
  for (const t of state.watch.companies) {
    const c = state.companies?.companies.find((x) => x.ticker === t);
    if (!c) continue;
    parts.push(`<a class="watch-item" href="#/company/${esc(c.ticker)}"><span>${esc(c.ticker)} · ${esc(c.name)}</span><span>→</span></a>`);
  }
  box.innerHTML = parts.length ? parts.join('') : '<div class="watch-empty">点击指标或公司卡片上的 ☆，把关注项加到这里（仅保存在本机浏览器）。</div>';
  $$('[data-watch-ind]', box).forEach((b) => b.addEventListener('click', () => openIndicator(b.dataset.watchInd)));
}

/* ---------- modal ---------- */
function rangeButtonsHTML(ind) {
  if (ind.frequency === 'annual') return '<button data-range="10Y">10Y</button><button data-range="30Y">30Y</button><button data-range="ALL" class="active">全部年份</button>';
  return '<button data-range="1Y">1Y</button><button data-range="3Y" class="active">3Y</button><button data-range="5Y">5Y</button><button data-range="ALL">ALL</button>';
}
function openIndicator(id) {
  const ind = state.macro.indicators.find((x) => x.id === id);
  if (!ind) return;
  const modal = $('#indicatorModal');
  const body = $('#indicatorModalBody');
  const st = seriesStats(ind);
  const change = pctChange(ind, st);
  const trend = trendClass(st.changeAbs);
  const watched = isWatched('indicators', id);
  body.innerHTML = `
    <div class="detail-head">
      <div>
        <div class="eyebrow">${esc(groupLabel(ind.group))} · ${esc(ind.frequency || '')}</div>
        <h2 class="detail-title" id="indTitle">${esc(ind.titleZh)}</h2>
        <div class="detail-source">${esc(ind.sourceZh)}</div>
      </div>
      <div class="detail-latest"><div class="v">${esc(fmtVal(st.latest?.[1]))} <span style="font-size:12px;font-weight:500;color:var(--muted)">${esc(ind.unitZh)}</span></div>
        <div class="c ${trend}">近一年 ${esc(change)} · ${esc(st.latest?.[0])}</div></div>
    </div>
    <div class="chart-box detail-chart" id="indDetailChart"><div class="chart-tip"></div></div>
    <div class="toolbar" style="margin:10px 0 0;justify-content:space-between">
      <div class="range-row" id="indRange">${rangeButtonsHTML(ind)}</div>
      <div class="detail-actions" style="margin:0">
        <button class="btn btn-sm star-btn ${watched ? 'on' : ''}" id="indStar" type="button">${watched ? '★ 已加入观察' : '☆ 加入观察'}</button>
        <a class="btn btn-sm" href="${esc(ind.sourceUrl || '#')}" target="_blank" rel="noopener">查看原始来源 ↗</a>
      </div>
    </div>
    <div class="detail-meta">
      <div><span>最新值</span><b>${esc(fmtVal(st.latest?.[1]))} ${esc(ind.unitZh)}</b></div>
      <div><span>区间高 / 低</span><b>${esc(fmtVal(st.max))} / ${esc(fmtVal(st.min))}</b></div>
      <div><span>频率</span><b>${esc(ind.frequency || '—')}</b></div>
      <div><span>快照日期</span><b>${esc(st.latest?.[0] || '—')}</b></div>
    </div>
    <div class="detail-prose">
      <div><h4>口径 / 方法</h4><p>${esc(ind.methodZh || ind.shortZh || '')}</p></div>
      <div><h4>怎么读</h4><ul>${(ind.readZh || []).map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>
      <div><h4>局限 / 边界</h4><ul>${(ind.limitsZh || []).map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>
      <div><h4>来源与许可见「数据与来源」</h4><p>${esc(ind.licenseZh || '按来源条款署名；实验版仅作研究展示。')}</p></div>
    </div>`;
  const showRange = (range) => {
    const chart = $('#indDetailChart');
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
  $$('#indRange button', body).forEach((b) => b.addEventListener('click', () => {
    $$('#indRange button', body).forEach((x) => x.classList.remove('active'));
    b.classList.add('active');
    showRange(b.dataset.range);
  }));
  $('#indStar', body).addEventListener('click', () => {
    toggleWatch('indicators', id);
    const on = isWatched('indicators', id);
    $('#indStar').classList.toggle('on', on);
    $('#indStar').textContent = on ? '★ 已加入观察' : '☆ 加入观察';
    refreshStarButtons();
  });
  showRange(ind.frequency === 'annual' ? 'ALL' : '3Y');
  modal.hidden = false;
  document.body.style.overflow = 'hidden';
}
function closeModals() {
  $('#indicatorModal').hidden = true;
  $('#paletteModal').hidden = true;
  document.body.style.overflow = '';
  state.paletteItems = [];
}

function groupLabel(g) { return { market: '市场与风险', real: '实体与通胀', global: '利率与全球', society: '人口与社会', environment: '环境与能源', daily: '日常生活' }[g] || '其他'; }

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

  const companiesByRev = [...state.companies.companies].sort((a, b) => (b.annual[0]?.revenue || 0) - (a.annual[0]?.revenue || 0)).slice(0, 6);
  const companyRows = companiesByRev.map((c) => {
    const a = c.annual[0], p = c.annual[1];
    const margin = a?.netIncome != null && a?.revenue ? a.netIncome / a.revenue * 100 : null;
    const growth = p?.revenue && a?.revenue ? (a.revenue / p.revenue - 1) * 100 : null;
    return `<tr class="clickable" data-go="#/company/${esc(c.ticker)}">
      <td><span class="ticker-badge" style="display:inline-grid;width:42px;height:24px;vertical-align:middle;margin-right:6px">${esc(c.ticker)}</span>${esc(c.name)}</td>
      <td class="num">${esc(fmtBig(a?.revenue))}</td>
      <td class="num">${margin == null ? '—' : `${fmt(margin, 1)}%`}</td>
      <td class="num ${trendClass(growth)}">${growth == null ? '—' : `${growth > 0 ? '+' : ''}${fmt(growth, 1)}%`}</td>
    </tr>`;
  }).join('');

  return `
    <div class="page-head">
      <div>
        <div class="eyebrow">Terminal Lab · Snapshot ${esc(state.macro.snapshotId)}</div>
        <h1 class="page-title">研究终端</h1>
        <p class="page-sub">把宏观周期、美国上市公司财报和估值工具放在一个屏幕里。数据来自 51invest 经济数据观象台快照与 SEC EDGAR 公开申报；不含实时行情，不构成投资建议。</p>
      </div>
      <div class="page-head-right">
        <button class="btn btn-primary" type="button" data-go="#/valuation">打开 DCF 计算器 →</button>
        <a class="btn" href="#/explore">打开数据画板 ✺</a>
      </div>
    </div>
    <div class="ticker-strip">${tickers}</div>
    <div class="two-col">
      <div class="card">
        <div class="card-title"><span>市场焦点 · 美国 10 年期国债收益率</span><div class="range-row" id="focusRange"><button data-range="1Y">1Y</button><button data-range="3Y" class="active">3Y</button><button data-range="5Y">5Y</button><button data-range="ALL">ALL</button></div></div>
        <div class="chart-box" id="focusChart"><div class="chart-tip"></div></div>
        <div class="muted" style="font-size:11px;margin-top:8px">${esc(byId['us-10y']?.sourceZh || '')} · 快照 ${esc(state.macro.snapshotId)}</div>
      </div>
      <div class="card">
        <div class="card-title"><span>关键读数</span><a class="more" href="#/macro">全部 ${inds.length} 项 →</a></div>
        <div class="table-wrap" style="border:0"><table class="data"><thead><tr><th>指标</th><th class="num">最新</th><th class="num">近1年</th></tr></thead><tbody>${overviewRows}</tbody></table></div>
        <div class="notice" style="margin-top:12px"><strong>提示：</strong>所有数值来自观象台合并快照（最新 ${esc(state.macro.snapshotId)}），点击任意行查看历史走势、口径与局限。</div>
      </div>
    </div>

    <div class="section-head"><h2>核心指标</h2><a class="more" href="#/macro">进入宏观工作台 →</a></div>
    <div class="ind-grid">${featuredCards}</div>

    <div class="section-head" style="margin-top:26px"><h2>世界切片 · 不只是经济</h2><a class="more" href="#/explore">打开数据画板 ✺</a></div>
    <div class="ind-grid">${['life-expectancy', 'co2-per-capita', 'internet-users', 'population-growth'].map((id, i) => { const ind = byId[id]; return ind ? indCardHTML(ind, i + 1) : ''; }).join('')}</div>

    <div class="two-col" style="margin-top:26px">
      <div>
        <div class="section-head" style="margin-top:0"><h2>公司速览 · 30 家美股公司</h2><a class="more" href="#/companies">全部公司 →</a></div>
        <div class="table-wrap"><table class="data"><thead><tr><th>公司</th><th class="num">最新财年营收</th><th class="num">净利率</th><th class="num">营收同比</th></tr></thead><tbody>${companyRows}</tbody></table></div>
        <div class="muted" style="font-size:11px;margin-top:7px">年度数据来自 SEC EDGAR 10-K XBRL（最新财年，单位美元）；不含股价与市值。</div>
      </div>
      <div>
        <div class="section-head" style="margin-top:0"><h2>研究工具</h2></div>
        <div class="stack">
          <a class="card flat" href="#/valuation" style="display:block"><div class="card-title">DCF 估值计算器 <span class="tag muted">Valuation →</span></div><div class="muted" style="font-size:12px">用营收、利润率、增速与折现率假设做五年现金流估值，并自动带入所选公司的最新 10-K 数据。</div></a>
          <a class="card flat" href="#/valuation?tab=bond" style="display:block"><div class="card-title">债券定价与久期 <span class="tag muted">Fixed income →</span></div><div class="muted" style="font-size:12px">价格、到期收益率、麦考利/修正久期、凸性与价格—收益率曲线。</div></a>
          <a class="card flat" href="#/portfolio" style="display:block"><div class="card-title">组合风险实验室 <span class="tag muted">Portfolio lab →</span></div><div class="muted" style="font-size:12px">用历史日频数据调整资产权重，查看年化收益、波动、最大回撤、夏普与相关性。</div></a>
        </div>
      </div>
    </div>`;
}

function bindOverview() {
  const ind = state.macro.indicators.find((i) => i.id === 'us-10y');
  const show = (range) => {
    const all = ind.series[0].points.filter((p) => p[1] != null);
    const last = new Date(`${all.at(-1)[0]}T00:00:00Z`).getTime();
    const days = range === '1Y' ? 365 : range === '3Y' ? 1095 : range === '5Y' ? 1826 : 99999;
    const pts = range === 'ALL' ? all : all.filter((p) => new Date(`${p[0]}T00:00:00Z`).getTime() >= last - days * 86400000);
    const box = $('#focusChart');
    box.innerHTML = lineChartSVG(pts, { height: 250, yFormat: (v) => `${fmt(v, 2)}%`, zeroLine: false }) + '<div class="chart-tip"></div>';
    attachLineChartHover(box, pts, { yFormat: (v) => `${fmt(v, 2)}%` });
  };
  show('3Y');
  $$('#focusRange button').forEach((b) => b.addEventListener('click', () => {
    $$('#focusRange button').forEach((x) => x.classList.remove('active'));
    b.classList.add('active'); show(b.dataset.range);
  }));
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

function viewMacro() {
  return `
    <div class="page-head">
      <div>
        <div class="eyebrow">Macro Dashboard</div>
        <h1 class="page-title">宏观指标</h1>
        <p class="page-sub">${state.macro.indicators.length} 项来自 51invest 数据观象台快照的指标：涵盖利率、通胀、汇率与市场风险，也加入世界银行 WDI 的人口、寿命、环境、能源与日常生活主题。点击任意指标查看走势、方法和局限。</p>
      </div>
      <div class="page-head-right"><span class="pill pill-data">快照 ${esc(state.macro.snapshotId)}</span></div>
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

function companyCardHTML(c) {
  const a = c.annual[0], p = c.annual[1];
  const margin = a?.netIncome != null && a?.revenue ? a.netIncome / a.revenue * 100 : null;
  const growth = p?.revenue && a?.revenue ? (a.revenue / p.revenue - 1) * 100 : null;
  return `<a class="company-card" href="#/company/${esc(c.ticker)}">
    <div class="company-card-top">
      <span class="ticker-badge">${esc(c.ticker)}</span>
      <div style="min-width:0"><div class="company-name">${esc(c.name)}</div><div class="company-sector">${esc(c.sic || '—')} · FY${esc((a?.end || '').slice(0, 4))}</div></div>
    </div>
    <div class="company-stats">
      <div><div class="mini-label">营业收入</div><div class="mini-val">${esc(fmtBig(a?.revenue))}</div></div>
      <div><div class="mini-label">净利率</div><div class="mini-val">${margin == null ? '—' : `${fmt(margin, 1)}%`}</div></div>
      <div><div class="mini-label">营收同比</div><div class="mini-val ${trendClass(growth)}">${growth == null ? '—' : `${growth > 0 ? '+' : ''}${fmt(growth, 1)}%`}</div></div>
    </div>
  </a>`;
}
function viewCompanies() {
  return `
    <div class="page-head">
      <div>
        <div class="eyebrow">SEC EDGAR · XBRL</div>
        <h1 class="page-title">公司财报</h1>
        <p class="page-sub">${state.companies.companies.length} 家美国上市公司，财务数据直接取自 SEC EDGAR 10-K 的 XBRL 事实（最近 6 个财年）与最新申报索引。免费官方来源，不含股价、市值或分析师预测。</p>
      </div>
      <div class="page-head-right"><span class="pill pill-data">SEC 抓取 ${esc((state.companies.builtAt || '').slice(0, 10))}</span></div>
    </div>
    <div class="toolbar">
      <input class="input input-search" id="companySearch" type="search" placeholder="搜索 ticker 或公司名…" value="${esc(state.companyQuery)}" />
      <span class="muted mono" id="companyCount" style="font-size:11px"></span>
    </div>
    <div class="company-grid" id="companyGrid"></div>`;
}
function renderCompanyGrid() {
  const q = state.companyQuery.trim().toLowerCase();
  const list = state.companies.companies.filter((c) => !q || `${c.ticker} ${c.name} ${c.sic}`.toLowerCase().includes(q));
  const grid = $('#companyGrid');
  if (!grid) return;
  grid.innerHTML = list.length ? list.map(companyCardHTML).join('') : '<div class="muted" style="padding:30px">没有匹配的公司。</div>';
  const count = $('#companyCount');
  if (count) count.textContent = `${list.length} 家公司`;
}
function bindCompanies() {
  renderCompanyGrid();
  const input = $('#companySearch');
  if (input) input.addEventListener('input', () => { state.companyQuery = input.value; renderCompanyGrid(); });
}

function formLabel(form) {
  const map = { '10-K': '年度报告（10-K）', '10-K/A': '年度报告修订（10-K/A）', '10-Q': '季度报告（10-Q）', '8-K': '重大事项公告（8-K）', '8-K/A': '重大事项修订（8-K/A）', 'DEF 14A': '股东大会委托书（DEF 14A）', '20-F': '外国发行人年报（20-F）', 'S-1': '注册说明书（S-1）' };
  return map[form] || form;
}
function viewCompare(params) {
  const companies = state.companies.companies;
  const a = (params.get('a') || 'AAPL').toUpperCase();
  const b = (params.get('b') || 'MSFT').toUpperCase();
  const metric = ['revenue', 'netIncome', 'operatingIncome'].includes(params.get('metric')) ? params.get('metric') : 'revenue';
  const label = { revenue: '营业收入', netIncome: '净利润', operatingIncome: '营业利润' }[metric];
  const opts = (sel) => companies.map((c) => `<option value="${esc(c.ticker)}" ${c.ticker === sel ? 'selected' : ''}>${esc(c.ticker)} · ${esc(c.name)}</option>`).join('');
  return `<div class="page-head"><div><div class="eyebrow">Company comparison</div><h1 class="page-title">公司对比与归一化</h1><p class="page-sub">选择两家公司和一个财务指标，把最早共同财年归一为 100，比较长期走势；同时列出原始值、同比与年复合增速（CAGR）。数值均来自 SEC 10-K XBRL 年报。</p></div><div class="page-head-right"><a class="btn" href="#/companies">← 返回公司列表</a></div></div>
  <div class="card" style="margin-bottom:14px"><div class="explore-tools" style="display:flex;flex-wrap:wrap;gap:10px;align-items:center">
    <label class="muted">公司 A <select id="compareA" class="select">${opts(a)}</select></label>
    <label class="muted">公司 B <select id="compareB" class="select">${opts(b)}</select></label>
    <label class="muted">指标 <select id="compareMetric" class="select"><option value="revenue" ${metric === 'revenue' ? 'selected' : ''}>营业收入</option><option value="netIncome" ${metric === 'netIncome' ? 'selected' : ''}>净利润</option><option value="operatingIncome" ${metric === 'operatingIncome' ? 'selected' : ''}>营业利润</option></select></label>
    <span class="tag muted">归一化：最早共同财年 = 100</span>
  </div></div>
  <div class="card"><div class="card-title"><span>${esc(a)} vs ${esc(b)} · ${esc(label)}（归一化）</span><span class="tag muted">index, first common FY = 100</span></div><div id="compareChart"></div></div>
  <div id="compareStats" class="grid grid-kpi" style="margin-top:14px"></div>
  <div id="compareTable" class="table-wrap" style="margin-top:14px"></div>
  <div class="notice" style="margin-top:12px"><strong>读法与边界：</strong>两家公司财年截止日可能不同，这里按财年结束年份对齐；归一化只比较增速形状，不代表同期股价或回报。金融类公司的营业利润口径可能不适用；所有数字以 SEC 原文为准，不构成投资建议。</div>`;
}
function bindCompare(params) {
  const draw = () => {
    const a = state.companies.companies.find((x) => x.ticker === ($('#compareA')?.value || 'AAPL').toUpperCase());
    const b = state.companies.companies.find((x) => x.ticker === ($('#compareB')?.value || 'MSFT').toUpperCase());
    const metric = $('#compareMetric')?.value || 'revenue';
    if (!a || !b) return;
    const mapA = new Map(a.annual.map((y) => [y.end.slice(0, 4), y[metric]]).filter(([, v]) => v != null));
    const mapB = new Map(b.annual.map((y) => [y.end.slice(0, 4), y[metric]]).filter(([, v]) => v != null));
    const years = [...new Set([...mapA.keys(), ...mapB.keys()])].sort();
    const common = years.filter((y) => mapA.has(y) && mapB.has(y));
    if (common.length < 2) { $('#compareChart').innerHTML = '<div class="muted">共同财年不足 2 年，无法归一化</div>'; $('#compareStats').innerHTML = ''; $('#compareTable').innerHTML = ''; return; }
    const base = common[0];
    const seriesA = common.map((y) => [y, mapA.get(y) / mapA.get(base) * 100]);
    const seriesB = common.map((y) => [y, mapB.get(y) / mapB.get(base) * 100]);
    $('#compareChart').innerHTML = multiLineChartSVG([{ name: a.ticker, points: seriesA }, { name: b.ticker, points: seriesB }], { type: 'line', showArea: false, yFormat: (v) => fmt(v, 0) });
    const cagr = (m, baseVal, lastVal) => { const n = common.length - 1; return n > 0 && baseVal > 0 && lastVal > 0 ? (Math.pow(lastVal / baseVal, 1 / n) - 1) * 100 : null; };
    const last = common[common.length - 1];
    const card = (c, m) => `<div class="card kpi"><div class="kpi-label">${esc(c.ticker)} · ${esc(c.name)}</div><div class="kpi-value">${esc(fmtBig(m.get(last)))}</div><div class="kpi-sub">FY${esc(last)} · 归一化 ${esc(fmt(m.get(last) / m.get(base) * 100, 1))} · CAGR ${cagr(m, m.get(base), m.get(last)) == null ? '—' : fmt(cagr(m, m.get(base), m.get(last)), 1) + '%'}</div></div>`;
    $('#compareStats').innerHTML = card(a, mapA) + card(b, mapB);
    const fmtRaw = (v) => v == null ? '—' : fmtBig(v);
    $('#compareTable').innerHTML = '<table class="data"><thead><tr><th>财年</th><th class="num">' + esc(a.ticker) + ' 原值</th><th class="num">' + esc(a.ticker) + ' 指数</th><th class="num">' + esc(b.ticker) + ' 原值</th><th class="num">' + esc(b.ticker) + ' 指数</th></tr></thead><tbody>' + common.map((y) => '<tr><td class="mono">FY' + esc(y) + '</td><td class="num">' + esc(fmtRaw(mapA.get(y))) + '</td><td class="num">' + esc(fmt(mapA.get(y) / mapA.get(base) * 100, 1)) + '</td><td class="num">' + esc(fmtRaw(mapB.get(y))) + '</td><td class="num">' + esc(fmt(mapB.get(y) / mapB.get(base) * 100, 1)) + '</td></tr>').join('') + '</tbody></table>';
  };
  const sync = () => { const q = new URLSearchParams({ a: $('#compareA').value, b: $('#compareB').value, metric: $('#compareMetric').value }); history.replaceState(null, '', '#/compare?' + q.toString()); draw(); };
  ['#compareA', '#compareB', '#compareMetric'].forEach((id) => $(id)?.addEventListener('change', sync));
  draw();
}

function viewCompany(ticker) {
  const c = state.companies.companies.find((x) => x.ticker === ticker);
  if (!c) return `<div class="page-head"><div><h1 class="page-title">未找到公司</h1><p class="page-sub">没有 ${esc(ticker)} 的数据。</p></div></div>`;
  const a = c.annual[0], p = c.annual[1];
  const margin = a?.netIncome != null && a?.revenue ? a.netIncome / a.revenue * 100 : null;
  const opMargin = a?.operatingIncome != null && a?.revenue ? a.operatingIncome / a.revenue * 100 : null;
  const growth = p?.revenue && a?.revenue ? (a.revenue / p.revenue - 1) * 100 : null;
  const watched = isWatched('companies', c.ticker);
  const filingsHTML = c.filings.slice(0, 6).map((f) => `<div class="filing-row"><span class="form-badge">${esc(f.form)}</span><span class="filing-desc">${esc(formLabel(f.form))}</span><span class="filing-date">${esc(f.filingDate)}</span><a class="link-ext" href="${esc(f.url)}" target="_blank" rel="noopener">↗</a></div>`).join('') || '<div class="muted">暂无申报索引</div>';
  const tableRows = c.annual.map((y) => {
    const nm = y.revenue ? y.netIncome / y.revenue * 100 : null;
    const om = y.revenue && y.operatingIncome != null ? y.operatingIncome / y.revenue * 100 : null;
    return `<tr><td class="mono">FY${esc(y.end.slice(0, 4))} <span class="muted">${esc(y.end)}</span></td>
      <td class="num">${esc(fmtBig(y.revenue))}</td><td class="num">${esc(fmtBig(y.operatingIncome))}</td><td class="num">${esc(fmtBig(y.netIncome))}</td>
      <td class="num">${nm == null ? '—' : `${fmt(nm, 1)}%`}</td><td class="num">${om == null ? '—' : `${fmt(om, 1)}%`}</td><td class="num">${y.epsDiluted == null ? '—' : fmt(y.epsDiluted, 2)}</td>
      <td class="num">${esc(fmtBig(y.ocf))}</td><td class="num">${esc(fmtBig(y.capex))}</td><td class="num">${esc(fmtBig(y.assets))}</td><td class="num">${esc(fmtBig(y.liabilities))}</td><td class="num">${esc(fmtBig(y.equity))}</td><td class="num">${esc(fmtBig(y.cash))}</td></tr>`;
  }).join('');
  const rowsAsc = [...c.annual].reverse().map((y) => ({ label: `FY${y.end.slice(0, 4)}`, revenue: y.revenue, netIncome: y.netIncome }));
  return `
    <a class="back-link" href="#/companies">← 返回公司列表</a>
    <div class="company-head">
      <div>
        <div class="company-title-row"><span class="ticker-badge">${esc(c.ticker)}</span><div><h1>${esc(c.name)}</h1><div class="company-sub">${esc(c.sic || '—')} · ${esc((c.exchanges || []).join(', ') || 'US listed')} · CIK ${esc(String(c.cik).padStart(10, '0'))} · <a class="link-ext" href="${esc(c.secUrl)}" target="_blank" rel="noopener">SEC EDGAR ↗</a></div></div></div>
      </div>
      <div class="page-head-right">
        <button class="btn star-btn ${watched ? 'on' : ''}" id="companyStar" type="button">${watched ? '★ 已加入观察' : '☆ 加入观察'}</button>
        <a class="btn btn-primary" href="#/valuation?ticker=${esc(c.ticker)}">用这家公司试算 DCF →</a>
      </div>
    </div>
    <div class="grid grid-kpi">
      <div class="card kpi"><div class="kpi-label">最新财年营收</div><div class="kpi-value">${esc(fmtBig(a?.revenue))}</div><div class="kpi-sub">FY${esc((a?.end || '').slice(0, 4))} · 同比 <span class="${trendClass(growth)}">${growth == null ? '—' : `${growth > 0 ? '+' : ''}${fmt(growth, 1)}%`}</span></div></div>
      <div class="card kpi"><div class="kpi-label">净利润</div><div class="kpi-value">${esc(fmtBig(a?.netIncome))}</div><div class="kpi-sub">净利率 ${margin == null ? '—' : `${fmt(margin, 1)}%`}</div></div>
      <div class="card kpi"><div class="kpi-label">营业利润率</div><div class="kpi-value">${opMargin == null ? '—' : `${fmt(opMargin, 1)}%`}</div><div class="kpi-sub">营业利润 ${esc(fmtBig(a?.operatingIncome))}</div></div>
      <div class="card kpi"><div class="kpi-label">稀释 EPS</div><div class="kpi-value">${a?.epsDiluted == null ? '—' : `$${fmt(a.epsDiluted, 2)}`}</div><div class="kpi-sub">加权稀释股数 ${esc(fmtShares(c.sharesOutstanding))}</div></div>
      <div class="card kpi"><div class="kpi-label">经营现金流</div><div class="kpi-value">${esc(fmtBig(a?.ocf))}</div><div class="kpi-sub">资本开支 ${esc(fmtBig(a?.capex))}</div></div>
      <div class="card kpi"><div class="kpi-label">股东权益</div><div class="kpi-value">${esc(fmtBig(a?.equity))}</div><div class="kpi-sub">现金 ${esc(fmtBig(a?.cash))} · 负债 ${esc(fmtBig(a?.liabilities))}</div></div>
    </div>
    <div class="two-col" style="margin-top:14px">
      <div class="card">
        <div class="card-title"><span>营收与净利润 · 最近 6 个财年</span><span class="tag muted">USD</span></div>
        <div id="companyChart"></div>
      </div>
      <div class="card">
        <div class="card-title"><span>最新申报</span><a class="more" href="${esc(c.secUrl)}" target="_blank" rel="noopener">SEC 全部申报 ↗</a></div>
        <div class="filing-list">${filingsHTML}</div>
      </div>
    </div>
    <div class="section-head"><h2>年度财务摘要</h2><span class="muted" style="font-size:11px">单位：美元 · 取自 10-K XBRL，未做拆股调整或重述调整</span></div>
    <div class="table-wrap"><table class="data"><thead><tr><th>财年</th><th class="num">营业收入</th><th class="num">营业利润</th><th class="num">净利润</th><th class="num">净利率</th><th class="num">营业利润率</th><th class="num">稀释EPS</th><th class="num">经营现金流</th><th class="num">资本开支</th><th class="num">总资产</th><th class="num">总负债</th><th class="num">股东权益</th><th class="num">现金</th></tr></thead><tbody>${tableRows}</tbody></table></div>
    <div class="notice" style="margin-top:12px"><strong>数据说明：</strong>营收按 <code>${esc(c.revenueTag || '—')}</code> 等 XBRL 标签从最近 10-K 年报提取；金融类公司（如银行）的营业利润/利润率可能不适用，显示为 —。所有数字以 SEC 原文为准。</div>`;
}
function bindCompany(ticker) {
  const c = state.companies.companies.find((x) => x.ticker === ticker);
  if (!c) return;
  const rowsAsc = [...c.annual].reverse().map((y) => ({ label: `FY${y.end.slice(0, 4)}`, revenue: y.revenue, netIncome: y.netIncome }));
  drawBarChart($('#companyChart'), rowsAsc, { height: 290 });
  const star = $('#companyStar');
  if (star) star.addEventListener('click', () => {
    toggleWatch('companies', ticker);
    const on = isWatched('companies', ticker);
    star.classList.toggle('on', on); star.textContent = on ? '★ 已加入观察' : '☆ 加入观察';
  });
}

/* ---------- valuation: DCF + bond ---------- */
function companyDefaults(ticker) {
  const base = { revenue: 10, growth: 8, terminal: 2.5, margin: 20, tax: 21, wacc: 9, netCash: 0, shares: 10, ticker: '' };
  if (!ticker) return base;
  const c = state.companies.companies.find((x) => x.ticker === ticker);
  if (!c) return base;
  const a = c.annual[0];
  const rev = (a.revenue || 0) / 1e9;
  const old = c.annual[Math.min(3, c.annual.length - 1)];
  let growth = 8;
  if (old?.revenue && a?.revenue && c.annual.length >= 3) {
    const oldIdx = Math.min(3, c.annual.length - 1);
    const yrs = Math.max(1, oldIdx);
    growth = (Math.pow(a.revenue / old.revenue, 1 / yrs) - 1) * 100;
    growth = Math.max(0, Math.min(20, growth));
  }
  const margin = a.operatingIncome && a.revenue ? (a.operatingIncome / a.revenue) * 100 : 22;
  return {
    ticker,
    revenue: rev || 10,
    growth: Math.round(growth * 10) / 10,
    terminal: 2.5,
    margin: Math.round(Math.max(5, Math.min(60, margin)) * 10) / 10,
    tax: 21,
    wacc: 9,
    netCash: (a.cash || 0) / 1e9,
    shares: c.sharesOutstanding ? c.sharesOutstanding / 1e8 : 10
  };
}
function readDCFInputs() {
  const num = (id, d) => { const v = parseFloat($(id)?.value); return Number.isFinite(v) ? v : d; };
  return {
    ticker: $('#dcfCompany')?.value || '',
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
  const cur = state.companies.companies.find((c) => c.ticker === inputs.ticker);
  result.innerHTML = `
    <div class="eyebrow">每股内在价值（教学测算）</div>
    <div class="big-result">$${fmt(out.perShare, 2)}</div>
    <div class="result-note">${cur ? `${esc(cur.ticker)} · ${esc(cur.name)} · 假设可编辑，不是目标价` : '自定义假设 · 不是目标价或投资建议'}</div>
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
function viewValuation(ticker, tab = 'dcf') {
  const companies = state.companies.companies;
  const sel = ticker || state.dcfInputs?.ticker || '';
  const d = state.dcfInputs && !ticker ? state.dcfInputs : companyDefaults(sel);
  const b = state.bondInputs;
  const tabs = `<div class="tool-tabs"><button type="button" data-vtab="dcf" class="${tab === 'dcf' ? 'active' : ''}">DCF 估值</button><button type="button" data-vtab="bond" class="${tab === 'bond' ? 'active' : ''}">债券计算器</button></div>`;
  if (tab === 'bond') {
    return `
      <div class="page-head"><div><div class="eyebrow">Fixed Income Toolkit</div><h1 class="page-title">估值工具</h1><p class="page-sub">债券定价、到期收益率、久期与凸性；纯浏览器计算，输入不离开本机。</p></div></div>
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
  const options = `<option value="">自定义假设（不选公司）</option>` + companies.map((c) => `<option value="${esc(c.ticker)}" ${c.ticker === sel ? 'selected' : ''}>${esc(c.ticker)} · ${esc(c.name)}</option>`).join('');
  return `
    <div class="page-head"><div><div class="eyebrow">Valuation Workbench</div><h1 class="page-title">估值工具</h1><p class="page-sub">用公司最新 10-K 的营收、利润率、现金与股数作为起点，调整增长、利润率、折现率等假设，查看隐含每股价值与敏感性。纯浏览器计算，所有结果仅供学习。</p></div></div>
    ${tabs}
    <div class="two-col">
      <div class="card">
        <div class="card-title"><span>DCF 假设</span><span class="tag muted">5 年现金流 + 终值</span></div>
        <div class="field" style="margin-bottom:10px"><label>带入公司数据 <small>来自 SEC 10-K</small></label><select class="input" id="dcfCompany">${options}</select></div>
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
        <div class="notice" style="margin-top:12px"><strong>简化假设：</strong>自由现金流 = 营业收入 × 营业利润率 × (1 − 税率)；未单独建模资本开支、折旧与营运资本变化；净现金默认取最新财年现金，可手动调整；<strong>不是投资建议或目标价</strong>。</div>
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
    const ticker = $('#dcfCompany')?.value || '';
    location.hash = `#/valuation?tab=${t}${ticker ? `&ticker=${encodeURIComponent(ticker)}` : ''}`;
  }));
  if (tab === 'bond') {
    ['bondFace', 'bondCoupon', 'bondYears', 'bondYtm', 'bondFreq'].forEach((id) => $('#' + id)?.addEventListener('input', updateBond));
    updateBond();
    return;
  }
  const sel = $('#dcfCompany');
  if (sel) sel.addEventListener('change', () => {
    const t = sel.value;
    state.dcfInputs = companyDefaults(t);
    const d = state.dcfInputs;
    if (!t) { state.dcfInputs = null; }
    $('#dcfRevenue').value = d.revenue; $('#dcfGrowth').value = d.growth; $('#dcfMargin').value = d.margin; $('#dcfTax').value = d.tax; $('#dcfWacc').value = d.wacc; $('#dcfTerminal').value = d.terminal; $('#dcfNetCash').value = d.netCash; $('#dcfShares').value = d.shares;
    if (t) history.replaceState(null, '', `#/valuation?ticker=${encodeURIComponent(t)}`);
    updateDCF();
  });
  ['dcfRevenue', 'dcfGrowth', 'dcfMargin', 'dcfTax', 'dcfWacc', 'dcfTerminal', 'dcfNetCash', 'dcfShares'].forEach((id) => $('#' + id)?.addEventListener('input', updateDCF));
  updateDCF();
}

/* ---------- portfolio lab ---------- */
const ASSETS = [
  { key: 'nasdaq', name: '纳斯达克综合指数', indId: 'nasdaq-composite', seriesKey: 'nasdaq', color: 'var(--accent)' },
  { key: 'brent', name: '布伦特原油现货', indId: 'crude-oil', seriesKey: 'brent', color: 'var(--gold)' },
  { key: 'usdcny', name: '美元兑人民币', indId: 'usdcny', seriesKey: 'usdcny', color: 'var(--down)' },
  { key: 'usdjpy', name: '美元兑日元', indId: 'usdjpy', seriesKey: 'usdjpy', color: 'var(--chart-series-4, #8a5fa6)' }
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
        <h1 class="page-title">组合实验室</h1>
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
        <div class="card"><div class="card-title"><span>组合累计净值（基期 = 100）</span><span class="tag muted">近 3 年 · 日频</span></div><div class="chart-box" id="portfolioChart"><div class="chart-tip"></div></div></div>
        <div class="card"><div class="card-title"><span>日收益率相关性矩阵</span><span class="tag muted">近 3 年</span></div><div class="table-wrap" style="border:0"><table class="data heat" id="corrTable"></table></div></div>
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
      <div class="page-head-right"><span class="pill pill-data">${inds.length} 个数据集</span></div>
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
        <div class="card-title"><span id="exploreTitle">${esc(current.titleZh)}</span><span class="tag muted">${esc(groupLabel(current.group))} · ${esc(current.frequency || '')}</span></div>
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
    <div class="explore-actions"><button type="button" class="btn btn-sm" id="exploreOpenDetail">查看完整指标页 →</button><a class="btn btn-sm" href="${esc(ind.sourceUrl || '#')}" target="_blank" rel="noopener">原始来源 ↗</a></div>`;
  $('#exploreOpenDetail')?.addEventListener('click', () => openIndicator(ind.id));
  const title = $('#exploreTitle');
  if (title) title.textContent = ind.titleZh;
}
function rerenderExplore() {
  const view = $('#view');
  view.innerHTML = viewExplore();
  bindGlobalOpeners(view);
  bindExplore();
  renderWatch();
}
function setExploreDataset(id) {
  state.explore.datasetId = id;
  state.explore.range = 'ALL';
  state.explore.selectedSeries = null;
  syncExploreUrl();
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
  $$('#explorePresets [data-epreset]').forEach((b) => b.addEventListener('click', () => {
    const preset = EXPLORE_PRESETS.find((item) => item.key === b.dataset.epreset);
    if (!preset) return;
    state.explore.datasetId = preset.datasetId;
    state.explore.range = preset.range;
    state.explore.palette = preset.palette;
    state.explore.chartType = preset.chartType;
    state.explore.selectedSeries = null;
    syncExploreUrl(); rerenderExplore();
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

function viewSources() {
  const rows = state.macro.indicators.map((ind) => {
    const st = seriesStats(ind);
    return `<tr><td>${esc(ind.titleZh)}</td><td>${esc(groupLabel(ind.group))}</td><td>${esc(ind.frequency || '')}</td><td>${esc(ind.unitZh || '')}</td><td class="num">${esc(fmtVal(st.latest?.[1]))}</td><td class="mono">${esc(st.latest?.[0] || '')}</td><td><a class="link-ext" href="${esc(ind.sourceUrl || '#')}" target="_blank" rel="noopener">${esc(ind.sourceZh || '来源')} ↗</a></td></tr>`;
  }).join('');
  return `
    <div class="page-head"><div><div class="eyebrow">Data & Provenance</div><h1 class="page-title">数据与来源</h1><p class="page-sub">每个数字都能追溯来源、日期和口径。实验版使用两类公开数据：51invest 数据观象台合并快照（${state.macro.indicators.length} 项指标：2026-12-22 宏观金融 29 项 + 2026-12-29 世界银行 WDI 人口/环境/日常生活 11 项）与 SEC EDGAR（12 家美股公司 10-K/XBRL 与申报索引）。</p></div></div>
    <div class="grid grid-2">
      <div class="card"><div class="card-title"><span>① 宏观指标快照</span><span class="tag muted">read-only copy</span></div>
        <div class="detail-meta" style="grid-template-columns:repeat(2,1fr);margin-top:0"><div><span>快照 ID</span><b>${esc(state.macro.snapshotId)}</b></div><div><span>抓取时间</span><b>${esc((state.macro.retrievedAt || '').slice(0, 10))}</b></div><div><span>指标数</span><b>${state.macro.indicators.length} 项</b></div><div><span>来源</span><b>51invest 观象台 · CC BY 4.0</b></div></div>
        <p class="muted" style="font-size:12px;margin:10px 0 0">指标来自 FRED（含美国财政部、BLS、CBOE 等原始发布方）、腾讯财经公开日 K 接口、世界银行 WDI（CC BY 4.0）等，逐项许可见下表及原始来源页。非商业展示；原始序列版权归各自发布方。</p>
      </div>
      <div class="card"><div class="card-title"><span>② 公司财报</span><span class="tag muted">SEC EDGAR</span></div>
        <div class="detail-meta" style="grid-template-columns:repeat(2,1fr);margin-top:0"><div><span>数据源</span><b>data.sec.gov API</b></div><div><span>抓取日期</span><b>${esc((state.companies.builtAt || '').slice(0, 10))}</b></div><div><span>公司数</span><b>${state.companies.companies.length} 家</b></div><div><span>财年跨度</span><b>最近 6 个财年</b></div></div>
        <p class="muted" style="font-size:12px;margin:10px 0 0">${esc(state.companies.note)}</p>
      </div>
    </div>
    <div class="notice" style="margin-top:12px"><strong>实验版边界：</strong>不接入实时行情、券商账户或交易；不构成任何投资建议。本页不提供数据下载 API，仅作产品形态验证。</div>
    <div class="section-head"><h2>宏观指标来源清单</h2><span class="muted" style="font-size:11px">共 ${state.macro.indicators.length} 项</span></div>
    <div class="table-wrap"><table class="data"><thead><tr><th>指标</th><th>分组</th><th>频率</th><th>单位</th><th class="num">最新值</th><th>最新日期</th><th>来源</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}
function viewAbout() {
  return `
    <div class="page-head"><div><div class="eyebrow">About this lab</div><h1 class="page-title">关于实验版</h1></div></div>
    <div class="two-col">
      <div class="card">
        <div class="card-title"><span>我们在试什么</span></div>
        <p style="font-size:13px;color:var(--secondary);margin-top:0">这是一个不接入 51invest 主站的独立原型，用来验证“网页版研究终端”的产品形态：宏观仪表盘 + 美股公司财报 + 估值/债券/组合工具，全部静态生成、无后端、无运行时 AI。</p>
        <p style="font-size:13px;color:var(--secondary)">它可以帮助判断：用户是否需要在文章之外动手查数据、做测算；哪些模块值得进入正式站；以及官方免费数据（FRED/World Bank 快照 + SEC EDGAR）能支撑到什么程度。</p>
        <div class="pill-row"><span class="pill">静态站点</span><span class="pill">无登录</span><span class="pill">无实时行情</span><span class="pill">无交易</span><span class="pill">无运行时 AI</span></div>
      </div>
      <div class="card">
        <div class="card-title"><span>边界与声明</span></div>
        <ul style="font-size:12.5px;color:var(--secondary);padding-left:18px;margin:0">
          <li style="margin-bottom:6px">所有估值计算器（DCF、债券、组合）都是基于假设的教学测算，<strong>不是投资建议、不是目标价、不是收益预测</strong>。</li>
          <li style="margin-bottom:6px">宏观与主题数据为观象台合并快照（最新 ${state.macro.snapshotId}，含 2026-12-22 与 2026-12-29 两期）；公司财报由 SEC EDGAR 公开数据整理，可能存在标签口径差异，请以 SEC 原文为准。</li>
          <li style="margin-bottom:6px">本页已设置 noindex/nofollow 与 robots 禁止抓取，未从 51invest 主站链接；仅用于小范围测试。</li>
          <li>正式版本若推进，将在 51invest 既有设计规范、法务与来源台账体系内重建，并逐项补齐数据许可与审核记录。</li>
        </ul>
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
function renderRoute() {
  if (!state.macro || !state.companies) return;
  const { path, params } = parseRoute();
  const view = $('#view');
  let html = '', after = null;
  let navKey = path.split('/')[1] || 'overview';
  if (path === '/overview') { html = viewOverview(); after = bindOverview; }
  else if (path === '/explore') {
    const ds = params.get('dataset');
    if (ds) { state.explore.datasetId = ds; state.explore.selectedSeries = null; }
    const rg = params.get('range'); if (rg) state.explore.range = rg;
    const pl = params.get('palette'); if (pl) state.explore.palette = pl;
    const tp = params.get('type'); if (tp) state.explore.chartType = tp;
    if (params.has('series')) state.explore.selectedSeries = params.get('series').split(',').filter(Boolean);
    html = viewExplore(); after = bindExplore; navKey = 'explore';
  }
  else if (path === '/macro') { html = viewMacro(); after = bindMacro; }
  else if (path === '/companies') { html = viewCompanies(); after = bindCompanies; }
  else if (path === '/compare') { html = viewCompare(params); after = () => bindCompare(params); navKey = 'companies'; }
  else if (path.startsWith('/company/')) { const t = decodeURIComponent(path.slice('/company/'.length)).toUpperCase(); html = viewCompany(t); after = () => bindCompany(t); navKey = 'companies'; }
  else if (path === '/valuation') { const tab = params.get('tab') === 'bond' ? 'bond' : 'dcf'; const ticker = params.get('ticker') || ''; html = viewValuation(ticker, tab); after = () => bindValuation(tab); navKey = 'valuation'; }
  else if (path === '/portfolio') { html = renderPortfolioView(); after = bindPortfolio; navKey = 'portfolio'; }
  else if (path === '/sources') { html = viewSources(); }
  else if (path === '/about') { html = viewAbout(); }
  else { location.hash = '#/overview'; return; }
  view.innerHTML = html;
  $$('#mainNav a').forEach((a) => a.classList.toggle('active', a.dataset.nav === navKey));
  bindGlobalOpeners(view);
  if (after) after();
  renderWatch();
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

/* ---------- command palette ---------- */
function buildPaletteIndex() {
  const items = [];
  for (const ind of state.macro.indicators) items.push({ kind: '指标', label: ind.titleZh, sub: `${ind.frequency || ''} · ${ind.unitZh || ''}`, action: () => { closeModals(); openIndicator(ind.id); } });
  for (const c of state.companies.companies) items.push({ kind: '公司', label: `${c.ticker} · ${c.name}`, sub: c.sic || '', action: () => { closeModals(); location.hash = `#/company/${c.ticker}`; } });
  items.push({ kind: '工具', label: '数据画板', sub: '交互选数据出图', action: () => { closeModals(); location.hash = '#/explore'; } });
  items.push({ kind: '工具', label: 'DCF 估值计算器', sub: '估值', action: () => { closeModals(); location.hash = '#/valuation'; } });
  items.push({ kind: '工具', label: '债券计算器', sub: '固定收益', action: () => { closeModals(); location.hash = '#/valuation?tab=bond'; } });
  items.push({ kind: '工具', label: '组合风险实验室', sub: 'Portfolio', action: () => { closeModals(); location.hash = '#/portfolio'; } });
  items.push({ kind: '工具', label: '公司对比与归一化', sub: 'Compare', action: () => { closeModals(); location.hash = '#/compare'; } });
  items.push({ kind: '页面', label: '数据与来源', sub: 'Provenance', action: () => { closeModals(); location.hash = '#/sources'; } });
  return items;
}
function openPalette() {
  const modal = $('#paletteModal');
  modal.hidden = false; document.body.style.overflow = 'hidden';
  const input = $('#paletteInput'); input.value = ''; input.focus();
  renderPalette('');
}
function renderPalette(q) {
  const ql = q.trim().toLowerCase();
  const results = state.paletteItems.filter((it) => !ql || `${it.label} ${it.sub} ${it.kind}`.toLowerCase().includes(ql)).slice(0, 40);
  state.paletteResults = results;
  state.paletteIndex = Math.max(0, Math.min(state.paletteIndex, results.length - 1));
  const box = $('#paletteResults');
  box.innerHTML = results.length ? results.map((it, i) => `<div class="palette-item ${i === state.paletteIndex ? 'active' : ''}" data-pi="${i}"><span>${esc(it.label)}</span><span class="kind">${esc(it.kind)} · ${esc(it.sub)}</span></div>`).join('') : '<div class="palette-empty">没有匹配项</div>';
  $$('.palette-item', box).forEach((el) => el.addEventListener('click', () => results[Number(el.dataset.pi)].action()));
}
function initPalette() {
  state.paletteItems = buildPaletteIndex();
  $('#searchTrigger').addEventListener('click', openPalette);
  const input = $('#paletteInput');
  input.addEventListener('input', () => { state.paletteIndex = 0; renderPalette(input.value); });
  input.addEventListener('keydown', (ev) => {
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
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'k') { ev.preventDefault(); openPalette(); return; }
    if (ev.key === 'Escape') closeModals();
  });
  $$('.modal-backdrop').forEach((bd) => bd.addEventListener('click', (ev) => { if (ev.target === bd) closeModals(); }));
  $$('[data-close-modal]').forEach((b) => b.addEventListener('click', closeModals));
  // click on the top-level view: open indicator / star handlers are bound in renderRoute; watchlist indicator buttons handled in renderWatch
}

async function boot() {
  try {
    const [macro, companies] = await Promise.all([
      fetch('data/macro.json').then((r) => { if (!r.ok) throw new Error(`macro ${r.status}`); return r.json(); }),
      fetch('data/companies.json').then((r) => { if (!r.ok) throw new Error(`companies ${r.status}`); return r.json(); })
    ]);
    state.macro = macro; state.companies = companies;
    const pill = $('#snapshotPill');
    if (pill) { pill.textContent = `快照 ${macro.snapshotId} · SEC ${String(companies.builtAt || '').slice(0, 10)}`; }
    initTheme();
    initGlobalEvents();
    initPalette();
    renderRoute();
  } catch (e) {
    console.error(e);
    $('#view').innerHTML = `<div class="notice" style="margin-top:40px">数据加载失败：${esc(e.message)}。请通过本地 HTTP 服务或线上站点打开本页。</div>`;
  }
}
boot();