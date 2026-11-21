# 官方数据与路段核验

| 来源 | 本项目使用的内容 |
| --- | --- |
| [HKO rhrread](https://data.weather.gov.hk/weatherAPI/opendata/weather.php?dataType=rhrread&lang=en) | 区级降雨窗口、分区最大与最小值。以 rainfall.startTime/endTime 为观测窗口。 |
| [运输署主要道路交通数据](https://data.gov.hk/en-data/dataset/hk-td-sm_4-traffic-data-strategic-major-roads) | 选用同一数据集的 Raw Data 探测器流。时间戳为香港时间，每份通常含两个 30 秒时段。 |
| [交通 XML](https://resource.data.one.gov.hk/td/traffic-detectors/rawSpeedVol-all.xml) / [探测器目录 CSV](https://static.data.gov.hk/td/traffic-data-strategic-major-roads/info/traffic_speed_volume_occ_info.csv) | XML detector_id 与目录实际列 AID_ID_Number 联结。使用目录道路名中的行车方向，保留 XML 探测器方向作为局部朝向。 |

与原计划采用的第二代路段平均速度流相比，探测器流可在同一官方数据集核验方向、经纬度及车道状态，且含车辆计数。本项目每个走廊先使用一个监测点。请用“代表监测点车速”描述结果，整条道路不做外推。

| ID | 探测器 | 代表位置 | 方向 | HKO 区 |
| --- | --- | --- | --- | --- |
| C1 | TDS10010 | 狮子山隧道公路近沙田官立小学 | 南行 | Sha Tin |
| C2 | TDS90022 | 屯门公路汀九段 (3) | 西行 | Tsuen Wan |
| C3 | AID07108 | 观塘道近翠屏道 | 西行 | Kwun Tong |
| C4 | TDSIEC10003 | 告士打道近告士打道花园 | 东行 | Wan Chai |
| C5 | TDSSPWR10001 | 薄扶林道近圣保罗书院小学 | 东行 | Southern District |

五点均在目录与源 XML 中出现。新增 C4/C5 在核验时有有效且正车流的车道，HKO 响应也含对应分区。薄扶林道在运输署目录标为 Southern，在天文台响应中对应 Southern District。可追溯的截取样本放在 samples/source/，实际源日期/窗口见文件。完整响应保存在本地忽略目录 data/raw/。监测点坐标见 config/corridors.json。地形植被目前仅具定性背景，暂无经核验的定量覆盖率、NDVI、海拔或坡度。
