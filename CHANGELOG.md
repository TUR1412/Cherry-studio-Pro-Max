# CherryPlus · 版本记录 / Changelog

[简体中文](README.md) · [English](README.en.md) · [Build & verification](BUILD.md)

## 3.5.5 — Windows x64 · Cherry Studio 2.2.8

### 简化模型检测，保留检查结果

- **直接检查**：恢复原版单项入口，打开窗口即可选择模型和密钥。移除「自选预检」页签和候选清单。密钥管理页的跨页多选删除、搜索和起点书签不变。
- **结果留在窗口内**：检查按钮标明密钥序号。单项成功后窗口不再自动关闭，结果显示检测时间和响应耗时。切换模型或密钥会清除上一次结果；同一条密钥被替换后会隐藏旧结果。
- **说清失败原因**：失败详情提供脱敏摘要和排查建议，区分认证、权限、计费、接口或模型、超时和服务端错误。普通 HTTP 401 不等于账号被封禁；HTTP 429 单列为请求受限，不据此判断密钥是否有效。
- **先看范围再开始**：「检测所有模型」回到左下角。开始前显示可检测模型数、密钥范围和组合数；涉及多把启用密钥时需确认范围。没有可检测模型时无法开始。原选项被停用或移除后需重新选择，不会自动扩大范围。「返回」保留单项选择和结果。
- **升级与兼容性**：支持从已识别的 3.5.4 升级。仅适配已核验的 Cherry Studio 2.2.8 Windows x64。检测仍使用原生请求流程，可能产生费用。本次未改动重试、并发、轮询或密钥热更新逻辑。

### Simpler model checks with results that stay visible

- **Check directly.** The dialog opens with the original model and key pickers. The local review tab and shortlist are gone. Cross-page deletion, search and rotation bookmarks in key management are unchanged.
- **Keep the result in view.** The action button identifies the selected key by number. A successful single check leaves the dialog open and shows the check time and latency. Changing the model or key clears the prior result. Replacing a key in place hides its old result.
- **Understand failures.** Redacted details and troubleshooting tips distinguish authentication, permissions, billing, endpoint or model errors, timeouts and server failures. A generic HTTP 401 does not establish an account ban. HTTP 429 is reported separately as a rate limit and says nothing about key validity.
- **Review the scope first.** Check all models is back at the bottom left. The dialog shows eligible models, key scope and the number of combinations. Checks with multiple enabled keys require confirmation. Checks cannot start without an eligible model. If a selected key is disabled or removed, the dialog asks you to choose again instead of widening the scope. Back preserves the single-check selection and result.
- **Upgrade and compatibility.** Recognized 3.5.4 installations can upgrade on verified Cherry Studio 2.2.8 for Windows x64. Checks still use the native request flow and may incur charges. Retry, concurrency, rotation and live key updates are unchanged.

[下载 / Download](https://github.com/TUR1412/CherryPlus/raw/refs/tags/v3.5.5/CherryPlus.exe) · [SHA-256](https://github.com/TUR1412/CherryPlus/blob/v3.5.5/SHA256SUMS) · [源码 / Source](https://github.com/TUR1412/CherryPlus/tree/v3.5.5) · [对比 / Compare](https://github.com/TUR1412/CherryPlus/compare/v3.5.4...v3.5.5)

## 3.5.4 — Windows x64 · Cherry Studio 2.2.8

[下载 / Download](https://github.com/TUR1412/CherryPlus/raw/refs/tags/v3.5.4/CherryPlus.exe) · [SHA-256](https://github.com/TUR1412/CherryPlus/blob/v3.5.4/SHA256SUMS) · [源码 / Source](https://github.com/TUR1412/CherryPlus/tree/v3.5.4) · [对比 / Compare](https://github.com/TUR1412/CherryPlus/compare/v3.5.1...v3.5.4)

本次发布包含 3.5.1 之后的三个开发版本。3.5.2 和 3.5.3 的改动随 3.5.4 一起发布。仅支持已核验的 Cherry Studio 2.2.8 Windows x64。升级前请保存工作并从系统托盘完全退出。

This release includes the 3.5.2 and 3.5.3 development milestones. It supports the verified Cherry Studio 2.2.8 build for Windows x64. Save your work and quit from the system tray before upgrading.

### 3.5.4 · 自选预检与限流提示 / Local review and rate limits

- **自选预检**可按备注、后四位、列表序号、启用池位置或区间筛选。支持拖动连选、反向缩选、Shift 区间选择、选本页、全选匹配项和选前 N 项。翻页和更改搜索条件时保留选择，选前 N 项会替换当前清单。
- **检查范围**在操作前可见。预检只查看本地已有记录，不发起联网请求。选择「用于单项检查」可缩小候选列表，仍需手动选择一把进行在线检查。全部模型检查使用独立范围，涉及多把启用密钥时需再次确认。
- **HTTP 429** 在检查结果里单列为「受限 · 未判定」，不计入普通失败数。仅凭限流无法判断密钥是否有效。

- **Local review** supports labels, masked suffixes, list positions, enabled-pool positions and ranges. Drag across rows, reverse to shrink, Shift-click, select a page, select all matches or replace the selection with the first N matches. Selections survive searches and page changes.
- **Check scope** is visible before dispatch. Local review reads existing records without sending requests. Apply the shortlist to narrow the online single-check picker, then choose one entry manually. All-model checks have a separate scope and require confirmation for multiple enabled keys.
- **HTTP 429** appears separately as rate-limited with an undetermined key status. The ordinary failure count excludes these results.

### 3.5.3 · 认证诊断与密钥管理 / Authentication and key management

- **认证诊断**区分账户不可用、暂停、封禁和原因不明的 401。模型请求或手动文本模型检查能确认归属且服务商明确返回账户状态时，标红对应项并遵循自动停用开关。普通 401 只标记为待核实，后续成功可清除提示。
- **查找与定位**支持 `#` 列表序号、`@` 当前启用池位置及组合关键词。上次起点按提供商和密钥 ID 记忆。点击定位不会改动轮询位置。
- **手动多选删除**允许跨页勾选未标红的密钥。确认前显示未标红和仍启用的数量，更改筛选会清空勾选。密钥删除无法撤销，恢复应用不会恢复密钥。
- **检查结果**增加状态筛选、分页和脱敏原因。原选项被停用或移除后需要重新选择，防止检查范围意外扩大。

- **Authentication diagnostics** distinguish an inactive, suspended or banned account from an unexplained 401. A direct provider response with reliable key attribution can flag the affected entry and honor the auto-disable setting. A generic 401 stays unconfirmed and can clear on success.
- **Search and bookmarks** support `#` list positions, `@` enabled-pool positions and combined terms. The last starting point follows its provider and key ID. Opening it leaves rotation unchanged.
- **Manual deletion** supports selections across pages, including unflagged entries. Confirmation shows the enabled and unflagged counts. Changing filters clears the selection. Restoring the application cannot recover deleted keys.
- **Check results** gain filters, pagination and redacted explanations. If the selected entry disappears or becomes disabled, the user must choose again.

### 3.5.2 · 批处理、热更新与流式预览 / Batch actions, live updates and previews

- **批量操作**在写入前复核当前范围内的异常项，跳过已变化的记录，在一次事务内更新密钥列表。密钥管理每页显示 32 项。
- **轮询起点与热更新**沿用当前提供商的原生轮询。可调整下次取用的位置。增删、替换或启停密钥后，允许安全重试的请求会重新核对候选项，已经发出的请求继续执行。
- **智能体预览**修复运行中追加文字或图片时，新草稿出现在上一段回答中的问题。错误卡片区分明确的会话限制与原因不明的访问拒绝。

- **Batch actions** recheck entries before saving, skip changed items and update the key list in one transaction. Management pages show 32 entries each.
- **Rotation and live updates** use the provider's native rotation position. Changes to the key list take effect on subsequent selections and eligible retries. In-flight requests continue.
- **Agent previews** stay with the correct reply after an intervening text or image input. Error cards distinguish explicit session restrictions from unspecified access denials.

## 3.5.1 — Windows x64 · Cherry Studio 2.2.8

[下载 / Download](https://github.com/TUR1412/CherryPlus/raw/refs/tags/v3.5.1/CherryPlus.exe) · [SHA-256](https://github.com/TUR1412/CherryPlus/blob/v3.5.1/SHA256SUMS) · [源码 / Source](https://github.com/TUR1412/CherryPlus/tree/v3.5.1)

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

[原始提交 / Original commit](https://github.com/TUR1412/CherryPlus/tree/05a643227650b31411288b20f7c9d75298bf70008827e8637aba5ff703c31659) · [原版校验值 / Original digest](https://github.com/TUR1412/CherryPlus/blob/05a643227650b31411288b20f7c9d75298bf70008827e8637aba5ff703c31659/SHA256SUMS)

```text
f725e8cdfbaecb177402932ef9e652c35f13eda9a2937e0ce2b7b9bfd9c4866e  CherryPlus.exe
```

历史提交保留供复核，不建议将旧资源封包直接写回新版。 / Preserved for comparison. Do not install an older resource archive over a newer build.
