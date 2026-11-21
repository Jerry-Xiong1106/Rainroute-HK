# RainRoute HK 项目约定

- 本项目文件、代码、规划、导出物和临时产物统一放在 /Users/harin/Documents/Work/Multimedia 下。不要再向原课程目录写入项目内容。
- 以 README.md、docs/data-contract.md 和 docs/b-handoff.md 为当前交接依据。docs/branch-plan.md 和规划 PDF 保存最初的分工。
- A 主责采集、存储、部署；B 主责分析、展示、报告。修改共享接口必须同步 docs/data-contract.md 和样例。
- 不虚构路段 ID、观测值、历史数据、GIS 数值或研究结论。缺失值显式表达。
- 不同时修改完整 Node-RED flows.json；按模块导出，保持节点 ID 稳定，最终从集成环境统一导出。
- 不提交凭据、数据库卷、个人身份资料或大批原始数据。
- GitHub 只使用 main 与短期功能分支；工作提交 PR，附实际验证证据。
- 只为已完成并通过复现的提交创建 v1.0-submission，不在初始化阶段创建该标签。
