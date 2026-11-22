# RainRoute HK 样本演示

在仓库根目录运行 `node scripts/build_demo.js`，打开生成的 `demo/index.html`。可在本地直接打开，或交给静态主机部署。页面展示仓库已有的真实样本，保留 C1–C5、时段切换、原始车速点核对和共同期对比。样本日期以页面查询区间和每个监测点的观测时间为准。

实时联调由 Node-RED 提供，路径为 `/rainroute/dashboard`。静态演示无需启动 MongoDB，也不会访问实时接口。地图需要能访问 Leaflet 和 OpenStreetMap，监测点列表可离线使用。
