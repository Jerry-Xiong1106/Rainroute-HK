# 分支图与负责人任务

`main` 是唯一长期分支。以下 13 个任务分支在初始化阶段预建，初始指向相同基础提交；分支存在不表示业务功能完成。可选回放分支不代表功能获准进入 P0。

```mermaid
gitGraph
    commit id: "初始化 main"
    branch chore/bootstrap
    checkout chore/bootstrap
    commit id: "A: 环境"
    checkout main
    merge chore/bootstrap
    branch feat/data-contract
    checkout feat/data-contract
    commit id: "A+B: 接口"
    checkout main
    merge feat/data-contract
    branch feat/traffic-ingestion
    checkout feat/traffic-ingestion
    commit id: "A: 采集"
    checkout main
    branch feat/analytics
    checkout feat/analytics
    commit id: "B: 分析"
    checkout main
    merge feat/traffic-ingestion
    merge feat/analytics
    branch feat/dashboard
    checkout feat/dashboard
    commit id: "B: 展示"
    checkout main
    merge feat/dashboard
    commit id: "复现验收后发布"
```

此图为流程示意，不代表实际提交历史；完整任务如下。

| 分支 | 主责 | 必须完善的内容 | 合并验收 |
| --- | --- | --- | --- |
| chore/bootstrap | A | Docker、依赖、持久化、README 启动说明 | B 可从干净环境启动 |
| feat/source-validation | A | 真实数据探测、路段/方向、走廊配置、原始小样本 | 3 条走廊可追溯 |
| feat/data-contract | A，B 评审 | 字段、时间、空值、消息协议、样例 | 双方冻结 v1 |
| feat/weather-ingestion | A | 天气采集 Flow、解析、去重、失败状态 | 重复输入不重写；缺失不当零 |
| feat/traffic-ingestion | A | 交通 Flow、真实 ID 过滤、路段聚合 | 与源响应抽样核对 |
| feat/data-access | A | 查询 Flow、集合与索引、导入工具 | 按时段/走廊查询与空结果正常 |
| feat/analytics | B | 时间关联、SRI、同类时段比较、手算对照 | 正常/缺失/边界样本核对 |
| feat/dashboard | B | 地图、趋势、对比、筛选与空态 | 真数据闭环，单位与模式清晰 |
| feat/replay-data | A，可选 | 历史配对核验、导入、来源与模式字段 | D2 证明历史交通与雨量可配对 |
| feat/replay-ui | B，可选 | 播放控制、模式切换、来源日期 | 不混合实时和回放数据 |
| feat/demo | B | 公开介绍页、截图、录屏、可选样本交互 | 静态页与真实系统边界明确 |
| docs/report | B 统稿，A 提供技术章节 | 场景、方法、架构、结果、局限、复现 | 与固定代码和数据版本一致 |
| chore/release | A | 集成完整 Flow、Docker 材料、ZIP、发布说明 | B 独立复现通过后才打 tag |

## 合并依赖

环境 → 来源核验与契约 → A 采集/查询与 B 分析并行 → 真数据 Dashboard → Demo/报告 → 发布。

## 预建分支与日常使用

如按计划预建全部分支，它们最初指向相同初始化提交，不包含完成的业务功能。开始任务时先同步最新 main；已存在协作提交的分支禁止覆盖。推荐实际开始任务时才从最新 main 建分支。

可选功能到 D2 数据核验后再启动；最终 v1.0-submission 只在真实复现完成后创建。
