# RainRoute HK · 雨路香港

RainRoute HK 是一个香港交通与降雨可视化项目。它把香港运输署的道路探测器车速与香港天文台的分区雨量按香港时间对齐，用于查看五条道路走廊的路况、观测覆盖和历史降雨过程。项目使用 Node-RED 采集与处理数据，使用 MongoDB 保存观测，并支持浏览器交互和离线回放。

![RainRoute HK 欢迎页。青绿色雨纹沿浅色香港路网扩散。](docs/media/rainroute-welcome.jpg)

## 主要功能

- **互动欢迎页**。浅色地形铺满窗口。点击底图可触发沿全港路网传播的青绿色雨纹，待机时光带沿香港外缘流动。
- **路况总览**。按日或按周查看五条走廊的车速点图、数据表和覆盖矩阵，可切换「五路共同」与「各路有效」两种比较口径。
- **单路分析**。查看同一走廊的每日加权车速、雨况构成，以及同周、同日型、同钟点配对的有雨与无雨车速。
- **事件回放**。时间光标同步车速、分区雨量与地图读数。预设案例包含 10 月 2 日荃湾降雨、10 月 3 日沙田周末降雨、11 月 18 日南区晚高峰及 11 月 20 日告士打道早高峰。
- **可交互地形图和中英双语**。点选监测点平滑聚焦道路。车速按区间分色，光点沿监测方向流动。右上角可即时切换语言。

## 快速体验

### 离线样本

用 Node.js 22 在仓库根目录执行以下命令。用现代浏览器打开生成的 `demo/index.html`，即可体验欢迎页及真实历史样本的车速与雨量趋势。

```sh
node scripts/build_demo.js
```

完整日／周总览与四段历史回放需要将十月档案与十一月快照构建为历史汇总。[完整历史演示构建步骤](docs/history-dashboard.md)

### 本地采集与查询

需要 Docker Compose 和 Python 3。在仓库根目录执行：

```sh
python3 scripts/setup_local.py
docker compose up -d --build --wait
python3 scripts/deploy_flows.py --include-b
```

| 入口 | 用途 |
|---|---|
| [Dashboard](http://127.0.0.1:1880/rainroute/dashboard) | 地图、车速与雨量趋势、历史回放 |
| [采集状态](http://127.0.0.1:1880/rainroute/status) | 上游轮询、最新观测与数据量 |
| [Node-RED 编辑器](http://127.0.0.1:1880/) | 查看采集、查询、分析和展示 Flow |
| [原始观测 API](http://127.0.0.1:1880/rainroute/api/observations) | 查询交通与雨量记录，参数及字段见[数据契约](docs/data-contract.md) |

## 覆盖范围与数据

| 走廊 | 运输署探测器 | 天文台分区 |
|---|---|---|
| C1 狮子山隧道公路南行 | TDS10010 | 沙田 |
| C2 屯门公路汀九段西行 | TDS90022 | 荃湾 |
| C3 观塘道西行 | AID07108 | 观塘 |
| C4 告士打道东行 | TDSIEC10003 | 湾仔 |
| C5 薄扶林道东行 | TDSSPWR10001 | 南区 |

车速来自代表性探测器，按有效车辆数聚合到 15 分钟。雨量采用相应分区的小时最大值，0 mm 与缺测分开表示。跨道路分析可使用共同有效时段控制覆盖差异。图表呈现观测样本中的同期变化。

- [十月历史数据和分析](data/2026-10/README.md) · [十一月观测快照与恢复](data/README.md)
- [官方数据及地图来源](docs/sources.md) · [历史分析与结果](docs/report/historical-analysis.md)

## 开发检查

仓库包含 Node-RED 流程、分析模块、数据契约和真实样本。以下命令可验证 JSON 结构、时间配对、车速聚合及历史演示。

```sh
python3 scripts/validate_json.py
node scripts/check_analysis.js
node scripts/check_history.js
node scripts/check_history_dashboard.js
```
