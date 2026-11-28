# RainRoute HK · 雨路香港

HKU COMP7503A 小组作业。通过 Node-RED 持续采集香港天文台分区雨量和运输署真实车速，把历史记录保存到 MongoDB，供不同道路监测点和相近时段的分析使用。当前覆盖五条走廊，每条选一个可核验的监测点。

[2026 年 10 月历史数据、最佳降雨回放与 B 的复算说明](data/2026-10/README.md) · [月度、逐周及工作日／周末结果](data/2026-10/analysis.md)

| 路线 | 真实探测器 | 行车方向 | 对应分区 |
|---|---|---|---|
| C1 狮子山隧道公路 | TDS10010 | 南行 | 沙田 |
| C2 屯门公路汀九段 | TDS90022 | 西行 | 荃湾 |
| C3 观塘道 | AID07108 | 西行 | 观塘 |
| C4 告士打道 | TDSIEC10003 | 东行 | 湾仔 |
| C5 薄扶林道 | TDSSPWR10001 | 东行 | 南区 |

2026-11-22 起加入 C4 和 C5。C1–C3 的标识和已采历史继续使用。C4/C5 的实时采集从接入后开始，正式快照另含官方补录。跨走廊分析使用所选走廊均有有效记录的共同时间段，并展示样本覆盖。

A 提供 Docker、走廊配置、官方数据采集、MongoDB、查询与状态页。B 的分析和 Dashboard 通过同一 Node-RED 实例读取这些观测，提供雨量匹配、车速趋势和共同覆盖期比较。

## 首次启动

使用 Docker Desktop 或带 Compose 的 Docker Engine，另需 Python 3。Apple 芯片 Mac 已验证。macOS 如果找不到 docker，在当前终端先运行以下第一行。在仓库根目录操作。Docker Hub 登录可由账户持有人在 Docker Desktop 完成。

    export PATH="$HOME/.docker/bin:$PATH"
    python3 scripts/setup_local.py
    docker compose config --quiet
    docker compose up -d --build --wait
    python3 scripts/deploy_flows.py --include-b
    docker compose ps

初始化脚本生成本机 .env，并创建 runtime/node-red 和 runtime/mongo。带 --include-b 的部署命令依据 Node-RED 当前修订号更新 A 和 B 的五个 Tab，并保留其他 Tab。可以重复部署。如果 HKO 或 TD 尚未写入，等第一次轮询，或在 Node-RED 中点相应的 Inject。HKO 每 5 分钟轮询，TD 每 1 分钟，源观测时间由上游决定。

| 视图 | 地址或命令 | 看什么 |
|---|---|---|
| 采集实况 | [127.0.0.1:1880/rainroute/status](http://127.0.0.1:1880/rainroute/status) | 每 10 秒刷新，展示 MongoDB 数量、各走廊的最新记录和采集失败原因 |
| Node-RED | [127.0.0.1:1880](http://127.0.0.1:1880/) | Weather、Traffic、Access 三个 Tab，Inject 按钮及 Debug |
| 查询 JSON | [默认最近 2 小时](http://127.0.0.1:1880/rainroute/api/observations) | 实际入库的 traffic、weather 与 profiles |
| Docker | docker compose ps / docker compose logs --tail 50 node-red | 容器健康、绑定端口和错误 |
| 老师的温度示例 | [127.0.0.1:1880/ui/](http://127.0.0.1:1880/ui/) | 已导入课程示例时可显示温度页。空白项目可选导入。 |

可选导入老师示例的方法见 [部署说明](docs/deployment.md)。本机已运行的实例保留课程示例，组员运行项目采集不依赖 Moodle 附件。端口仅绑定本机，MongoDB 由 Compose 网络访问。重启时保留项目 runtime，凭据及数据库目录不进入 Git。

已运行旧版的同学拉取更新后，在原仓库目录依次运行 docker compose up -d --build --wait 和 python3 scripts/deploy_flows.py --include-b。前者重建镜像以加载集成设置，后者部署分析和 Dashboard。复用同一目录可保留 MongoDB 历史记录。

## Dashboard 与 B 组验收

- [实时 Dashboard](http://127.0.0.1:1880/rainroute/dashboard) 展示 C1–C5、趋势、原始点核对与共同期对比。
- `/rainroute/api/analysis` 接收与原始观测接口相同的查询条件。指定固定时段可在 Dashboard URL 同时传入带时区的 `from` 与 `to`。
- `node scripts/check_analysis.js` 检查分析边界和仓库真实样本。运行 `node scripts/build_demo.js` 后打开 `demo/index.html`，可体验非实时的样本演示。
- A/B 系统与联调见 [报告整合稿](docs/report/rainroute-report.md)。B 组详细方法、实际核对结果和验收清单见 [分析章节](docs/report/b-analysis-dashboard.md)。

## B 组交接背景

把仓库根目录作为 Codex 的工作目录，先读 [B 的执行手册](docs/b-handoff.md)、[数据契约](docs/data-contract.md) 和 [数据源核验](docs/sources.md)。可直接对 Codex 使用下面这段任务说明。

> 我是 RainRoute HK 负责人 B。请读取 AGENTS.md、README.md、docs/b-handoff.md、docs/data-contract.md 和 samples/api-observations.json。确认当前分支和 C1–C5 的配置，并在 feat/analytics 实现使用 A 的查询结果的时序匹配、覆盖率与描述统计，核对样例后再开始 feat/dashboard。将状态页用作数据验收，最终 Dashboard 和报告按交接手册实现。

A 的完整集成在 feat/data-access。评审期间可以从该分支运行。开始 B 的分支时，以已评审的 main 为基线。如果需要立即并行，并且 feat/analytics 仍是初始预建分支，可使用下列命令取得 A 的基线。已有自己的工作时先检查历史再合并。

    git fetch origin
    git switch feat/analytics
    git merge --ff-only origin/feat/data-access

### B 的交付顺序

1. **feat/analytics** · 先用真实样例验收接口。按走廊和香港时间 15 分钟桶聚合，匹配同区且窗口截止不晚于车速的最近雨量，记录时差、有效样本数、数据覆盖。将质量标志和缺失值传给图表。
2. **feat/dashboard** · 实现走廊状态、雨量/速度时间序列、同类时段比较。地图显示配置中的五条走廊，趋势图可先选一条，对比时最多同时展示三条。显示数据来源时间、样本数和空态。地形植被目前按来源说明作背景，分区雨量不能替代路面点位雨量。无可信晴天基准时，优先用车速和覆盖统计。
3. **docs/report** · 把 A 的[数据与部署章节草稿](docs/report/a-data-and-deployment.md)纳入报告，补研究问题、方法、图表、结果和局限。使用真实图表，区分描述性关联和因果。
4. **feat/demo** · 项目稳定后准备截图、说明和可选回放。历史数据须先证明雨量与交通能配对。公开演示另按课程要求办理，浏览器的本地地址只在当前机器上可用。

## 数据查询

    curl --get 'http://127.0.0.1:1880/rainroute/api/observations' \
      --data-urlencode 'corridorIds=C1,C2,C3,C4,C5' \
      --data-urlencode 'mode=live'

可选 from/to 采用带时区 ISO 时间，默认最近 2 小时，单次最多 24 小时。响应包括 profiles、traffic、weather。时间使用 UTC ISO，页面显示香港时间。交通为 30 秒探测器观测，实际 speedKmh 为有效车道按参与车辆数加权平均。雨量保留滚动窗口，缺测为 null。始终保留质量字段。

## 正式观测快照

负责人 B 的固定数据、雨天回放与 MongoDB 恢复说明见 [观测数据交接](data/README.md)。

恢复快照后，在 Dashboard 的「查询区间」选择「2026-11-18 晚高峰回放」。点选 C5 可查看薄扶林道东行趋势。仅核对 17:45 的原始点时，可打开[固定时段核对页](http://127.0.0.1:1880/rainroute/dashboard?from=2026-11-18T17%3A44%3A30.001%2B08%3A00&to=2026-11-18T17%3A45%3A00.001%2B08%3A00)，选择 C5 后核对 48.43 km/h 和南区 1 mm。统计结果、覆盖图与复现命令见[正式历史观测分析](docs/report/historical-analysis.md)。

### 日／周历史面板与事件回放

从项目根目录运行以下命令。先将正式快照 ZIP 放到 `runtime/`。Node-RED 会从其数据目录读取生成的历史汇总。独立 HTML 可直接打开，包含同一份汇总和四个回放案例。接入 MongoDB 后，Dashboard 的日期按钮还可通过原始观测接口打开所选当天的趋势。

```powershell
python scripts/october_replay.py --from 2026-10-02T16:45:00+08:00 --hours 3 --output runtime/cases/october-rise-fall.json
python scripts/october_replay.py --from 2026-10-03T04:45:00+08:00 --hours 2 --output runtime/cases/october-weekend.json
python scripts/snapshot_observations.py runtime/rainroute-hk-observations-20261124.zip --from 2026-11-01T00:00:00+08:00 --to 2026-11-02T00:00:00.001+08:00 --output runtime/november-01.json
python scripts/october_replay.py --month --append-next-day runtime/november-01.json --output runtime/october-observations.json
python scripts/snapshot_observations.py runtime/rainroute-hk-observations-20261124.zip --from 2026-11-02T00:00:00+08:00 --to 2026-11-23T00:00:00+08:00 --output runtime/b-baseline.json
python scripts/snapshot_observations.py runtime/rainroute-hk-observations-20261124.zip --from 2026-11-18T17:30:00+08:00 --to 2026-11-18T19:30:00+08:00 --output runtime/cases/november-evening.json
python scripts/snapshot_observations.py runtime/rainroute-hk-observations-20261124.zip --from 2026-11-20T07:30:00+08:00 --to 2026-11-20T09:30:00+08:00 --output runtime/cases/november-morning.json
node scripts/build_history.js --observations runtime/b-baseline.json --label "项目观测快照 observations-20261124，包含项目采集与官方补录。" --additional-observations runtime/october-observations.json --cases config/history-cases.json --out runtime/node-red/rainroute-history.json
node scripts/build_demo.js runtime/rainroute-history-preview.html runtime/cases/november-evening.json runtime/node-red/rainroute-history.json
```

- **路况总览**按香港时间以周一至周日分组。十月首周为 10 月 1–4 日，末周为 10 月 26 日至 11 月 1 日。十一月从 11 月 2 日起。「五路共同」以五条走廊的有效时段交集计算车速。「各路有效」展示各路自身样本，覆盖时段可能不同。分母使用所选日期和时段的理论桶数，首尾不足七天时标记部分周。10 月 1 日和 19 日为公众假期，计入全天汇总。观测的具体来源列在「数据来源与覆盖」中。
- **单路分析**显示所选月份内该路的七天均速、跨周配对和有效时段的雨况构成。每周有雨与无雨按日型和钟点配对，组内使用有效车辆数加权，各匹配钟点等权。页面同时显示匹配时段、有雨日期和雨量窗口数。
- **事件回放**包含 10 月 2 日荃湾降雨、10 月 3 日沙田周末降雨、11 月 18 日南区晚高峰和 11 月 20 日告士打道早高峰。时段筛选根据每个案例的实际时间范围启用。替换案例时更新 `config/history-cases.json` 的观测文件、走廊和核对时间，再重建汇总。十月案例来自[十月数据包](data/2026-10/README.md)，十一月案例来自[正式快照](data/README.md)。

#### 界面与图表依据

课程讲义《Introduction》第 30–31 页把查询与结果置于同一上下文，《Multimedia Documents》第 22、24、27 页介绍时间轨道与同步。面板将日期、走廊与时段筛选放在图旁。回放的车速和雨量共享香港时间轴与时间光标，并单列可追溯的原始点。

- 日／周总览用统一横轴的车速点图、监测位置图和可点击的逐日覆盖矩阵。同一选区的精确值可切换为表格。[Financial Times Visual Vocabulary](https://github.com/Financial-Times/chart-doctor/blob/main/visual-vocabulary/README.md)
- 单路页用七天柱图显示变化，用同周配对点图比较有雨与无雨车速。雨况占比使用同一条 100% 堆叠条，图例列出每类数量及比例。[Observable Plot 的点标记](https://observablehq.github.io/plot/marks/dot)
- 回放车速缺测处断线。每段雨量显示该段末次匹配的分区最大值，零雨量与未匹配各有标记。区位底图采用 Natural Earth 1:10m 陆地多边形，探测器位置来自项目配置，底图嵌入本地预览。[Datawrapper 缺测说明](https://www.datawrapper.de/docs/missing-data-in-line-charts) · [Natural Earth 陆地数据](https://www.naturalearthdata.com/downloads/10m-physical-vectors/10m-land/)

## 协作与提交

- A 管理 config、采集/查询 Flow、functions/ingestion、functions/operations、Docker 与数据契约。B 管理 functions/analysis 和分析、Dashboard 自有 Flow。公共字段在修改前一起评审。
- 功能分支提交小 PR。合并前让对方复现。Flow 按 Tab 导出，保留节点 ID。数据文件、凭据及本地运行产物在 Git 忽略目录。
- [分支任务表](docs/branch-plan.md)和[协作规范](CONTRIBUTING.md)列出责任和合并关系。
- 最终版本由双方独立复现后固定。一个 ZIP 包含完整项目 Flow、Docker Hub ID 或 Docker 描述材料及项目报告。教师示例与项目集成在本机同时运行，截稿前在干净项目环境导出你们的项目 Flow。课程截止为 **2026-12-01 23:55 前**。
