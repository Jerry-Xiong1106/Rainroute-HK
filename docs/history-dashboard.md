# 构建历史 Dashboard

需要 Python 3 和 Node.js 22。从项目根目录运行以下命令。先将[正式快照 ZIP](../data/README.md) 放到 `runtime/`。Node-RED 会从其数据目录读取生成的历史汇总。独立 HTML 可直接打开，包含同一份汇总和四个回放案例。接入 MongoDB 后，Dashboard 的日期按钮还可通过原始观测接口打开所选当天的趋势。

```sh
mkdir -p runtime/node-red
python3 scripts/october_replay.py --from 2026-10-02T16:45:00+08:00 --hours 3 --output runtime/cases/october-rise-fall.json
python3 scripts/october_replay.py --from 2026-10-03T04:45:00+08:00 --hours 2 --output runtime/cases/october-weekend.json
python3 scripts/snapshot_observations.py runtime/rainroute-hk-observations-20261124.zip --from 2026-11-01T00:00:00+08:00 --to 2026-11-02T00:00:00.001+08:00 --output runtime/november-01.json
python3 scripts/october_replay.py --month --append-next-day runtime/november-01.json --output runtime/october-observations.json
python3 scripts/snapshot_observations.py runtime/rainroute-hk-observations-20261124.zip --from 2026-11-02T00:00:00+08:00 --to 2026-11-23T00:00:00+08:00 --output runtime/b-baseline.json
python3 scripts/snapshot_observations.py runtime/rainroute-hk-observations-20261124.zip --from 2026-11-18T17:30:00+08:00 --to 2026-11-18T19:30:00+08:00 --output runtime/cases/november-evening.json
python3 scripts/snapshot_observations.py runtime/rainroute-hk-observations-20261124.zip --from 2026-11-20T07:30:00+08:00 --to 2026-11-20T09:30:00+08:00 --output runtime/cases/november-morning.json
node scripts/build_history.js --observations runtime/b-baseline.json --label "项目观测快照 observations-20261124，包含项目采集与官方补录。" --additional-observations runtime/october-observations.json --cases config/history-cases.json --out runtime/node-red/rainroute-history.json
node scripts/build_demo.js runtime/rainroute-history-preview.html runtime/cases/november-evening.json runtime/node-red/rainroute-history.json
```

构建完成后，在浏览器打开 `runtime/rainroute-history-preview.html`。四个回放的配置见 [事件清单](../config/history-cases.json)。
