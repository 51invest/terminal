# 51invest Terminal Lab (private test)

Standalone experimental prototype for a 51invest "Data Curiosity Terminal": data studio (interactive chart builder), macro + everyday-life dashboard, DCF educational calculator, bond calculator and portfolio risk lab. **Not linked from 51invest.com; noindex + robots disallow; not investment advice.**

## Files

- `index.html`, `styles.css`, `app.js` — static single-page app, no runtime dependency or build step.
- `data/macro.json` — merged copy of the 51invest observatory snapshots (2026-12-22: 29 macro/financial indicators + 2026-12-29: 794 original indicators incl. WDI/OWID/BLS/Eurostat and multi-source; **823 total**, ~4.6 MB).
- `scripts/build-macro.mjs` — rebuild `data/macro.json` by merging all observatory snapshots by indicator id.
- `scripts/smoke.mjs` — Playwright smoke test for all pages (including the data studio).

## Feature highlights (2026-12-29 R62)

- **数据画板 2.0 / Data Studio (`#/explore`)**: pick any of 823 datasets, time range（ALL / 30Y / 20Y / 10Y / 5Y）, color palette (vivid/ocean/sunset/forest) and chart type（line / area / bar）；toggle individual country series with chips（at least one kept）；one-click presets（人口转变 / 能源转型 / 数字连接 / 日常生活 / 美国通胀 / 全球健康）；state is mirrored into the URL hash so links are shareable；export the visible range as CSV or copy the share link；shows latest value, date, observations, method, limits and source link.
- **Multi-series annual charts**: World Bank datasets compare World / China / India / US / EU in 4–5 colors; 823 datasets across market/real/global + population/society/health/education/environment/daily-life groups.
- **No company data**: the former 30-company SEC module and company comparison view were removed in R62; the lab focuses only on macro, everyday-life, resource/environment and curiosity data.
- **Colorful cards & palette**: 14-color chart palette in both dark and light themes; cards carry per-dataset accent colors.
- **Merged snapshots**: old 2026-12-22 series keep their own snapshot id; new 2026-12-29 WDI series are appended without relabeling old data.

- **主题图集**：`#/world` 世界切片（823 项指标按 12 个主题 + 7 个领域 + 频率 + 搜索筛选，48 项/页加载更多，多国 SVG 走势图卡）；`#/pairing` 多主题对比（分类 + 搜索多选主题，最多 10 项同图归一化叠加；5 组 6 项主题组合一键带入）；`#/curiosities` 奇趣图集（148 组）；所有对照均以 SVG 图卡/走势图呈现，无表格对比。

## Local preview

```powershell
cd C:\Users\chenhua\Desktop\51invest\core\.scratch\terminal
python -m http.server 4173
# open http://localhost:4173/
```

## Test deployment

- Repository: `51invest/terminal` (public repo required for GitHub Pages on the free plan; unlisted, noindex/robots-disallow, no analytics, no links from main site).
- URL: `https://terminal.51invest.com/` (custom domain via GitHub Pages; Cloudflare wildcard DNS already points `*.51invest.com` to GitHub Pages).
- Data caveats: macro/theme values are static snapshots (2026-12-22 + 2026-12-29, merged by indicator id). See the in-app "数据与来源" page.
