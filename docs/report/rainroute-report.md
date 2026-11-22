# RainRoute HK｜香港道路车速与降雨观测

HKU COMP7503A Multimedia Technologies · 项目报告整合稿 · 2026 年 11 月 22 日

## 1. 项目与研究问题

RainRoute HK 帮助使用者查询香港五处道路监测点的车速、降雨和数据覆盖。项目比较同一路段、同一方向、相近时段的有雨与无雨车速，并以道路位置及地形植被背景辅助解释。监测点用于代表走廊的一处路段。

## 2. 数据与系统

香港天文台提供按区统计的雨量窗口，运输署提供按车道记录的 30 秒观测。系统使用 Node-RED 连接两个政府数据流，MongoDB 保存观测与采集状态，Docker Compose 提供课程交付环境。数据链路依次为请求、规范化、去重、存储、查询、匹配及可视化。

Node-RED 对天气每 5 分钟、对交通每 1 分钟发送请求。天气保留 18 区响应中的五个项目目标区与真实时间窗口。交通核验探测器 ID 和车道 valid 标志，速度按速度有效的正车辆数加权。无有效速度样本时，speedKmh 保留 null。存储在 hko 数据库的 rainroute_weather、rainroute_traffic、rainroute_runs，和课件的 Weather Report 集合分开。

雨量按来源、区与窗口起止 upsert。交通按来源、探测器、方向和窗口结束 upsert。MongoDB 的 _id 强制业务键唯一，并给查询增加时间索引。日志记录轮询成功、失败和最近源时间。UTC 写入，界面转香港时间。

## 3. 指标与雨量匹配

| 走廊 | 探测器 | 道路代表位置 | 方向 | 天文台分区 |
| --- | --- | --- | --- | --- |
| C1 | TDS10010 | 狮子山隧道公路近沙田官立小学 | 南行 | Sha Tin |
| C2 | TDS90022 | 屯门公路汀九段 | 西行 | Tsuen Wan |
| C3 | AID07108 | 观塘道近翠屏道 | 西行 | Kwun Tong |
| C4 | TDSIEC10003 | 告士打道近告士打道花园 | 东行 | Wan Chai |
| C5 | TDSSPWR10001 | 薄扶林道近圣保罗书院小学 | 东行 | Southern District |

- 对每条走廊核对探测器 ID、行车方向和 30 秒观测结束时间。仅 `quality=valid` 且速度有效、参与速度统计的车辆数大于零的记录进入速度计算。无车、部分车道缺测和缺测记录保留在已入库窗口计数中。
- 车速按 15 分钟桶汇总，以 `speedVehicleCount` 加权。桶右端时间属于该 30 秒观测所在的前一桶。工作日早高峰为 [07:30,09:30)，晚高峰为 [17:30,19:30)，其余工作日与周末分别显示。当前按星期判定工作日，未单独排除公众假期。
- 每个有效速度窗口找同区最近的有效雨量，要求雨量窗口结束时间不晚于车速，且间隔最多 60 分钟。雨量使用天文台分区最大值，0 mm 为无雨；没有窗口时标为缺测。一个桶的有效速度全部匹配且雨况一致，才计入有雨或无雨组。缺测和混合桶仍可用于共同期速度描述。雨量走势显示桶内最后一次有效匹配，重复的滚动窗不会累加。
- 跨走廊对比只使用所选走廊都有有效车速的 15 分钟桶，并报告各自有效桶数、共同桶数、有效速度窗口和不同雨量窗口数。比较单条道路的有雨和无雨情况时需选相近工作日时段并核对覆盖。样本不够时保留描述统计，不估计 SRI 或降雨影响幅度。

## 4. Dashboard 与实际联调结果

1. **监测点地图和列表**从 profiles 生成 C1–C5。点击监测点或列表项切换趋势，列表保留来源时间和质量，即使底图不可用也可使用。
2. **趋势图**用共同的香港时间轴分别显示车速和雨量，并按 30 秒采集粒度显示有效、入库及预计窗口数。相隔一个以上时间桶的速度点断线。橙色空心点是一条原始 30 秒观测，其探测器、方向、原始速度、车辆权重和匹配雨量窗口列在图下。
3. **共同期对比**支持选择最多三条走廊与观测时段，报告有效样本和重叠时段。分析模块也能接收 C1–C5 全部走廊核对五路共同覆盖。

2026-11-22 首次本机联调使用 Node-RED 4.1.0 与 MongoDB 8.0.38。固定查询为香港时间 10:59:00 至 11:00:01，左闭右开。采集器从两项官方数据源写入数据库，观测接口返回五条走廊、10 条交通记录和 5 条雨量记录，保存在仓库 `samples/acceptance-2026-11-22.json`。每条走廊在此查询中记录了两个有效车速窗口，按 30 秒网格计可覆盖三个窗口。下表是各走廊结束于 11:00:00 的原始车速点。已用本地原始观测接口逐项核对分析接口的探测器、方向、源时间、速度和权重。

| 走廊 | 探测器 | 车速（km/h） | 有效速度车辆数 | 09:45–10:45 分区最大雨量 |
| --- | --- | ---: | ---: | ---: |
| C1 | TDS10010 | 48.10 | 20 | 0 mm |
| C2 | TDS90022 | 68.17 | 12 | 0 mm |
| C3 | AID07108 | 53.63 | 8 | 0 mm |
| C4 | TDSIEC10003 | 45.13 | 23 | 0 mm |
| C5 | TDSSPWR10001 | 48.50 | 2 | 0 mm |

例如 C1 的 48.10 km/h 对应 10:59:30–11:00:00 的南行观测，分区雨量窗口比该车速结束早 15 分钟。五条走廊均只有短时无雨记录，雨天对比、晴天自由流基准和历史暴雨回放仍需达到数据覆盖条件后再判断。分区雨量是监测点附近雨况的代理。不同走廊的行车速度也受道路设计、车辆组成和本底拥堵影响，不能用本次观测推断雨量或植被的因果效果。

![固定查询时段的 Dashboard 与原始车速点](figures/live-acceptance.png)

## 5. 复现、验收与团队贡献

1. 在具备 Docker Engine 与 Compose 的环境运行 `python scripts/setup_local.py` 准备本地配置。
2. 依次运行 `docker compose config --quiet`、`docker compose up -d --build --wait` 和 `python scripts/deploy_flows.py --include-b`。
3. 打开 `http://127.0.0.1:1880/rainroute/status` 查看来源时间与轮询状态。然后打开 `http://127.0.0.1:1880/rainroute/dashboard`，通过原始观测接口核对至少一个车速点。
4. 运行 `node scripts/check_analysis.js` 校验分析规则。运行 `node scripts/build_demo.js` 可生成使用仓库内历史样本的演示。

A 负责数据源、采集、存储、查询和环境配置。B 负责数据匹配方法、Dashboard、联调核对、样本演示和报告统稿。在 Windows 原生运行环境完成首次真实联调后，又从空数据库启动独立的 Docker Compose 项目完成快速验收。Docker 测试在五条走廊查到真实数据，核对 C1 香港时间 11:38:00 的 61.53 km/h 车速与观测接口一致。[Docker 验收截图](figures/docker-smoke.png)

正式分析使用 A 导出的固定时间范围数据，由 B 记录各走廊样本覆盖、缺口和雨况。最终提交前，双方以拟提交版本再次从空库复现，再统一导出 Flow、Docker 描述和报告。

## 6. 数据来源

- [香港天文台本港地区天气报告 API](https://data.weather.gov.hk/weatherAPI/opendata/weather.php?dataType=rhrread&lang=en)
- [香港运输署主要道路交通数据](https://data.gov.hk/en-data/dataset/hk-td-sm_4-traffic-data-strategic-major-roads)
- [运输署探测器记录](https://resource.data.one.gov.hk/td/traffic-detectors/rawSpeedVol-all.xml)及[探测器目录](https://static.data.gov.hk/td/traffic-data-strategic-major-roads/info/traffic_speed_volume_occ_info.csv)
- [OpenStreetMap 底图与数据署名](https://www.openstreetmap.org/copyright)
