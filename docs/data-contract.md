# 数据契约 v0.1（待 A/B 联合核验）

这是初始化草案；D1 探测真实接口后冻结 v1。

| 对象 | 主要字段 | 规则 |
| --- | --- | --- |
| CorridorProfile | corridorId, name, linkIds, direction, district, lat, lng, backgroundSource | ID 与方向必须通过源数据核验 |
| TrafficObservation | corridorId, linkId, direction, observedAt, fetchedAt, speedKmh, quality, source | null 表示缺失；保留路段级来源 |
| WeatherObservation | district, windowStart, windowEnd, rainMaxMm, rainMinMm, fetchedAt, source | 分区范围不能称为走廊精确雨量 |
| AnalysisPoint | corridorId, timeBucket, speedKmh, rainfallMm, rainWindow, sriPct, validCount, mode, datasetId | 记录窗口匹配；无基准则不计算 SRI |

- UTC 存储，Asia/Hong_Kong 展示；对外使用带时区 ISO 时间。
- 早高峰 [07:30,09:30)，晚高峰 [17:30,19:30)；区分工作日与周末。
- 交通建议按 15 分钟桶聚合；雨量按窗口匹配，容差由 B 在实测后说明。
- 查询输入 corridorIds/from/to/mode；输出 schemaVersion/status/traffic/weather/profiles。
- A 维护查询与原始数据；B 维护关联、分析与展示。
- 任一字段改名/删除须先说明兼容影响，更新样例与消费者。
