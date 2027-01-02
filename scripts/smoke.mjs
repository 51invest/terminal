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
assert.equal(catalog.count, 1755, 'catalog count');
assert.equal(catalog.files.length, 28, 'catalog shard count');
const manifest = await fetch(base + 'data/catalog-manifest.json').then((r) => r.json());
assert.equal(manifest.count, 1755, 'manifest count');
assert.ok(manifest.files.every((f) => f.bytes <= 800 * 1024), 'all shards <= 800KB');
assert.ok(fs.statSync(path.join(process.cwd(), 'data', 'catalog.json')).size <= 600 * 1024, 'catalog <= 600KB');
const curiosityIndex = await fetch(base + 'data/curiosity-index.json').then((r) => r.json());
assert.equal(curiosityIndex.count, 421, 'curiosity count 421 (R114)');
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
// R85: terminal-style overview prompt works locally
await page.waitForSelector('#termCommandForm');
await page.fill('#termCommandInput', 'status');
await page.press('#termCommandInput', 'Enter');
await page.waitForSelector('#termOutput:not([hidden])');
const termStatusOut = await page.locator('#termOutput').innerText();
assert.ok(termStatusOut.includes('snapshot') && termStatusOut.includes('1755 indicators'), 'inline terminal status command works');
await page.fill('#termCommandInput', 'ls');
await page.press('#termCommandInput', 'Enter');
const termLsOut = await page.locator('#termOutput').innerText();
assert.ok(termLsOut.includes('overview') && termLsOut.includes('portfolio'), 'inline terminal ls command works');
await page.screenshot({ path: path.join(out, '01-overview-dark.png'), fullPage: true });

await page.locator('.ticker-strip .ticker').first().click();
await page.waitForSelector('#indicatorModal:not([hidden])');
console.log('modal title', await page.locator('#indTitle').innerText());
await page.screenshot({ path: path.join(out, '02-indicator-modal.png') });
await page.locator('#indicatorModal [data-close-modal]').click();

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

// R82 / Wave D1-D2: command bar, shortcuts, shareable URL state
await page.goto(base + '#/overview', { waitUntil: 'networkidle' });
await page.waitForSelector('.ticker-strip .ticker');
await page.keyboard.press('/');
await page.waitForSelector('#paletteModal:not([hidden])');
assert.equal(await page.locator('#commandTrigger').count(), 1, 'command trigger exists');
await page.locator('#paletteInput').fill('/dataset imf-weo-inflation');
await page.keyboard.press('Enter');
await page.waitForFunction(() => document.querySelector('#exploreTitle')?.textContent?.includes('IMF WEO'));
console.log('command dataset hash', await page.evaluate(() => location.hash), 'title', await page.locator('#exploreTitle').innerText());
assert.ok((await page.evaluate(() => location.hash)).includes('dataset=imf-weo-inflation'), 'command /dataset navigates');
const cmdHistory = await page.evaluate(() => JSON.parse(localStorage.getItem('tw-cmd-history') || '[]'));
assert.ok(Array.isArray(cmdHistory) && cmdHistory.includes('/dataset imf-weo-inflation'), 'command history persisted locally');
assert.equal(await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('tw-cmd-history')).length), 1, 'command history only local localStorage');
await page.goto(base + '#/overview', { waitUntil: 'networkidle' });
await page.waitForSelector('.ticker-strip .ticker');
await page.keyboard.press('?');
await page.waitForSelector('#shortcutsModal:not([hidden])');
assert.ok((await page.locator('#shortcutsModal').innerText()).includes('/room'), 'shortcuts modal lists /room');
await page.keyboard.press('Escape');
assert.ok(await page.locator('#shortcutsModal').isHidden(), 'shortcuts modal closes with Escape');
await page.keyboard.press('/');
await page.waitForSelector('#paletteModal:not([hidden])');
await page.locator('#paletteInput').fill('/room debt-growth-mirror');
await page.keyboard.press('Enter');
await page.waitForSelector('.room-chart svg');
assert.equal(await page.evaluate(() => location.hash), '#/room/debt-growth-mirror', 'command /room navigates');
assert.ok((await page.locator('.room-chart svg').count()) >= 3, 'new IMF WEO room details render');
await page.keyboard.press('/');
await page.waitForSelector('#paletteModal:not([hidden])');
await page.locator('#paletteInput').fill('/source imf');
await page.keyboard.press('Enter');
await page.waitForSelector('#sourceSearch');
const sourceFiltered = await page.locator('table.data tbody tr').count();
console.log('command source filtered rows', sourceFiltered, 'hash', await page.evaluate(() => location.hash));
assert.ok(sourceFiltered > 0 && sourceFiltered < 1755, 'command /source filters rows');
await page.keyboard.press('/');
await page.waitForSelector('#paletteModal:not([hidden])');
await page.locator('#paletteInput').fill('/compare 通胀');
await page.keyboard.press('Enter');
await page.waitForSelector('#compareSearch');
assert.equal(await page.locator('#compareSearch').inputValue(), '通胀', 'command /compare pre-fills query');
console.log('command compare hash', await page.evaluate(() => location.hash), 'rows', await page.locator('#compareOptions .topic-option').count());
assert.ok((await page.evaluate(() => location.hash)).includes('q='), 'command /compare writes q to hash');
await page.goto(base + '#/pairing?q=inflation&cat=economy&ids=imf-weo-inflation,oecd-cpi-yoy', { waitUntil: 'networkidle' });
await page.waitForSelector('#compareSearch');
assert.equal(await page.locator('#compareSearch').inputValue(), 'inflation', 'shared pairing query restored');
assert.equal(await page.locator('#compareSelected .compare-tray-item').count(), 2, 'shared pairing ids restored');
assert.equal(await page.locator('#compareShare').count(), 1, 'pairing share button');
await page.goto(base + '#/world?group=economy&freq=annual&q=inflation', { waitUntil: 'networkidle' });
await page.waitForSelector('#worldSearch');
assert.equal(await page.locator('#worldSearch').inputValue(), 'inflation', 'shared world query restored');
assert.equal(await page.locator('#worldFreqSel').inputValue(), 'annual', 'shared world frequency restored');
assert.equal(await page.locator('#worldShare').count(), 1, 'world share button');
await page.goto(base + '#/rooms?q=debt', { waitUntil: 'networkidle' });
await page.waitForSelector('#roomsSearch');
assert.equal(await page.locator('#roomsSearch').inputValue(), 'debt', 'shared rooms query restored');
assert.ok((await page.locator('.room-card').count()) < 80, 'rooms filter works');
assert.equal(await page.locator('#roomsShare').count(), 1, 'rooms share button');

await page.goto(base + '#/explore', { waitUntil: 'networkidle' });
await page.waitForSelector('#exploreChart svg');
console.log('explore title', await page.locator('#exploreTitle').innerText(), 'legend', await page.locator('#exploreChart .chart-legend span').count(), 'options', await page.locator('#exploreDataset option').count());
assert.equal(await page.locator('#exploreDataset option').count(), 1755, 'explore options');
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
await page.waitForSelector('#portfolioDecomp');
await page.waitForSelector('#portfolioXray');
console.log('portfolio stats', await page.locator('#portfolioStats .kpi-value').allInnerTexts());
const portfolioText = await page.locator('#view').innerText();
assert.ok(portfolioText.includes('配置分解') && portfolioText.includes('按资产类别'), 'portfolio decomposition rendered');
assert.ok(portfolioText.includes('TTWROR') && portfolioText.includes('IRR'), 'TTWROR vs IRR explained');
assert.ok(portfolioText.includes('基准对比') && portfolioText.includes('等权基准'), 'benchmark comparison rendered');
assert.ok(portfolioText.includes('X-ray 风险检查'), 'risk X-ray concept rendered');
assert.ok(portfolioText.includes('不是个性化投资建议') || portfolioText.includes('非建议'), 'educational-only disclaimer present');
await page.screenshot({ path: path.join(out, '08-portfolio.png'), fullPage: true });

await page.goto(base + '#/sources', { waitUntil: 'networkidle' });
await page.waitForSelector('table.data tbody tr');
const sourceRows = await page.locator('table.data tbody tr').count();
console.log('source rows', sourceRows);
assert.equal(sourceRows, 1755, 'source rows');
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

// visual rooms: 80 rooms, detail SVG and duel SVG
await page.goto(base + '#/rooms', { waitUntil: 'networkidle' });
await page.waitForSelector('.room-card');
const roomCount = await page.locator('.room-card').count();
console.log('rooms', roomCount);
assert.equal(roomCount, 80, 'rooms count');
await page.screenshot({ path: path.join(out, '12-rooms.png'), fullPage: true });
await page.goto(base + '#/room/100-person-earth', { waitUntil: 'networkidle' });
await page.waitForSelector('.room-chart svg');
const roomSvgs = await page.locator('.room-chart svg').count();
console.log('room detail svgs', roomSvgs);
assert.ok(roomSvgs >= 6, 'room detail svg');
await page.screenshot({ path: path.join(out, '13-room-100-person-earth.png'), fullPage: true });
await page.goto(base + '#/room/global-food-prices', { waitUntil: 'networkidle' });
await page.waitForSelector('.room-chart svg');
assert.ok((await page.locator('.room-chart svg').count()) >= 3, 'R108 food room svg');
await page.goto(base + '#/room/crisis-attention', { waitUntil: 'networkidle' });
await page.waitForSelector('.room-chart svg');
assert.ok((await page.locator('.room-chart svg').count()) >= 5, 'R108 attention room svg');
await page.goto(base + '#/room/bank-failures-century', { waitUntil: 'networkidle' });
await page.waitForSelector('.room-chart svg');
assert.ok((await page.locator('.room-chart svg').count()) >= 2, 'R109 bank failures room svg');
await page.goto(base + '#/room/five-faces-of-development', { waitUntil: 'networkidle' });
await page.waitForSelector('.room-chart svg');
assert.ok((await page.locator('.room-chart svg').count()) >= 5, 'R109 five faces room svg');
for (const [slug, minSvg, label] of [['sovereign-debt-anatomy', 7, 'R110 sovereign debt room svg'], ['climate-thermometers', 4, 'R110 climate room svg'], ['consumption-carbon-bill', 4, 'R110 consumption carbon room svg'], ['exporter-dynamics', 3, 'R110 exporter dynamics room svg'], ['remittance-price-receiving', 2, 'R110 remittance cost room svg'], ['sea-ice-satellite', 4, 'R114 sea ice room svg'], ['treasury-average-rates', 2, 'R114 Treasury rates room svg'], ['pwt-growth-accounting', 5, 'R114 PWT room svg']]) {
  await page.goto(base + '#/room/' + slug, { waitUntil: 'networkidle' });
  await page.waitForSelector('.room-chart svg');
  assert.ok((await page.locator('.room-chart svg').count()) >= minSvg, label);
}
await page.goto(base + '#/duel', { waitUntil: 'networkidle' });
await page.waitForSelector('.room-chart svg');
const duelSvgs = await page.locator('.room-chart svg').count();
console.log('duel svgs', duelSvgs);
assert.ok(duelSvgs >= 3, 'duel svg');
assert.equal(macroFetch.length, 0, 'no full macro.json downloaded anywhere in smoke');

// R101–R104: freshness panel, snapshot link, workspace tabs, indicator deep link, prefs, about
await page.goto(base + '#/sources', { waitUntil: 'networkidle' });
await page.waitForSelector('#freshnessCard');
const freshText = await page.locator('#freshnessCard').innerText();
assert.ok(freshText.includes('数据有多新') && freshText.includes('122 源') && freshText.includes('2026-12-22') && freshText.includes('本地手动批次'), 'freshness card rendered');
const pillInfo = await page.evaluate(() => { const el = document.querySelector('#snapshotPill'); return { tag: el.tagName, href: el.getAttribute('href'), text: el.textContent }; });
assert.equal(pillInfo.tag, 'A', 'snapshot pill is a link');
assert.equal(pillInfo.href, '#/sources', 'snapshot pill points to data & sources');
assert.ok(pillInfo.text.includes('非实时'), 'snapshot pill says not live');
await page.goto(base + '#/overview', { waitUntil: 'networkidle' });
await page.waitForSelector('.ticker-strip .ticker');
await page.evaluate(() => localStorage.removeItem('tw-tabs'));
await page.reload({ waitUntil: 'networkidle' });
await page.waitForSelector('.ticker-strip .ticker');
await page.click('#pinCurrent');
await page.waitForSelector('.term-tab');
await page.goto(base + '#/i/us-10y', { waitUntil: 'networkidle' });
await page.waitForSelector('#indDetailChart svg');
assert.ok((await page.locator('#indTitle').innerText()).includes('美国 10 年期国债收益率'), 'indicator deep link renders');
assert.ok((await page.title()).includes('美国 10 年期国债收益率') && (await page.title()).includes('巫妖终端'), 'document title follows indicator');
await page.keyboard.press('/');
await page.waitForSelector('#paletteModal:not([hidden])');
await page.locator('#paletteInput').fill('/pin');
await page.keyboard.press('Enter');
await page.waitForFunction(() => document.querySelectorAll('.term-tab').length === 2);
assert.equal(await page.locator('.term-tab').count(), 2, 'two tabs pinned');
await page.reload({ waitUntil: 'networkidle' });
await page.waitForSelector('.term-tab');
assert.equal(await page.locator('.term-tab').count(), 2, 'tabs persist after reload');
await page.screenshot({ path: path.join(out, '15-indicator-page.png'), fullPage: true });
await page.goto(base + '#/about', { waitUntil: 'networkidle' });
const aboutText = await page.locator('#view').innerText();
assert.ok(aboutText.includes('关于巫妖终端') && aboutText.includes('2027-01-02') && !aboutText.includes('2026-12-31'), 'about page refreshed');
await page.goto(base + '#/explore?dataset=us-10y&range=5Y&palette=ocean&type=bar', { waitUntil: 'networkidle' });
await page.waitForSelector('#exploreChart svg');
const prefsSaved = await page.evaluate(() => JSON.parse(localStorage.getItem('tw-prefs') || '{}'));
assert.equal(prefsSaved.explorePalette, 'ocean', 'explore palette saved to prefs');
assert.equal(prefsSaved.exploreRange, '5Y', 'explore range saved to prefs');
await page.keyboard.press('/');
await page.waitForSelector('#paletteModal:not([hidden])');
await page.locator('#paletteInput').fill('/reset prefs');
await page.keyboard.press('Enter');
await page.waitForFunction(() => location.hash === '#/overview');
assert.equal(await page.evaluate(() => localStorage.getItem('tw-prefs')), null, 'prefs reset');

// light theme overview
await page.goto(base + '#/overview', { waitUntil: 'networkidle' });
await page.locator('#themeToggle').click();
await page.waitForTimeout(300);
await page.screenshot({ path: path.join(out, '10-overview-light.png'), fullPage: true });

// mobile view
const m = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
await m.goto(base + '#/overview', { waitUntil: 'networkidle' });
await m.waitForSelector('.ticker-strip .ticker');
const mobileWidth = await m.evaluate(() => ({ scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth }));
console.log('mobile overview width', mobileWidth);
assert.ok(mobileWidth.scrollWidth <= mobileWidth.innerWidth + 1, 'mobile overview has no horizontal overflow');
await m.screenshot({ path: path.join(out, '11-overview-mobile.png'), fullPage: true });

console.log('ERRORS:', errors.length ? errors : 'none');
await browser.close();
assert.equal(errors.length, 0, 'console/page errors');






