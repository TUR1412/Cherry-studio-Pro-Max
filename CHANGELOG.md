# CherryPlus · 版本记录 / Changelog

[简体中文](README.md) · [English](README.en.md) · [Build & verification](BUILD.md)

## 3.5.1 — Windows x64 · Cherry Studio 2.2.8

[下载 / Download](https://github.com/TUR1412/Cherry-studio-Pro-Max/raw/refs/tags/v3.5.1/CherryPlus.exe) · [SHA-256](SHA256SUMS) · [源码 / Source](https://github.com/TUR1412/Cherry-studio-Pro-Max/tree/v3.5.1)

### 自 3.4.6 以来

- **持续重试与 PVP 分开控制。** 临时过载、CPU 繁忙、超时和可恢复断流支持快速恢复。429 独立设置；明确的服务端冷却优先。共享额度等待不再一概当成终止条件。
- **重试进度更准确。** 区分计划等待、准备切换和已发送，显示小数秒倒计时、密钥序号与最近六条记录。未知池不显示虚假的 `1/1`。
- **仅重跑当前步骤。** 支持空回复恢复和可选无进展时限。预览在消息末尾显示；撤回残缺的草稿和未派发的本地工具参数，遇到可能已执行的远端工具或审批则停止。
- **密钥变更与协议冲突。** 发出请求前跳过已变更的旧凭据。区分 Responses 事件、客户端选择与 SDK 报告的路径；仅在安全且路由一致时尝试其他密钥。
- **密钥整理。** 新增多行及 TXT 追加导入、批内和存量去重、当前异常与历史角标、按筛选范围批量停用和二次确认删除、手动清除历史。变更前重新检查状态。
- **端点与安装。** 展示协议变更的源和目标主机；保护固定模型和预设；减少并发覆盖。安装前检查启动偏好，失败时回滚。

### Since 3.4.6

- Separate unlimited retries from PVP pacing. Recover from overload, timeouts and eligible stream interruptions. Keep 429 controls separate and respect provider deadlines. Wait on shared quota rather than treating every quota failure as terminal.
- Distinguish planned waits, pending switches and actual dispatch. Show fractional seconds, key ordinals and the six latest attempts. Unknown pools stay unknown.
- Retry one model step. Add optional empty-reply recovery, configurable idle deadlines and end-of-message previews. Withdraw partial drafts and undispatched local tool input. Stop on ambiguous remote execution or approval.
- Skip stale credentials before dispatch. Distinguish Responses events, selected protocols and SDK-reported paths. Try another key only on a compatible, replay-safe route.
- Add multiline and TXT import with deduplication. Separate current issues from historical badges. Scope batch actions to the active filter, revalidate before mutation, confirm deletion and clear history explicitly.
- Preview both endpoint hosts, protect model bindings and presets, recheck concurrent edits and roll back staged launch preferences if installation fails.

### 验证范围 / Verification scope

离线用例覆盖 Chat、智能体、Pi Durable、66 把虚拟密钥轮换、231 条模拟密钥列表、两套预览渲染器及 51 项隔离安装检查。示意图不包含实际用户界面或私有数据。

Offline cases cover Chat, Agents, Pi Durable, rotation across 66 synthetic keys, a 231-entry management fixture, both preview renderers and 51 isolated installer checks. Images are illustrations, not captures of a user's client.

## 3.4.6 — 历史版本 / Previous public snapshot

[原始提交 / Original commit](https://github.com/TUR1412/Cherry-studio-Pro-Max/tree/05a643227650b31411288b20f7c9d75298bf70008827e8637aba5ff703c31659) · [原版校验值 / Original digest](https://github.com/TUR1412/Cherry-studio-Pro-Max/blob/05a643227650b31411288b20f7c9d75298bf70008827e8637aba5ff703c31659/SHA256SUMS)

```text
f725e8cdfbaecb177402932ef9e652c35f13eda9a2937e0ce2b7b9bfd9c4866e  CherryPlus.exe
```

历史提交保留供复核，不建议将旧资源封包直接写回新版。 / Preserved for comparison. Do not install an older resource archive over a newer build.
