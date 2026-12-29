// Fetch a compact US-listed company financial dataset from SEC EDGAR (data.sec.gov).
// Free, no API key; SEC fair access: declared User-Agent + <= 10 requests/second.
// Usage: node scripts/fetch-sec.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const UA = '51invest Terminal Lab terminal-lab@51invest.com';
const TICKERS = ['AAPL', 'MSFT', 'NVDA', 'GOOGL', 'AMZN', 'META', 'TSLA', 'JPM', 'CVX', 'JNJ', 'KO', 'WMT', 'XOM', 'PG', 'HD', 'V', 'MA', 'UNH', 'LLY', 'AVGO', 'ORCL', 'CRM', 'ADBE', 'NFLX', 'PEP', 'COST', 'MCD', 'NKE', 'DIS', 'BA'];
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function getJson(url) {
  const res = await fetch(url, { headers: { 'User-Agent': UA, 'Accept-Encoding': 'gzip, deflate', Accept: 'application/json' } });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res.json();
}

const days = (a, b) => Math.round((new Date(b) - new Date(a)) / 86400000);

function dedupeByEnd(rows) {
  const best = new Map();
  for (const row of rows) {
    const prev = best.get(row.end);
    if (!prev || (row.filed || '') > (prev.filed || '')) best.set(row.end, row);
  }
  return [...best.values()].sort((a, b) => b.end.localeCompare(a.end));
}

const facts = (data, tag) => {
  const t = data?.facts?.['us-gaap']?.[tag] || data?.facts?.dei?.[tag];
  if (!t?.units) return [];
  return Object.entries(t.units).flatMap(([unit, rows]) => rows.map((r) => ({ ...r, unit })));
};

function annualFlow(data, tags, max = 7) {
  for (const tag of Array.isArray(tags) ? tags : [tags]) {
    const rows = facts(data, tag).filter((r) => /^10-K/.test(r.form || '') && r.fp === 'FY' && r.start && r.end && days(r.start, r.end) >= 300 && days(r.start, r.end) <= 400);
    if (rows.length) {
      return dedupeByEnd(rows).slice(0, max).map((r) => ({ end: r.end, val: r.val, tag }));
    }
  }
  return [];
}

function annualFlowMerged(data, tags, max = 7) {
  const merged = new Map();
  for (const tag of tags) {
    const rows = facts(data, tag).filter((r) => /^10-K/.test(r.form || '') && r.fp === 'FY' && r.start && r.end && days(r.start, r.end) >= 300 && days(r.start, r.end) <= 400);
    for (const r of dedupeByEnd(rows)) {
      if (!merged.has(r.end)) merged.set(r.end, { end: r.end, val: r.val, tag });
    }
  }
  return [...merged.values()].sort((a, b) => b.end.localeCompare(a.end)).slice(0, max);
}

function annualInstant(data, tags, max = 7) {
  for (const tag of Array.isArray(tags) ? tags : [tags]) {
    const rows = facts(data, tag).filter((r) => /^10-K/.test(r.form || '') && !r.start && r.end && r.fp === 'FY');
    if (rows.length) return dedupeByEnd(rows).slice(0, max).map((r) => ({ end: r.end, val: r.val, tag }));
  }
  return [];
}

function latestInstant(data, tags) {
  const rows = annualInstant(data, tags, 3);
  return rows[0]?.val ?? null;
}

function buildSeries(flowRows, theMap = {}) {
  // attach flow metrics to a unified annual table keyed by fiscal end date
  if (!theMap.rows) theMap.rows = new Map();
  for (const r of flowRows) {
    if (!theMap.rows.has(r.end)) theMap.rows.set(r.end, { end: r.end });
    theMap.rows.get(r.end)[theMap.k] = r.val;
  }
}

async function main() {
  const tickersData = await getJson('https://www.sec.gov/files/company_tickers.json');
  const byTicker = new Map();
  for (const v of Object.values(tickersData)) byTicker.set(String(v.ticker).toUpperCase().replace('.', '-'), v);

  const companies = [];
  for (const ticker of TICKERS) {
    const info = byTicker.get(ticker) || byTicker.get(ticker.replace('-', '.'));
    if (!info) { console.warn('ticker not found', ticker); continue; }
    const cik = String(info.cik_str).padStart(10, '0');
    try {
      const subs = await getJson(`https://data.sec.gov/submissions/CIK${cik}.json`);
      await sleep(180);
      const cf = await getJson(`https://data.sec.gov/api/xbrl/companyfacts/CIK${cik}.json`);
      await sleep(180);

      const rows = new Map();
      const put = (key, list) => { for (const r of list) { if (!rows.has(r.end)) rows.set(r.end, { end: r.end }); rows.get(r.end)[key] = r.val; } };
      const revenue = annualFlowMerged(cf, ['RevenueFromContractWithCustomerExcludingAssessedTax', 'Revenues', 'SalesRevenueNet', 'RevenueFromContractWithCustomerIncludingAssessedTax']);
      put('revenue', revenue);
      const opInc = annualFlow(cf, ['OperatingIncomeLoss']);
      put('operatingIncome', opInc);
      put('netIncome', annualFlow(cf, ['NetIncomeLoss']));
      put('epsDiluted', annualFlow(cf, ['EarningsPerShareDiluted', 'EarningsPerShareBasicAndDiluted']));
      put('ocf', annualFlow(cf, ['NetCashProvidedByUsedInOperatingActivities']));
      put('capex', annualFlow(cf, ['PaymentsToAcquirePropertyPlantAndEquipment']));
      put('assets', annualInstant(cf, ['Assets']));
      put('liabilities', annualInstant(cf, ['Liabilities']));
      put('equity', annualInstant(cf, ['StockholdersEquity']));
      put('cash', annualInstant(cf, ['CashAndCashEquivalentsAtCarryingValue']));

      const annual = [...rows.values()]
        .filter((r) => r.revenue != null || r.netIncome != null || r.assets != null)
        .sort((a, b) => b.end.localeCompare(a.end))
        .slice(0, 6);

      const shares = annualFlow(cf, ['WeightedAverageNumberOfDilutedSharesOutstanding'])[0]?.val
        ?? latestInstant(cf, ['EntityCommonStockSharesOutstanding', 'CommonStockSharesOutstanding']);
      const recent = subs.filings?.recent || {};
      const filings = [];
      for (let i = 0; i < (recent.form?.length || 0); i++) {
        if (!/^(10-K|10-Q|8-K|DEF 14A|20-F|S-1)/.test(recent.form[i])) continue;
        const acc = (recent.accessionNumber?.[i] || '').replace(/-/g, '');
        const doc = recent.primaryDocument?.[i] || '';
        filings.push({
          form: recent.form[i],
          filingDate: recent.filingDate?.[i] || '',
          reportDate: recent.reportDate?.[i] || '',
          description: recent.primaryDocDescription?.[i] || '',
          url: doc ? `https://www.sec.gov/Archives/edgar/data/${Number(cik)}/${acc}/${doc}` : `https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=${cik}`
        });
        if (filings.length >= 10) break;
      }

      companies.push({
        ticker: ticker === 'GOOGL' ? 'GOOGL' : ticker,
        cik: Number(cik),
        name: subs.name,
        sic: subs.sicDescription || '',
        description: subs.description || '',
        exchanges: subs.exchanges || [],
        fiscalYearEnd: subs.fiscalYearEnd || '',
        sharesOutstanding: shares,
        annual,
        filings,
        secUrl: `https://www.sec.gov/edgar/browse/?CIK=${Number(cik)}`,
        dataSource: 'SEC EDGAR submissions + XBRL companyfacts (data.sec.gov)',
        revenueTag: revenue[0]?.tag || null
      });
      console.log(`fetched ${ticker} ${subs.name} years=${annual.length} rev=${annual[0]?.revenue ?? 'n/a'} tag=${revenue[0]?.tag ?? 'n/a'}`);
    } catch (e) {
      console.error('FAILED', ticker, e.message);
    }
  }

  const out = {
    builtAt: new Date().toISOString(),
    source: 'SEC EDGAR (data.sec.gov) — public filings and XBRL facts',
    userAgent: UA,
    note: 'Annual figures are selected from 10-K XBRL facts (FY, ~300–400 day duration). Figures are as reported, not adjusted for stock splits or restatements; see SEC filings for authoritative values.',
    companies
  };
  fs.mkdirSync(path.join(root, 'data'), { recursive: true });
  fs.writeFileSync(path.join(root, 'data', 'companies.json'), JSON.stringify(out));
  console.log(`companies.json: ${companies.length} companies, ${(JSON.stringify(out).length / 1024).toFixed(0)} KB`);
}

main().catch((e) => { console.error(e); process.exit(1); });


