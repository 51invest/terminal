# 51invest Terminal Lab (private test)

Standalone experimental prototype for a 51invest "Data Curiosity Terminal": data studio (interactive chart builder), macro + everyday-life dashboard, DCF educational calculator, bond calculator and portfolio risk lab. **Not linked from 51invest.com; noindex + robots disallow; not investment advice.**

## Files

- `index.html`, `styles.css`, `app.js` — static single-page app, no runtime dependency or build step.
- `data/catalog.json` — compact first-screen catalog (1,544 indicators metadata + sparkline + precomputed 1Y change, 554,783 bytes; source dictionary deduplicated). Boot loads only this file.
- `data/series/*.json` — 21 lazy shards (max 708 KB each) fetched on demand when a view/indicator needs full series; `data/macro.json` (9,878 KB) remains only as the build-time merge and compatibility copy.
- `data/rooms.json` — 31 precomputed visual theme rooms shared with the charts site (`#/rooms`, `#/room/<slug>`, `#/duel`).
- `data/curiosity-index.json` + `data/curiosity-cards/part-*.json` — 347 curiosity pairs split into 15 × 24-card chunks with the matching research note attached; `#/curiosities` loads only the index and the first 24 cards (plus only the series shards those pairs need), supports grade filter/search and progressive "显示更多", and shows research note details (hypothesis, alignment, rolling windows, conclusion, counterexamples, reproducibility) inline.
- `scripts/build-macro.mjs` / `scripts/build-catalog.mjs` / `scripts/build-curiosity-shards.mjs` — rebuild `macro.json`, catalog + series shards, and curiosity index + card chunks from observatory snapshots.
- `scripts/smoke.mjs` — Playwright smoke test with catalog/shard/spec assertions (catalog 1544, 21 shards, ≤600KB/≤800KB, no macro.json on boot, first screen <1.5s, rooms 31, room/duel SVG, explore/modal/portfolio).

## Feature highlights (2026-12-29 R62)

- **数据画板 2.0 / Data Studio (`#/explore`)**: pick any of 1,544 datasets, time range（ALL / 30Y / 20Y / 10Y / 5Y）, color palette (vivid/ocean/sunset/forest) and chart type（line / area / bar）；toggle individual country series with chips（at least one kept）；one-click presets；state is mirrored into the URL hash；export CSV or copy share link；shows latest value, date, observations, method, limits and source link.
- **Multi-series charts**: World Bank datasets compare World / China / India / US / EU in 4–5 colors; 1,544 datasets across market/real/global + population/society/health/education/environment/daily-life groups.
- **奇异图室 / Visual Rooms (`#/rooms`, `#/room/<slug>`, `#/duel`)**: 31 theme rooms with precomputed SVG gallery cards shared with charts: 百人地球、国家轨迹星图、数据星图、经济回声壁、世界山脊、地球日历、四象限世界观、时间螺旋、冠军更替赛、国家对决卡、世界调色盘、反例博物馆、数据织锦、断点雷达、三元世界、时间胶囊、招聘体温计、高频脉搏、高温与雨城、债务山、工时与储蓄的世纪、储蓄过山车、2100 人潮、正规与非正规、两百年的收入赛跑、幸福与收入、体重与议会、世界咽喉要道、注意力温度计、英国房价脉搏、气候与粮仓。
- **No company data**: the former 30-company SEC module and company comparison view were removed in R62; the lab focuses only on macro, everyday-life, resource/environment and curiosity data.
- **Colorful cards & palette**: 14-color chart palette in both dark and light themes; cards carry per-dataset accent colors.
- **Merged snapshots**: old 2026-12-22 series keep their own snapshot id; new 2026-12-29 WDI series are appended without relabeling old data.

- **主题图集**：`#/world` 世界切片（1,535 项指标按 12 个主题 + 7 个领域 + 频率 + 搜索筛选，48 项/页加载更多，多国 SVG 走势图卡）；`#/pairing` 多主题对比（分类 + 搜索多选主题，最多 10 项同图归一化叠加；5 组 6 项主题组合一键带入）；`#/curiosities` 奇趣图集（347 组）；`#/rooms` 中文主题奇异图室；所有对照均以 SVG 图卡/走势图呈现，无表格对比。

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







