# 本地 Docker 与 RainRoute 项目环境

课程指南要求用 Docker 运行 Node-RED、MongoDB，导入 Moodle 的 HKO Flow 并在 /ui 检查温度图。本项目把双容器、依赖和数据目录写入 Compose。macOS 使用 Docker Desktop。

## 可选启动课件示例

1. 安装并启动 Docker Desktop，或使用自带 Compose 的 Docker Engine。Mac 如果找不到 docker，可以在当前终端运行 export PATH="$HOME/.docker/bin:$PATH"。
2. 按课程指南用个人 HKU 邮箱注册或激活 Docker Hub。公开镜像通常允许匿名拉取。若需登录，由账户持有人在 Docker Desktop 或 Docker CLI 完成登录。
3. 在 RainRoute HK 仓库根目录执行以下命令。将附件路径改为自己从 Moodle 下载的文件位置。

    python3 scripts/setup_local.py --hko-flow ../HKO.Flow_e045083abbb421eafc48ed8d8b393d3b.json
    docker compose config --quiet
    docker compose up -d --build --wait
    docker compose ps

已验证版本为 Docker Desktop 4.99.0、Node-RED 4.1.0、MongoDB 8.0.38、mongodb3 2.0.1 和 Dashboard 3.6.6。Compose 和 Dockerfile 固定了对应的镜像摘要。首次构建需要下载镜像和 npm 依赖。

要部署 RainRoute 项目的三个 Tab，运行 python3 scripts/deploy_flows.py。可以用 README 的空环境方式直接部署项目。脚本用独立的随机值初始化本机 .env，并准备 runtime/node-red/ 与 runtime/mongo/。已有 .env 保留。已有 flows.json 时，脚本会停止以保护编辑器里的工作。若只需要空环境，省略 --hko-flow 参数。

Node-RED 依赖在构建镜像时安装。MongoDB 在初始化空数据目录时创建管理员与 hko 数据库的 hko_app 用户。Node-RED 通过 Compose 服务名 mongo 访问 MongoDB。数据库允许 Compose 网络内连接。Node-RED 在宿主机上监听 127.0.0.1，默认端口 1880。

## 核对 HKO 示例

- 编辑器 http://127.0.0.1:1880 应显示老师的 Flow。检查没有未知节点，部署后可点左边的两个 Inject 按钮分别触发采集和查询。
- Dashboard http://127.0.0.1:1880/ui 显示温度页面。第一个请求成功时只有少量样本。按示例默认 5 分钟轮询持续运行，随着天文台提供新观测才会形成曲线。
- 用以下命令检查 MongoDB 与 Node-RED。第二条命令在容器内使用本机生成的数据库凭据，只输出文档数量。

    docker compose logs --tail 40 node-red
    docker compose exec -T mongo mongosh --quiet --eval 'const h=db.getSiblingDB("hko"); if (!h.auth("hko_app", process.env.HKO_MONGO_PASSWORD)) quit(1); print(h.getCollection("Weather Report").countDocuments({}));'

- 用 docker compose restart 重新启动，确认历史记录数量与 Flow 仍在。docker compose stop 用于暂时停止服务，runtime/ 目录仍保留。

## 对 Moodle 文件的本地适配

脚本读取教师原件，在被 Git 忽略的 runtime/node-red/flows.json 中生成本地副本。副本将 MongoDB URI 改为 Compose 提供的环境变量，用正确的查询参数查询最近一条记录，并处理空库或无效时间。HTTP 节点直接解析 JSON，再按响应状态和更新时间判断是否写入。老师的原件保留在 Multimedia 下。课程示例使用旧版 Dashboard 的 /ui，仅用于本地环境与示例验证。

已在 Apple 芯片 Mac 验证 hello-world、双容器健康状态、HKO 观测写入、Dashboard 实际接收温度序列，以及重建容器后 MongoDB 数据保留。偶发请求失败时可通过编辑器手动触发采集，或等待下一次轮询。

实际提交时，在集成环境通过编辑器菜单 Export → All flows → Formatted → Download 导出课程项目的完整 Flow，连同 Docker 复现文件和最终报告一起提交。
