# 协作人交接指南

## 一次性准备

1. 仓库所有者在 GitHub Settings 的 Collaborators 中邀请另一位组员。本文不自动发送邀请。
2. 两人明确 A/B 姓名并同步 README、分支任务表；不根据仓库所有权推断分工。
3. clone 后阅读 README、CONTRIBUTING、数据契约和规划 PDF。
4. 使用包含 chore/bootstrap 变更的版本，按 [Docker 部署说明](deployment.md) 独立验证双容器和 HKO 示例。

## 开始预建分支的任务

在工作区干净时，依次运行（以分析分支为例）：

    git fetch origin
    git switch feat/analytics
    git merge origin/main

完成工作并提交后：

    git push -u origin feat/analytics

首次 clone 后，git switch 通常会自动跟踪同名远端分支。有歧义时显式使用 git switch --track origin/feat/analytics。已有工作提交不使用 reset 或强推覆盖。

## PR 与验收

- PR base 为 main，填写变更、Issue、验证、截图和接口影响。
- 对方检查后 Squash merge；合并后删除功能分支。
- 未开始的预建分支会落后，开工前先合并 origin/main。
- 建议 GitHub 开启合并后自动删除分支；分支保护与必需检查待首个 Actions 成功后由所有者配置。
- 权限不支持保护功能时，仍执行同伴评审约定。

## 版本与演示

GitHub Pages 尚未部署，真实 Dashboard 尚未开发。报告、截图、Flow 和 ZIP 对应同一最终版本；通过独立复现后才建立 v1.0-submission。
