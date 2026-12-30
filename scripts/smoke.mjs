import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';

const out = path.join(process.cwd(), 'shots');
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
const base = 'http://127.0.0.1:4173/';
const dataReqs = [];
page.on('request', (r) => { const u = r.url(); if (u.includes('/data/')) dataReqs.push(u.replace(/^.*\/data\//, '').split('?')[0]); });

// catalog + lazy shards contract (no full macro.json on first load)
const catalog = await fetch(base + 'data/catalog.json').then((r) => { assert.equal(r.status, 200); return r.json(); });
assert.equal(catalog.count, 1552, 'catalog count');
assert.equal(catalog.files.length, 21, 'catalog shard count');
const manifest = await fetch(base + 'data/catalog-manifest.json').then((r) => r.json());
assert.equal(manifest.count, 1552, 'manifest count');
assert.ok(manifest.files.every((f) => f.bytes <= 800 * 1024), 'all shards <= 800KB');
assert.ok(fs.statSync(path.join(process.cwd(), 'data', 'catalog.json')).size <= 600 * 1024, 'catalog <= 600KB');
console.log('catalog', catalog.count, 'shards', catalog.files.length, 'maxShardKB', Math.max(...manifest.files.map((f) => Math.round(f.bytes / 1024))));
const macroFetch = [];
page.on('request', (r) => { if (r.url().includes('macro.json')) macroFetch.push(r.url()); });

await page.goto(base + '#/overview', { waitUntil: 'networkidle' });
await page.waitForSelector('.ticker-strip .ticker');
const readyMs = await page.evaluate(() => window.__terminalReadyMs);
console.log('overview tickers', await page.locator('.ticker-strip .ticker').count(), 'ind cards', await page.locator('.ind-card').count(), 'readyMs', readyMs, 'firstData', [...new Set(dataReqs)]);
assert.ok(readyMs < 1500, `first screen interactive ${readyMs}ms < 1500ms`);
assert.equal(macroFetch.length, 0, 'no full macro.json downloaded on first load');
assert.ok(dataReqs.includes('catalog.json'), 'catalog.json requested');
assert.ok(dataReqs.some((x) => x.startsWith('series/')), 'series shard requested on demand');
await page.screenshot({ path: path.join(out, '01-overview-dark.png'), fullPage: true });

await page.locator('.ticker-strip .ticker').first().click();
await page.waitForSelector('#indicatorModal:not([hidden])');
console.log('modal title', await page.locator('#indTitle').innerText());
await page.screenshot({ path: path.join(out, '02-indicator-modal.png') });
await page.locator('[data-close-modal]').click();

await page.goto(base + '#/macro', { waitUntil: 'networkidle' });
await page.waitForSelector('#macroGrid .ind-card');
console.log('macro cards', await page.locator('#macroGrid .ind-card').count());
await page.locator('#macroChips .chip').nth(2).click();
console.log('macro real cards', await page.locator('#macroGrid .ind-card').count());
await page.screenshot({ path: path.join(out, '03-macro.png'), fullPage: true });

await page.goto(base + '#/world', { waitUntil: 'networkidle' });
await page.waitForSelector('#worldGrid .card');
const worldCards = await page.locator('#worldGrid .card').count();
console.log('world cards', worldCards);
assert.ok(worldCards >= 48, 'world cards loaded');
await page.screenshot({ path: path.join(out, '03a-world.png'), fullPage: true });

await page.goto(base + '#/pairing', { waitUntil: 'networkidle' });
await page.waitForSelector('#compareOut svg');
console.log('pairing svg', await page.locator('#compareOut svg').count());
await page.screenshot({ path: path.join(out, '03aa-pairing.png'), fullPage: true });

await page.goto(base + '#/explore', { waitUntil: 'networkidle' });
await page.waitForSelector('#exploreChart svg');
console.log('explore title', await page.locator('#exploreTitle').innerText(), 'legend', await page.locator('#exploreChart .chart-legend span').count(), 'options', await page.locator('#exploreDataset option').count());
assert.equal(await page.locator('#exploreDataset option').count(), 1552, 'explore options');
await page.locator('[data-epalette="ocean"]').click();
await page.locator('#exploreDataset').selectOption('co2-per-capita');
await page.waitForSelector('#exploreChart svg');
console.log('explore co2 title', await page.locator('#exploreTitle').innerText(), 'legend', await page.locator('#exploreChart .chart-legend span').count());
await page.locator('#exploreTypes [data-etype="bar"]').click();
await page.waitForSelector('#exploreChart svg rect');
const seriesBefore = await page.locator('#exploreChart .chart-legend span').count();
await page.locator('#exploreSeries [data-skey="usa"]').click();
const seriesAfter = await page.locator('#exploreChart .chart-legend span').count();
const exploreHash = await page.evaluate(() => location.hash);
console.log('explore bar series', seriesBefore, '->', seriesAfter, '| hash', exploreHash);
await page.locator('#explorePresets [data-epreset="energy"]').click();
await page.waitForSelector('#exploreChart svg');
console.log('explore preset title', await page.locator('#exploreTitle').innerText());
await page.screenshot({ path: path.join(out, '03b-explore.png'), fullPage: true });

await page.goto(base + '#/valuation', { waitUntil: 'networkidle' });
await page.waitForSelector('#dcfResult .big-result');
const v1 = await page.locator('#dcfResult .big-result').innerText();
await page.locator('#dcfGrowth').fill('12');
const v2 = await page.locator('#dcfResult .big-result').innerText();
console.log('DCF custom value', v1, '-> after growth 12%', v2, 'changed', v1 !== v2, 'company select exists', await page.locator('#dcfCompany').count());
await page.screenshot({ path: path.join(out, '06-valuation-dcf.png'), fullPage: true });

await page.goto(base + '#/companies', { waitUntil: 'networkidle' });
console.log('removed companies route fallback hash', await page.evaluate(() => location.hash), 'nav companies', await page.locator('#mainNav [data-nav="companies"]').count());
await page.goto(base + '#/compare', { waitUntil: 'networkidle' });
console.log('removed compare route fallback hash', await page.evaluate(() => location.hash));

await page.goto(base + '#/valuation?tab=bond', { waitUntil: 'networkidle' });
await page.waitForSelector('#bondResult .big-result');
console.log('bond price', await page.locator('#bondResult .big-result').innerText(), 'stats', await page.locator('#bondResult .result-split b').allInnerTexts());
await page.screenshot({ path: path.join(out, '07-valuation-bond.png'), fullPage: true });

await page.goto(base + '#/portfolio', { waitUntil: 'networkidle' });
await page.waitForSelector('#portfolioStats .kpi-value');
console.log('portfolio stats', await page.locator('#portfolioStats .kpi-value').allInnerTexts());
await page.screenshot({ path: path.join(out, '08-portfolio.png'), fullPage: true });

await page.goto(base + '#/sources', { waitUntil: 'networkidle' });
await page.waitForSelector('table.data tbody tr');
const sourceRows = await page.locator('table.data tbody tr').count();
console.log('source rows', sourceRows);
assert.equal(sourceRows, 1552, 'source rows');
await page.screenshot({ path: path.join(out, '09-sources.png'), fullPage: true });

// curiosity atlas: compact index + 24-card lazy chunks + research notes, no full curiosities/macro dump
await page.goto(base + '#/overview', { waitUntil: 'networkidle' });
dataReqs.length = 0;
await page.goto(base + '#/curiosities', { waitUntil: 'networkidle' });
await page.waitForSelector('#curiosityGrid .card');
const curCount0 = await page.locator('#curiosityGrid .card').count();
const noteCount = await page.locator('#curiosityGrid details.curiosity-note').count();
const curReqs = [...new Set(dataReqs)];
console.log('curiosities first batch', curCount0, 'notes', noteCount, 'dataReqs', curReqs);
assert.equal(curCount0, 24, 'curiosity first batch 24');
assert.ok(noteCount >= 24, 'research notes rendered');
assert.ok(!curReqs.includes('curiosities.json'), 'no full curiosities.json on curiosity page');
assert.ok(curReqs.includes('curiosity-index.json'), 'curiosity index requested');
assert.ok(curReqs.some((x) => x.startsWith('curiosity-cards/')), 'curiosity cards chunk requested');
assert.ok(curReqs.filter((x) => x.startsWith('series/')).length < manifest.files.length, 'curiosity first batch loads only needed series shards');
await page.locator('#curiosityMore').click();
await page.waitForFunction(() => document.querySelectorAll('#curiosityGrid .card').length >= 48);
console.log('curiosities after more', await page.locator('#curiosityGrid .card').count());
assert.ok(await page.locator('#curiosityGrid .card').count() >= 48, 'curiosity load more');
await page.screenshot({ path: path.join(out, '14-curiosities.png'), fullPage: true });

// visual rooms: 31 rooms, detail SVG and duel SVG
await page.goto(base + '#/rooms', { waitUntil: 'networkidle' });
await page.waitForSelector('.room-card');
const roomCount = await page.locator('.room-card').count();
console.log('rooms', roomCount);
assert.equal(roomCount, 31, 'rooms count');
await page.screenshot({ path: path.join(out, '12-rooms.png'), fullPage: true });
await page.goto(base + '#/room/100-person-earth', { waitUntil: 'networkidle' });
await page.waitForSelector('.room-chart svg');
const roomSvgs = await page.locator('.room-chart svg').count();
console.log('room detail svgs', roomSvgs);
assert.ok(roomSvgs >= 6, 'room detail svg');
await page.screenshot({ path: path.join(out, '13-room-100-person-earth.png'), fullPage: true });
await page.goto(base + '#/duel', { waitUntil: 'networkidle' });
await page.waitForSelector('.room-chart svg');
const duelSvgs = await page.locator('.room-chart svg').count();
console.log('duel svgs', duelSvgs);
assert.ok(duelSvgs >= 3, 'duel svg');
assert.equal(macroFetch.length, 0, 'no full macro.json downloaded anywhere in smoke');

// light theme overview
await page.goto(base + '#/overview', { waitUntil: 'networkidle' });
await page.locator('#themeToggle').click();
await page.waitForTimeout(300);
await page.screenshot({ path: path.join(out, '10-overview-light.png'), fullPage: true });

// mobile view
const m = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
await m.goto(base + '#/overview', { waitUntil: 'networkidle' });
await m.waitForSelector('.ticker-strip .ticker');
await m.screenshot({ path: path.join(out, '11-overview-mobile.png'), fullPage: true });

console.log('ERRORS:', errors.length ? errors : 'none');
await browser.close();
assert.equal(errors.length, 0, 'console/page errors');





