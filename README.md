# 巫妖终端 Wuyao Terminal（公开测试版）

51invest 的公开测试版研究台：**纯静态、零运行时依赖、无登录、无后端、无运行时 AI** 的单页应用（原生 JS + hash 路由），与九个 51invest 站点共用同一批快照、来源台账与设计系统。

- 线上地址：https://terminal.51invest.com/ （GitHub Pages + 自定义域名 HTTPS；仓库 `51invest/terminal`；`core/` 只保留本地，永不上传）
- 定位：宏观周期、世界切片、奇趣对照与教育性测算；**快照制、非实时行情、不构成投资建议**
- 双语：中文默认 / English（`tw-lang`），明暗双主题（`tw-theme`），红涨绿跌 / 绿涨红跌

## 数据底座（2027-01-02 快照，R113/R114 口径）

| 项 | 数值 |
| --- | --- |
| 快照 | `2027-01-02`（6 期本地手动批次合并：2026-12-22 29 项 / 2026-12-29 +1,483 项 / 2026-12-30 +68 项 / 2026-12-31 +79 项 / 2027-01-01 +65 项 / 2027-01-02 +112 项；R113 59 项 + R114 53 项，累计 1,755） |
| 规模 | 122 个已清权来源 · 1,755 项指标 · 8,095 条系列 · 632,503 个数据点 |
| 频率分布 | 日度 28 · 周度 10 · 月度 179 · 季度 39 · 年度 1,499 |
| 最新观测日 | 最早 2009 · 中位 2025 · 最晚 2026-12-31（不含预测年份） |
| 首屏目录 | `data/catalog.json`（schema `terminal-catalog/v4`，590,805 bytes，≤600,000 bytes 上限；sparkline 7 点） |
| 懒加载分片 | `data/series/*.json` 共 28 个，最大 705 KB（≤800 KB 上限） |
| 其他 | `data/rooms.json` 80 个图室；`data/curiosity-index.json` + `data/curiosity-cards/part-*.json` 421 组奇趣（18 个分片） |

> 口径说明：新鲜度统计只做日期字符串比较与计数，不改任何数值；Terminal 的 `freshness` 与 charts 站 `/method/`、`/ledger/` 及 `sourceLedger.generated.json` 来自同一套原始快照计算，数字一致。

## 目录

- `index.html`、`styles.css`、`app.js` — 单页应用本体（无构建步骤；静态资源以 `?v=20270102a` / 数据 `20270102a` 版本串刷新缓存）
- `data/` — 构建产物（`macro.json` 仅作构建合并与兼容副本，首屏不加载）
- `scripts/build-macro.mjs` — 合并 `content/economic-data-observatory/data/snapshots/*` 六期快照 → `data/macro.json`（含 `freshness` 块）
- `scripts/build-catalog.mjs` — 生成 `data/catalog.json`、`data/series/*.json` 与分片清单；`freshness` 直接复用 macro 口径
- `scripts/build-curiosity-shards.mjs` — 生成奇趣索引与卡片分片
- `scripts/serve-static.mjs` — 本地静态服务器（测试用）
- `scripts/smoke.mjs` — Playwright 冒烟测试（catalog/分片/首屏 <1.5s/不加载 macro/图室/数据画板/多标签/指标深链/本地偏好等）
- `README.md` — 本文件

## 功能亮点

### R113/R114（2027-01-02）

- **数据底座**：R113 新增 NOAA GML、CBO、ND-GAIN、FHFA HPI 与 OECD/Eurostat/ILOSTAT/FAOSTAT/UN SDG 扩展，共 59 项；R114 新增 Climate Watch、NSIDC Sea Ice Index v4 与 Treasury/Fed/FRED/BEA/World Bank GEM/AMECO/PWT/BIS/OWID 扩展，共 53 项；累计 **122 源 / 1,755 指标 / 8,095 系列 / 632,503 点**。
- **内容化**：图室 62→**80**（新增 18 个图室 / 62 张图卡）；奇趣 402→**421**（研究笔记 421；同期 260 / 描述性 136 / 领先迹象 25）；关系图 1,755 指标（同源 9,712 / 同主题 10,524 / 同频对比 10,367，无孤立指标）。
- **Terminal 可见**：`#/sources` 新鲜度显示 122 源 / 1,755 项 / 日度 28 / 周度 10 / 月度 179 / 季度 39 / 年度 1,499；`2027-01-02` 时间线本期更新 112 / 累计 1,755；catalog 1,755 项 / 590,805 bytes / 28 分片（最大 705 KB）；rooms 80、curiosities 421（18 分片）；资源与数据版本串 `20270102a`。

### R101–R104（2027-01-01）

- **数据有多新（`#/sources`）**：快照日 / 抓取时间 / 122 源 / 1,755 指标 / 频率分布 / 最新观测日范围 / 六期快照时间线；文案明确“快照制、非实时、本地手动批次更新”。顶栏 `#snapshotPill` 改为链接到 `#/sources` 并写“非实时”。各数据视图页头统一 `as-of` 徽标（`快照 2027-01-02 · 非实时`）；`#/about` 改为动态生成不再写死日期。
- **工作区多标签（`#wsBar` / `tw-tabs`）**：顶栏「＋ 固定」（`#pinCurrent`）或 `/pin` 把当前视图钉成标签；标签可切换、关闭，最多 8 个，刷新后仍在；移动端横向滚动。标签条只在有标签时显示，无标签时给一行提示。
- **指标整页深链 `#/i/<id>`（兼容 `#/indicator/<id>`）**：1,755 项指标各有可分享 URL 与独立标题；整页含图表、时间区间按钮、统计、口径/怎么读/局限/许可、同来源指标 chips、`复制链接`、`导出 CSV`、`到图表站看完整口径与数据表 ↗`；无效 id 回落 `#/overview`；弹窗保留并加「在新页面打开」。
- **本地偏好 `tw-prefs`**：数据画板（range/palette/type）、多主题对比（ids/cat）、世界切片（group/freq/theme）、奇趣（grade）自动记忆；优先级 **URL 参数 > localStorage > 默认值**；`/reset prefs` 一键清除。
- **命令面板升级（Ctrl+K / `/`）**：支持按指标 id、来源搜索；空查询时列出「最近查看（`tw-recent`）+ 工具」；修复面板关闭后再打开搜索为空的问题。
- **动态 `document.title`**：按路由与当前指标更新浏览器标题（中英双语）。
- **英文模式**：指标整页标题、单位、来源、方法、怎么读/局限、许可在 EN 下使用对应英文字段；新增界面文案全部走 `L(zh,en)` 或 `EN_TEXT`。

### R110（2027-01-01）

- **来源扩容**：新增 **6 个来源 / 17 项指标 / 204 条系列 / +16,405 点**（World Bank QPSD 季度公共债务、QEDS 季度外债、JEDH 联合外债枢纽、EDB 出口商动态、RPW 接收端汇款成本；NOAA NCEI 全球温度距平），并扩展 OWID 消费端/领土端人均 CO₂ 三项指标。总账 **117 源 / 1,643 指标 / 6,803 系列 / 506,747 点**；许可 88 verified-standard / 22 watch / 7 restricted-display；统一尝试台账 151 条 = 117 已接入 + 34 未接入；候选池 79（cleared 45 / rejected 17 / link-only 15 / review-needed 2）。
- **派生图表与图室**：新增 5 个图室（主权债务的解剖、地球的三种体温、消费的碳账单、出口商的进退、汇款的价格：接收端）→ 图室 **62**（20 张新图卡，含外部债权人占比、储备/外债覆盖率、NOAA vs NASA 同基准对照、十年滑动平均、净进口碳、出口商净进入等派生图）；新增 16 组奇趣 → **402 组**（研究笔记 402、有相关系数 384；同期 263 / 描述性 111 / 领先信号 28）。
- **在巫妖终端可见**：`#/sources` 新鲜度显示 117 源 / 1,643 项 / 季度 20 / 年度 1,435；`2027-01-01` 时间线本期更新 65 / 累计 1,643；catalog 1,643 项 / 590,255 bytes / 24 分片（最大 705 KB）；rooms 62、curiosities 402；静态资源版本串 `?v=20270101g`、数据 `20270101e`。

### R109（2027-01-01）

- **来源扩容**：新增 10 个来源 / 23 项指标 / 303 条系列 / +9,242 点——6 个 World Bank 子库（GEM 实际有效汇率与失业率、SE4 清洁烹饪与可再生能源、SPI 统计绩效、JOIN 就业率、HED 学习贫困、GSP 社会保护）、Harvard Growth Lab Atlas（ECI、出口、进口）、Global Carbon Budget 2025（全球碳预算与 16 国领土化石 CO₂）、UN SDG API（凶杀率、女性管理者、淡水压力、食物浪费、旅游 GDP）、FDIC 银行倒闭记录（1934–2026 派生年度汇总）。总账 **111 源 / 1,626 指标 / 6,599 系列 / 490,342 点**；许可复核 82 verified-standard / 22 watch / 7 restricted-display。
- **新数据进入图室与奇趣**：图室 51→**57**（新增经济复杂度图谱、碳预算的账本、发展的五个侧面、倒闭的银行、统计的能力、学习与工作，共 20 张新图卡），奇趣 370→**386**（新增 16 组显式系列键配对）；Terminal 首屏目录重算为 1,626 项 / 23 分片（583,489 bytes），`#/rooms` 57 间、`#/curiosities` 386 组。
- **在巫妖终端可见**：`#/sources` 新鲜度面板显示 111 源 / 1,626 项 / 年度 1,428；`2027-01-01` 快照时间线为“本期更新 48 / 累计 1,626”；指标整页、数据画板、多主题对比可检索全部新指标；静态资源版本串 `?v=20270101f`、数据 `20270101d`。

### R108（2027-01-01）

- **Wikimedia 完整月份修正**：R107 的月度请求以 `2026-11-01` 结束，接口把 2026-11 截成月初单日并把该不完整值当成一个月；R108 以 `2026-12-31` 重抓全部 24 个词条，覆盖 **2015-07–2026-12 共 138 个完整月**，4 项 Wikimedia 指标共 24 系列 / 3,312 点（+24 点），总账 **481,100 点**；原始响应归档 `data/raw/2027-01-01/wikimedia-pageviews-all-2026-12.json`。
- **新数据进入图室与奇趣**：图室 46→**51**（新增全球餐桌价格、利率与就业、流离失所的世界、危机的注意力、发展的刻度），奇趣 357→**370**（新增 13 组显式指定系列键的跨来源配对）；图室、奇趣、关系生成脚本改为读取全部快照，不再漏掉 2026-12-31 与 2027-01-01。
- **在巫妖终端可见**：`#/rooms` 新增 5 个主题图室（含 19 张新图卡）；`#/curiosities` 新增 13 组配对与研究笔记；指标页与多主题对比可检索到全部新指标。

### R107（2027-01-01）

- **补完 Wikimedia 扩展**：经本机代理 127.0.0.1:7890 打通 Wikimedia REST API，新增英文/中文维基 6 个经济主题（利率、GDP、股市、中央银行、经济增长、金融危机）月度页面浏览量；+2 指标 / +12 系列 / +1,644 点。**注**：R107 初次抓取把 2026-11 不完整月计入 137 个月，R108 已按完整月修正为 138 个月（2015-07–2026-12）并重写全部 4 项 Wikimedia 指标。
- **统一全量尝试来源台账**：133 条（已接入 101 + 未接入 32）同步更新规模与说明，仍按状态/原因、6 类授权、更新节律、9 类领域交叉归类。

### R106（2027-01-01）

- **继续扩容**：新增 2 个来源（Statistics Netherlands CBS 消费者信心月度 3 系列、Swiss National Bank SNB 主要央行政策利率月度 10 系列；SNB 列入仅限展示/非商业边界），并扩展 Eurostat 月度季调失业率（EU27 + 9 国）；共 +3 项指标 / +23 条系列 / +8,797 点 → 101 源 / 1,603 指标 / 6,284 系列 / 479,432 点。
- **统一全量尝试来源台账**：`https://charts.51invest.com/ledger/` 新增 133 条全量尝试台账（已接入 101 + 未接入 32），按使用状态与原因、6 类授权分类、更新节律、9 类领域交叉汇总与逐源筛选。

### R105（2027-01-01）

- **改名**：应用内旧名“观澜 / Guanlan Terminal”全部改为 **巫妖终端 / Wuyao Terminal**，首页大标题、顶栏品牌、About、页脚、文档标题同步。
- **数据扩容**：新增 3 个来源（UNDP HDR 人类发展指数 5 项、FAO 食品价格指数 1 项、UNHCR 难民统计 3 项）并扩展 UN WPP（+4 项）、Ember（容量/排放 +2 项）、OpenAlex（经济/气候/不平等论文 +3 项），共 +18 项指标；总账 99 源 / 1,598 指标 / 6,261 系列 / 470,635 点。
- **更新节律与许可**：来源总台账（`https://charts.51invest.com/ledger/`）新增按日/周/月/年建议更新批次与逐源“许可使用判断”；本终端 `freshness` 与 charts 同源一致（最新观测最早 2009 / 中位 2025 / 最晚 2026-12-30，排除 2027 及以后预测年份）。

### 既有能力

- **数据画板 `#/explore`**：任选 1,755 项指标，区间（1Y/3Y/5Y/10Y/30Y/ALL 等按频率适配）、配色（vivid/ocean/sunset/forest）、图型（line/area/bar）、国家序列 chips 开关、预设、CSV 导出、分享链接。
- **世界切片 `#/world`**：按主题 / 领域 / 频率 / 搜索筛选指标卡（多国迷你走势）。
- **多主题对比 `#/pairing`**：分类 + 搜索多选指标，最多 10 项同图归一化叠加，一键主题组合。
- **奇趣图集 `#/curiosities`**：421 组跨领域配对，分级筛选、渐进加载、研究笔记（假设、对齐、滚动窗口、结论、反例、可复现）。
- **奇异图室 `#/rooms`、`#/room/<slug>`、`#/duel`**：80 个主题图室 SVG 图卡与国家对决。
- **测算工具**：估值测算 `#/valuation`、债券计算、组合测算 `#/portfolio`（教育用途，附假设与边界）。
- **观察清单**：`tw-watch`（仅本机浏览器），顶栏星标加入/移除，总览与数据页可查看。
- **无公司微观数据**：定位宏观、生活、历史与奇趣；不含个股/行情/推荐。

## 本机存储（localStorage，均不上报）

| 键 | 内容 |
| --- | --- |
| `tw-watch` | 观察清单（指标 / 主题 / 图室 / 对比等） |
| `tw-tabs` | 工作区标签 `{v:1, items:[{id, hash, label, sub, createdAt}]}`，≤8 |
| `tw-prefs` | 显示偏好（扁平键：exploreRange, explorePalette, exploreType, pairingIds, pairingCat, worldGroup, worldFreq, worldTheme, curiosityGrade） |
| `tw-recent` | 最近查看 ≤12 条 `{type, id, label, hash, ts}` |
| `tw-cmd-history` | 命令历史 |
| `tw-theme` / `tw-lang` | 明暗主题 / 语言 |

## 常用命令（`/` 或 Ctrl+K）

`/pin` 固定当前视图为标签 · `/i <id>` 打开指标整页 · `/reset prefs` 清除显示偏好 · `/dataset <id>` · `/source <关键词>` · `/curiosities [关键词]` · `/help` 等（应用内 `?` 可看完整快捷键）。

## 本地预览与测试

```powershell
cd C:\Users\chenhua\Desktop\51invest\terminal
node scripts/serve-static.mjs . 4173
# 打开 http://localhost:4173/

# Playwright 测试（需要系统 Node 24+ 与 core/node_modules）
$env:Path = "C:\Program Files\nodejs;" + $env:Path
$env:NODE_PATH = "C:\Users\chenhua\Desktop\51invest\core\node_modules"
node scripts/smoke.mjs
node ..\core\scripts\test-terminal-en.mjs
node ..\core\scripts\test-terminal-r104.mjs
```

## 构建数据（来自内容仓快照）

```powershell
cd C:\Users\chenhua\Desktop\51invest\terminal
node scripts/build-macro.mjs
node scripts/build-catalog.mjs
node scripts/build-curiosity-shards.mjs
```

数据唯一真源在 `content/economic-data-observatory/data/snapshots/`（CC BY 4.0；第三方系列按各自条款）。更新快照后需依次重建内容仓台账（`build-master-ledger.mjs`）、charts 站（`npm run build:charts` → 镜像 `sites/charts`）与 Terminal 数据，并递增 `index.html` 版本串后提交推送 `51invest/terminal`。
