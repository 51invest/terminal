# 51invest Terminal Lab (private test)

Standalone experimental prototype for a 51invest "Research Terminal": data studio (interactive chart builder), macro dashboard, SEC EDGAR company facts, DCF / bond calculators and a portfolio risk lab. **Not linked from 51invest.com; noindex + robots disallow; not investment advice.**

## Files

- `index.html`, `styles.css`, `app.js` — static single-page app, no runtime dependency or build step.
- `data/macro.json` — merged copy of the 51invest observatory snapshots (2026-12-22: 29 macro/financial indicators + 2026-12-29: 31 World Bank WDI population/society/environment/everyday-life/health/education/agriculture indicators; 60 total, 702 KB).
- `data/companies.json` — compact SEC EDGAR dataset (12 US companies, 10-K XBRL facts + recent filings), fetched 2026-12-29.
- `scripts/build-macro.mjs` — rebuild `data/macro.json` by merging all observatory snapshots by indicator id.
- `scripts/fetch-sec.mjs` — rebuild `data/companies.json` from `data.sec.gov` (User-Agent declares the lab; <= 10 req/s with 180 ms delay between calls).
- `scripts/smoke.mjs` — Playwright smoke test for all pages (including the data studio).

## Feature highlights (2026-12-29)

- **数据画板 2.0 / Data Studio (`#/explore`)**: pick any of 60 datasets, time range（ALL / 30Y / 20Y / 10Y / 5Y）, color palette (vivid/ocean/sunset/forest) and chart type（line / area / bar）；toggle individual country series with chips（at least one kept）；six one-click presets（人口转变 / 能源转型 / 数字连接 / 日常生活 / 美国通胀 / 全球健康）；state is mirrored into the URL hash（`#/explore?dataset=…&range=…&palette=…&type=…&series=…`）so links are shareable；export the visible range as CSV or copy the share link；shows latest value, date, observations, method, limits and source link.
- **Multi-series annual charts**: World Bank datasets compare World / China / India / US / EU in 4–5 colors; 60 datasets across market/real/global + population/society/health/education/environment/daily-life groups.
- **Colorful cards & palette**: 14-color chart palette in both dark and light themes; cards carry per-dataset accent colors.
- **Merged snapshots**: old 2026-12-22 series keep their own snapshot id; new 2026-12-29 WDI series are appended without relabeling old data.

## Local preview

```powershell
cd C:\Users\chenhua\Desktop\51invest\core\.scratch\terminal
python -m http.server 4173
# open http://localhost:4173/
```

## Test deployment

- Repository: `51invest/terminal` (public repo required for GitHub Pages on the free plan; unlisted, noindex/robots-disallow, no analytics, no links from main site).
- URL: `https://terminal.51invest.com/` (custom domain via GitHub Pages; Cloudflare wildcard DNS already points `*.51invest.com` to GitHub Pages).
- Data caveats: macro/theme values are static snapshots (2026-12-22 + 2026-12-29, merged by indicator id); SEC annual figures are selected from 10-K XBRL facts with the company's primary revenue tag, not split-adjusted or restated. See the in-app "数据与来源" page.
