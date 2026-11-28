# RainRoute HK 正式观测数据交接

十月补充数据见[五走廊逐小时雨量、30 秒车速及回放工具](2026-10/README.md)与[十月分析](2026-10/analysis.md)。

**快照 `observations-20261124`** 在香港时间 **2026-11-24 20:49:56** 停采后冻结。覆盖 C1–C5 的 **218,398 条 TD 交通观测**和对应五个 HKO 分区的 **2,730 条雨量观测**，含 A 采集与官方历史补录，共 **221,128 条**。入库数量包括质量标记与缺测行。正式分析的有效样本数须按筛选条件另计。

- [下载交接 ZIP 和 SHA-256](https://github.com/Jerry-Xiong1106/Rainroute-HK/releases/tag/observations-20261124)
- [按走廊／分区的数量、观测起止、质量分布和文件校验值](snapshot-20261124.manifest.json)
- [v1 数据契约](../docs/data-contract.md) · [官方来源](../docs/sources.md) · [五走廊配置](../config/corridors.json)

## ZIP 内容

| 文件 | 内容与用途 |
| --- | --- |
| `traffic.ndjson.gz` | 218,398 行 gzip 压缩的 UTF-8 JSON Lines。每行是一个探测器的 30 秒观测。常用字段为 `corridorId`、`linkId`、`direction`、`periodStart`、`observedAt`、`speedKmh`、`vehicleCount`、`speedVehicleCount`、`quality`。保留补录与时间核验字段。 |
| `weather.ndjson.gz` | 2,730 行同格式雨量。字段有 `district`、`windowStart`、`windowEnd`、`rainMaxMm`、`rainMinMm`、`quality` 和可用的档案来源字段。雨量单位为 mm。 |
| `profiles.json` | 五条走廊与探测器、方向、坐标及 HKO 分区对应关系。 |
| `replay-20261118-pm.json` | 可直接喂给现有 v1 分析函数。香港时间 11 月 18 日 17:30–19:30，884 条交通、15 条雨量（含匹配所需的前 1 小时窗），覆盖 C1–C5。 |
| `rainroute-observations.mongodb.archive.gz` | 用于 MongoDB 恢复及 Dashboard 联调。含 `hko.rainroute_traffic` 和 `hko.rainroute_weather`。保留原始业务键、BSON 时间与集合索引。 |
| `manifest.json` | 快照来源时间、分组数据量、观测时间范围、质量分布和各文件 SHA-256。 |

时间字段以 UTC ISO 8601 存放，分析分组和图表显示用 `Asia/Hong_Kong`。有效的 0 mm 表示无雨，`null` 或缺测质量标记应在图表留空。雨量是分区观测，匹配须同区、且窗口结束时间不晚于车速，最多相差 60 分钟。滚动窗口不能当作独立降雨事件累加。JSON Lines 保留观测与质量字段，数据库内部 `_id` 在 MongoDB 归档中保留。

## 实际覆盖（香港时间）

下表是有记录的首尾时间，区间内仍可能有缺口。每个 HKO 分区各 546 行，雨量窗口结束时间为 11 月 1 日 00:45 至 11 月 24 日 19:45。

| 走廊 | 交通记录 | 最早观测 | 最晚观测 |
| --- | ---: | --- | --- |
| C1 | 32,045 | 11 月 6 日 01:59:30 | 11 月 24 日 15:39:30 |
| C2 | 46,667 | 11 月 1 日 00:00 | 11 月 24 日 20:43 |
| C3 | 47,052 | 11 月 1 日 00:00 | 11 月 24 日 20:43 |
| C4 | 46,304 | 11 月 1 日 00:00 | 11 月 24 日 20:43 |
| C5 | 46,330 | 11 月 1 日 00:00 | 11 月 24 日 20:43 |

按现行分析代码在 11 月 1–22 日基线上复核，五路共同有效 15 分钟桶为早高峰 88 个、晚高峰 72 个。C1 在这个口径下没有可归入纯有雨组的高峰桶，保留原始点与个案回放。旧进度中 C1 的有雨 30 秒点数采用不同粒度。

## B 的操作顺序

1. 下载 ZIP 和 SHA-256，用 `shasum -a 256 -c rainroute-hk-observations-20261124.zip.sha256` 或 PowerShell `Get-FileHash -Algorithm SHA256` 对照校验。解压后先用晚高峰回放核对一个真实点。本仓库 `samples/` 的原有文件继续用于小样本验收。
2. 用同一快照出图。建议先冻结香港时间 11 月 1–22 日为分析期，输入边界为 11 月 1 日 00:00（含）至 11 月 23 日 00:00（不含）。11 月 23–24 日记录照常保留在交接包里。对最终采用的范围重算覆盖、有效 15 分钟桶和不同有雨窗口数，并在图表与报告写明范围。
3. 如需离线分析，用 Python 3.10+ 在仓库根目录执行下面一行，先创建输出目录 `runtime/`（若尚不存在），路径按下载位置调整。离线脚本可切取长区间。网页的观测与分析接口仍按最多 24 小时查询。

```sh
python3 scripts/snapshot_observations.py rainroute-hk-observations-20261124.zip --from 2026-11-01T00:00:00+08:00 --to 2026-11-23T00:00:00+08:00 --output runtime/b-baseline.json
```

小范围雨天回放可直接调用分析模块，以下示例假设 ZIP 解压到 `runtime/b-snapshot/`。

```sh
node -e "const fs=require('node:fs'); const {analyze}=require('./functions/analysis/analyze'); const data=JSON.parse(fs.readFileSync('runtime/b-snapshot/replay-20261118-pm.json','utf8')); console.log(analyze(data).corridors.map(x=>[x.profile.corridorId,x.slots.length]));"
```

### 用 Docker 做 Dashboard 联调

在单独的工作副本里用 README 的 Compose 指令启动空库。恢复前确保 Node-RED 尚未部署或已暂停，避免实时记录混入快照。用解压出的归档恢复两张表，命令在 Bash／Zsh 中执行，使用该副本自己生成的 MongoDB 凭据。

```sh
docker compose stop node-red
docker compose cp runtime/b-snapshot/rainroute-observations.mongodb.archive.gz mongo:/tmp/rainroute-observations.mongodb.archive.gz
docker compose exec -T mongo sh -ec '
  umask 077
  cfg=$(mktemp)
  trap "rm -f \"$cfg\" /tmp/rainroute-observations.mongodb.archive.gz" EXIT
  printf "password: \"%s\"\n" "$HKO_MONGO_PASSWORD" > "$cfg"
  mongorestore --config "$cfg" --host 127.0.0.1 --username hko_app --authenticationDatabase hko --gzip --archive=/tmp/rainroute-observations.mongodb.archive.gz --nsInclude "hko.rainroute_*" --stopOnError
'
```

恢复完成应得到 218,398 条交通、2,730 条雨量。联调冻结数据时，执行 `docker compose start node-red` 后打开 Node-RED 编辑器，在空 Flow 环境通过 Import 分别导入 `flows/data-access.json`、`flows/analysis.json` 和 `flows/dashboard.json`，再点 Deploy。交通与天气 Tab 保持暂停。打开 Dashboard 后手动选择 **2026-11-18 17:30–19:30（香港时间）**；冻结数据的默认「最近」区间会随当前日期滚动。

提交 PR 时记录快照 ID `observations-20261124`、最终分析范围、运行命令及代表性图表。数据 ZIP 由 Release 下载，派生结果与报告随 PR 评审。
