# RainRoute HK · 雨路香港

原始研究题目：香港不同植被覆盖和地形区域下的降水量对早晚高峰交通流量的变化影响研究。

本周将其收敛为香港降雨与道路运行对比观测项目，面向 HKU COMP7503A Multimedia Technologies 课程。

使用 **Node-RED + MongoDB + Docker**，采集香港天文台天气与运输署交通数据，观察不同道路在降雨、高峰与非高峰时段的速度变化；以有来源的地形、植被分类提供背景信息。

> **当前状态：课程 Docker 环境和 HKO 示例已在本机验证。** 路段配置、项目采集和分析功能由后续任务分支实现。

## 目标与范围

### P0：本周必须完成

- 核验至少 3 条走廊的真实交通监测路段与方向。
- 定时采集天气与车速，规范化、去重并持久化到 MongoDB。
- 基于观测时间关联天气与交通，展示数据质量和样本数量。
- 完成走廊地图/列表、速度与雨量趋势、同类时段对比三个视图。
- 提供报告、完整 Node-RED Flow、Docker 描述材料和可复现说明。

### P1：基础功能稳定后再做

- 扩展到 5 条走廊。
- 在交通与雨量历史数据可配对时提供真实暴雨回放。
- 在公开展示页增加样本交互。

本周不做精确 NDVI/坡度计算、全港路网、预测模型或植被因果证明。SRI 表示相对基准的速度下降，不等同于降雨造成的损失。

## 架构

```mermaid
flowchart TD
    H[HKO 天气数据] --> A[Node-RED 采集与规范化 / A]
    T[TD 交通数据] --> A
    A --> M[(MongoDB)]
    C[走廊配置与数据契约] --> A
    M --> Q[查询与数据访问 / A]
    Q --> B[时间对齐与分析 / B]
    C --> B
    B --> D[Node-RED Dashboard / B]
    M --> S[导出的真实样本]
    S --> P[静态 Demo / B]
```

## 两人分工

| 负责人 | 主责 | 对方如何验收 |
| --- | --- | --- |
| A：数据与部署负责人（姓名待填） | Docker、数据源核验、天气/交通采集、MongoDB、查询、完整 Flow 与发布包 | B 在干净环境复现并核对样例 |
| B：分析与展示负责人（姓名待填） | 时间关联、指标、Dashboard、Demo、报告统稿 | A 核对数据与方法、审阅截图与报告 |

每天至少集成一次；第二天必须实现真实数据进入一个图表，第五天冻结新增功能。完整任务与验收标准见 [实施手册](docs/planning/COMP7503A_双人实施与GitHub协作手册.pdf) 与 [分支任务表](docs/branch-plan.md)。

## 目录与文件归属

```text
config/                 A：核验后的走廊配置，B 复核背景
flows/                  A：采集与数据访问；B：分析与 Dashboard
functions/ingestion/    A：复杂解析函数源码
functions/analysis/     B：关联与指标函数源码
samples/                A：小规模可追溯样本，不提交大量归档
scripts/                A：检查、导入与打包脚本
docs/                  接口、来源、部署、报告与规划
 demo/                  B：静态介绍页与明确标识的样本回放
.github/                PR/Issue 模板与轻量 JSON 检查
```

## 本地运行

在仓库根目录执行以下命令。示例路径按你的 Moodle 文件所在位置调整。

    python3 scripts/setup_local.py --hko-flow ../HKO.Flow_e045083abbb421eafc48ed8d8b393d3b.json
    docker compose up -d --build --wait

从浏览器打开 Node-RED 编辑器 http://127.0.0.1:1880 和课程示例 Dashboard http://127.0.0.1:1880/ui。完整步骤和验证命令见 [Docker 部署说明](docs/deployment.md)。业务采集与分析按各任务分支实施。

本机生成的 .env、Node-RED credentials 和数据库目录由 Git 忽略。仓库的 JSON 语法检查可用 python3 scripts/validate_json.py。

## GitHub 协作

- `main` 为唯一长期分支；保持已合并内容可检查、可复现。
- 功能分支从最新 `main` 创建，单个 PR 聚焦一个可验收目标。
- A 的 PR 由 B 检查，B 的 PR 由 A 检查；说明验证方法、截图和接口影响。
- 合并使用 Squash merge，合并后删除功能分支，不维护长期个人分支或 develop。
- Node-RED 按 Tab/模块导出；不要共同修改同一份完整 flows.json。
- 最终 Flow 从集成实例统一导出；不要仅靠拼接 JSON 认定系统可运行。

项目仓库：[Jerry-Xiong1106/Rainroute-HK](https://github.com/Jerry-Xiong1106/Rainroute-HK)。计划任务分支已预建，初始均不含业务实现；开工前从最新 main 更新。

详见 [协作规范](CONTRIBUTING.md)、[数据契约草案](docs/data-contract.md) 和 [分支图与任务](docs/branch-plan.md)。

## Demo 与提交

GitHub Pages 仅展示静态页面、截图/录屏与导出样本；真实 Node-RED/MongoDB 系统通过 Docker 运行。页面必须明确标注样本日期、数据来源和 Live/Replay 模式。

提交前固定 `v1.0-submission`，保证报告、完整 Flow、Docker 描述和 ZIP 对应同一版本。原作业截止：**2026-12-01 23:55 前**。公开时间与材料需符合课程规定；课程原始题面不放入公开仓库。

## 数据与解释边界

- 交通数据以真实路段 ID 和方向匹配，不使用数组位置冒充对应关系。
- 保留源观测时间与采集时间；UTC 存储，香港时间展示。
- 雨量保留窗口与区域；滚动一小时雨量不能每五分钟累加。
- 缺失值使用 null 和质量标记，不填零或虚构速度。
- 观测关联不证明因果；短样本和分区雨量近似必须披露。

## 资料

- [DATA.GOV.HK](https://data.gov.hk/)
- [Node-RED](https://nodered.org/)
- [MongoDB](https://www.mongodb.com/)
- [GitHub Flow](https://docs.github.com/en/get-started/using-github/github-flow)

项目名 RainRoute HK 为本组项目名称建议，未作商标唯一性承诺。

## 初步设计图

以下是布局设计示意，图中数据与位置并非研究结果。

![Dashboard 设计](docs/planning/dashboard-design.png)

![GitHub 分支规划](docs/planning/github-branch-design.png)

## 协作人交接

A：chore/bootstrap、feat/source-validation、feat/data-contract、feat/weather-ingestion、feat/traffic-ingestion、feat/data-access、chore/release。

B：feat/analytics、feat/dashboard、feat/demo、docs/report。

可选：A 的 feat/replay-data 与 B 的 feat/replay-ui，仅在历史样本验证成功后启动。

协作人加入后在分支任务表登记 A/B 姓名；双方按 [交接指南](docs/handoff.md) 开始。
