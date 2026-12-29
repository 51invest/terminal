# 51invest Terminal Lab (private test)

Standalone experimental prototype for a 51invest "Research Terminal": macro dashboard, SEC EDGAR company facts, DCF / bond calculators and a portfolio risk lab. **Not linked from 51invest.com; noindex + robots disallow; not investment advice.**

## Files

- `index.html`, `styles.css`, `app.js` — static single-page app, no runtime dependency or build step.
- `data/macro.json` — normalized copy of the 51invest economic-data-observatory snapshot (2026-12-22, 29 indicators).
- `data/companies.json` — compact SEC EDGAR dataset (12 US companies, 10-K XBRL facts + recent filings), fetched 2026-12-29.
- `scripts/build-macro.mjs` — rebuild `data/macro.json` from the observatory snapshot.
- `scripts/fetch-sec.mjs` — rebuild `data/companies.json` from `data.sec.gov` (User-Agent declares the lab; <= 10 req/s with 180 ms delay between calls).

## Local preview

```powershell
cd C:\Users\chenhua\Desktop\51invest\core\.scratch\terminal-test
python -m http.server 4173
# open http://localhost:4173/
```

## Test deployment

- Repository: `51invest/terminal-test` (public repo required for GitHub Pages on the free plan; unlisted, noindex/robots-disallow, no analytics, no links from main site).
- URL: `https://terminal-test.51invest.com/` (custom domain via GitHub Pages; Cloudflare wildcard DNS already points `*.51invest.com` to GitHub Pages).
- Data caveats: macro values are a static 2026-12-22 snapshot; SEC annual figures are selected from 10-K XBRL facts with the company's primary revenue tag, not split-adjusted or restated. See the in-app "数据与来源" page.
