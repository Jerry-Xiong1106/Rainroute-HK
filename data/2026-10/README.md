# 负责人 B 的十月数据入口

从[十月分析与推荐回放](analysis.md)进入。这个目录随 Git 分支下载，压缩交通表约 1.8 MiB。它是独立的香港时间 2026 年 10 月历史数据包；十一月 MongoDB 停采快照和在线仪表板使用各自的数据源。

## 可直接读的文件

| 文件 | 粒度与用途 |
|---|---|
| [weather-hourly.csv](weather-hourly.csv) | 每个香港时间小时、每条走廊一行。744 份天文台公报 × 五个分区 = 3,720 行。3,518 行可判定，含 123 行正雨量；202 行未列该分区。原文、档案链接及窗口边界随行保存。 |
| [traffic-30s.csv.gz](traffic-30s.csv.gz) | 245,366 条不同的探测器 × 30 秒观测结束时间组合，231,695 条质量为 valid。CSV 时间以 UTC 标注，转换到 Asia/Hong_Kong 再按日分组。 |
| [traffic-coverage.csv](traffic-coverage.csv) | 五个探测器的原始、有效、缺测、零车辆及部分有效记录数。C1 全月有效记录仅 7,128 条，跨道路比较需取共同有效时段。 |
| [group-summary.csv](group-summary.csv) · [daily-summary.csv](daily-summary.csv) | 每条走廊按全月、五个自然周、三种日型，以及逐日输出。每行含预期及可判窗口数、湿窗数与比例、单小时峰值、最长连续湿窗、相邻两窗最大绝对变化（保留符号）及其时间。 |
| [replay-windows.csv](replay-windows.csv) | 所有满足条件的两小时交通回放，按雨量变化排序。给出窗口起止、两个雨量值、目标走廊有效交通点数、满足八段覆盖的走廊数、目标走廊最少的一段有几条有效记录。 |

## 雨量与持续时间如何读

天文台报告各区过去一小时雨量，若原文为范围则取上限。比如 0–54 mm 表示区内最大值为 54 mm，同一区内不同位置可有很大差异。全港明确报告无雨时五区取 0，时间取档案小时的 :45；有区表时核对公报所印时间，未列区的小时记为缺测。连续记录只在同一分区、相邻一小时且两窗均有雨时接续；零值、缺测、分组边界或时间断档打断序列。连续 9 个湿窗表示 9 个相邻的一小时窗口都检出雨量，实际雨滴起止及中间停歇需要更高频雨量数据。将各区最大值加总无法得到全港或单个雨量站的月降雨量。[香港天文台分区雨量](https://www.weather.gov.hk/en/wxinfo/rainfall/rf_record.shtml)

日型对每个公报按香港时间窗口结束日分类。工作日 20 天、周末 9 天，另有两个平日公众假期 10 月 1 日及 19 日。分区小时比例以可判窗口数作分母，同一场雨可出现在多个分区。不宜用单月工作日和周末的差异推断常年规律。[香港政府 2026 公众假期](https://www.info.gov.hk/gia/general/202505/16/P2025051300353.htm)

## 车速与雨量怎样对齐

交通表沿用项目的车道筛选与车辆数加权算法。observedAt 是 30 秒窗口结束时刻，archiveCapturedAt 是档案采集分钟；可与 corridorId、linkId 和 direction 一起追踪来源。speedKmh 单位为 km/h，vehicleCount 是有效车道的车辆总数，speedVehicleCount 是进入速度加权的车辆数。validLanes / laneCount 记录车道覆盖。零车辆和缺测行的空速度保留。运输署原始流含两段 30 秒观测，公众档案快照并非连续采样。按结束时刻截取 [10 月 1 日 00:00，11 月 1 日 00:00)，也检查 11 月 1 日首小时的档案，找回延迟发布的十月记录。共去掉 32 条重复、343 条月界外观测，没有互相矛盾的重复值。[运输署原始交通数据](https://data.gov.hk/en-data/dataset/hk-td-sm_4-traffic-data-strategic-major-roads/resource/ce175a9c-e7dd-4fb2-8d13-a721af1f3cc9) · [档案 API 说明](https://data.gov.hk/en/help/api-spec)

排名先比较相邻两个已知区小时最大雨量的绝对变化。回放起于第一份公报的窗口结束时刻，只匹配已结束的公报；因此首选 54 mm 的物理观测窗口为 16:45–17:45，对应回放从 17:45 开始。候选回放的每个 15 分钟区间 [起，止) 均要求目标走廊至少有一条 valid 交通点；并列时优先覆盖更多走廊，再按目标走廊有效交通点数、起始时间及走廊编号排序。面板车速桶按原有契约依据 30 秒窗口归属聚合，整刻结束点可进入上一桶。雨况和速度曲线适合描述同期情况，不能单凭此排序归因。

## 复算、提取与核验

在仓库根目录用 Python 3.10+ 和 Node.js 执行。直接从已提交的两张观测表即可生成可送入现有 Dashboard 的 JSON：

```sh
python3 scripts/october_summary.py
python3 scripts/october_replay.py --from 2026-10-02T17:45:00+08:00 --hours 2 --output runtime/october-workday.json
python3 scripts/october_replay.py --from 2026-10-03T04:45:00+08:00 --hours 2 --output runtime/october-weekend.json
node -e "const fs=require('node:fs'); const d=require('./runtime/october-workday.json'); fs.writeFileSync('runtime/october-dashboard.html',require('./functions/analysis/dashboard').dashboardPage(d))"
```

要呈现一次完整的增强和减弱过程，可用同一个脚本提取 10 月 2 日 16:45–19:45（--from 2026-10-02T16:45:00+08:00 --hours 3），选 C2 后依次看到可供同期交通匹配的三份公报 3 → 54 → 2 mm。

打开生成的 HTML，选择 C2 可看工作日雨量明显减弱的两小时。为周末案例生成 HTML 时将输入改为 october-weekend.json，再选择 C1。回放 JSON 含五条走廊、全部交通质量标记，以及用于配对的前一小时雨量。

原始档案可按下列步骤重建。十月交通在当次下载时按月封装在 time=20261001，ZIP 内实际含 10 月 1–31 日共 30,328 个有版本时间的 XML。次月档只解析 11 月 1 日 00 时发布的文件。仓库只存五条走廊的清洗结果；档案下载约 1 GiB。命令在 Bash 或 Zsh 中执行。

```sh
set -o pipefail
python3 scripts/october_weather.py
mkdir -p data/raw/october/td
for day in 20261001 20261101; do
  curl -fLsS --retry 3 -G https://app.data.gov.hk/v1/historical-archive/get-file --data-urlencode 'url=https://resource.data.one.gov.hk/td/traffic-detectors/rawSpeedVol-all.xml' --data-urlencode "time=$day" -o "data/raw/october/td/$day.zip" || exit 1
done
python3 scripts/october_archive.py data/raw/october/td/20261001.zip data/raw/october/td/20261101.zip | node scripts/october_traffic_rows.js | gzip -n > data/raw/october/rebuilt-traffic.csv.gz
gzip -dc data/raw/october/rebuilt-traffic.csv.gz | shasum -a 256
gzip -dc data/2026-10/traffic-30s.csv.gz | shasum -a 256
```

两个解压后哈希应相同。已发布文件可在此目录执行 `shasum -a 256 -c SHA256SUMS` 校验。
