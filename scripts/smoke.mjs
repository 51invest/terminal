import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const out = path.join(process.cwd(), 'shots');
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
const base = 'http://127.0.0.1:4173/';

await page.goto(base + '#/overview', { waitUntil: 'networkidle' });
await page.waitForSelector('.ticker-strip .ticker');
console.log('overview tickers', await page.locator('.ticker-strip .ticker').count(), 'ind cards', await page.locator('.ind-card').count());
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

await page.goto(base + '#/explore', { waitUntil: 'networkidle' });
await page.waitForSelector('#exploreChart svg');
console.log('explore title', await page.locator('#exploreTitle').innerText(), 'legend', await page.locator('#exploreChart .chart-legend span').count(), 'options', await page.locator('#exploreDataset option').count());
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

await page.goto(base + '#/companies', { waitUntil: 'networkidle' });
await page.waitForSelector('#companyGrid .company-card');
console.log('company cards', await page.locator('#companyGrid .company-card').count());
await page.screenshot({ path: path.join(out, '04-companies.png'), fullPage: true });
await page.goto(base + '#/company/AAPL', { waitUntil: 'networkidle' });
await page.waitForSelector('#companyChart svg');
console.log('AAPL title', await page.locator('.company-title-row h1').innerText());
console.log('AAPL kpis', await page.locator('.kpi-value').allInnerTexts());
await page.screenshot({ path: path.join(out, '05-company-aapl.png'), fullPage: true });

await page.goto(base + '#/compare?a=AAPL&b=MSFT&metric=revenue', { waitUntil: 'networkidle' });
await page.waitForSelector('#compareChart svg');
console.log('compare title', await page.locator('.card-title').first().innerText(), 'rows', await page.locator('#compareTable tbody tr').count(), 'index base', await page.locator('#compareTable tbody tr').first().locator('td').nth(2).innerText());
await page.selectOption('#compareMetric', 'netIncome');
await page.waitForTimeout(200);
console.log('compare metric', await page.locator('#compareMetric').inputValue(), 'hash', await page.evaluate(() => location.hash));
await page.screenshot({ path: path.join(out, '05b-compare.png'), fullPage: true });

await page.goto(base + '#/valuation?ticker=AAPL', { waitUntil: 'networkidle' });
await page.waitForSelector('#dcfResult .big-result');
const v1 = await page.locator('#dcfResult .big-result').innerText();
await page.locator('#dcfGrowth').fill('12');
const v2 = await page.locator('#dcfResult .big-result').innerText();
console.log('DCF AAPL value', v1, '-> after growth 12%', v2, 'changed', v1 !== v2);
console.log('DCF select', await page.locator('#dcfCompany').inputValue());
await page.screenshot({ path: path.join(out, '06-valuation-dcf.png'), fullPage: true });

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
console.log('source rows', await page.locator('table.data tbody tr').count());
await page.screenshot({ path: path.join(out, '09-sources.png'), fullPage: true });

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