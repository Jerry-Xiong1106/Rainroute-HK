# A 的报告材料草稿 · 数据、系统与复现

## 项目数据

本项目采集政府开放数据。官方来源、可追溯的监测点和样本见 docs/sources.md。HKO 提供分区雨量窗口，TD 提供 30 秒探测器观测。五条走廊采用狮子山隧道公路南行 TDS10010、屯门公路汀九段西行 TDS90022、观塘道西行 AID07108、告士打道东行 TDSIEC10003 和薄扶林道东行 TDSSPWR10001。C4/C5 为后加监测点，跨走廊比较取共同观测时段。

## 处理与持久化

Node-RED 对天气每 5 分钟、对交通每 1 分钟发送请求。天气保留 18 区响应中的五个项目目标区与真实时间窗口。交通核验探测器 ID 和车道 valid 标志，速度按速度有效的正车辆数加权。零车辆假如没有速度样本，speedKmh 保留 null。存储在 hko 数据库的 rainroute_weather、rainroute_traffic、rainroute_runs，和课件的 Weather Report 集合分开。

雨量按来源、区与窗口起止 upsert。交通按来源、探测器、方向和窗口结束 upsert。MongoDB 的 _id 强制业务键唯一，并给查询增加时间索引。日志记录轮询成功、失败和最近源时间。UTC 写入，界面转香港时间。

## 部署与复现

使用 Docker Compose 启动 Node-RED 和 MongoDB，编辑器与 Dashboard 通过本地端口访问。运行 setup_local.py 生成本机凭据与绑定目录，通过 deploy_flows.py 部署 A 的三个 Tab。启动与接口详见 README 和 docs/data-contract.md。部署脚本保留其他 Tab。

## 写入最终报告前补齐

从真实查询记录补正式分析起止日期、各走廊有效样本、雨量和交通缺口。原始 30 秒路段代表点具有局部性。分区雨量非沿线精确测量。地形、植被当前仅作背景。
