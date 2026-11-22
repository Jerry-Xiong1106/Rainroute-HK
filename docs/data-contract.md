# RainRoute HK 数据契约 v1

A 已实现这些字段并提供 C1–C5 的真实样例。新增 C4 告士打道东行（Wan Chai）与 C5 薄扶林道东行（Southern District）。已有的 C1–C3 和 v1 字段继续使用。B 从样例入手，再用同一格式的实时查询。语义变动由两人一起评审。

| 对象 | 字段 | 解释 |
| --- | --- | --- |
| profiles | corridorId, name, linkIds, detectorId, direction, detectorHeading, district, lat, lng, officialName, background, backgroundSource | linkIds 是唯一正式探测器 ID 列表。direction 是道路行车方向，detectorHeading 是监测位置的局部朝向。 |
| weather | schemaVersion, source, district, windowStart, windowEnd, rainMaxMm, rainMinMm, fetchedAt, quality | 窗口内区级最大/最小值。min 可缺失。以 max 作为可用雨量判定值时清楚标为分区最大值。 |
| traffic | schemaVersion, source, corridorId, linkId, direction, detectorHeading, periodStart, observedAt, fetchedAt, speedKmh, vehicleCount, speedVehicleCount, laneCount, validLanes, quality | 每行是单个探测器的 30 秒观测，observedAt 为窗口结束时间。speedKmh 由具有有效速度和正车流的有效车道按车辆数加权。vehicleCount 是有效车道车辆数，部分缺测时可能偏低。 |
| 历史与时间核验 | recordOrigin, archiveCapturedAt, timestampQc | 官方补录保留来源。抓取时间早于观测结束时，分析只纳入已由官方档案确认的观测（confirmed_by_official_archive）。 |
| 查询响应 | schemaVersion, status, mode, from, to, weatherFrom, profiles, traffic, weather | status 为 ok 或 empty。错误响应含 error，HTTP 状态见下文。 |

有效雨量 0 mm 是实际观测。无有效车道使用 missing。零车辆窗口使用 no_vehicles，此时 speedKmh 是 null。partial 表示部分车道无效或缺速。B 可先用 quality=valid 分析，其余行单独标记或筛除。聚合时可用 speedVehicleCount 加权，请同时报告样本数和覆盖缺口。交通速度和车辆数是不同指标。

## 查询

GET /rainroute/api/observations?corridorIds=C1,C2,C3,C4,C5&mode=live

- corridorIds 为逗号分隔列表，省略时选配置中的全部走廊。目前为 C1–C5。客户端应从 profiles 获取可选走廊。新增走廊接入前的查询仍可能没有该走廊的观测。from/to 使用显式时区，默认最近 2 小时，最多 24 小时。客户端使用 URLSearchParams 编码 +08:00。
- 交通按 observedAt 查询 [from,to)。雨量按 windowEnd 查询 [from−1小时,to)，分区跟随所选走廊。结果按时间升序，UTC ISO 输出。
- 无有效时段记录返回 HTTP 200。status=empty 指查询时段交通数组为空，可能仍有雨量。参数错误为 HTTP 400，数据库暂不可用为 HTTP 503。当前支持 live。
- B 做相近时段比较时，将雨量匹配为分区一致且 windowEnd 不晚于所配车速时间点的最近窗口，现行分析允许最多相差 60 分钟。若最近窗口明确缺测，保留未匹配状态。保留区级代理的限制。把滚动窗口当成重复观测看待，避免累加。
- 实际观测在 samples/ 中。B 的分析计算、筛选、高峰判定、Dashboard 空态与报告按 CODEX 交接任务执行。
