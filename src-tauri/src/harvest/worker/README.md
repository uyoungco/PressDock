# harvest/worker

## Overview

实现采集子系统的核心服务、常驻后台异步工作器与多阶段处理流水线：`HarvestService` 统一管理任务入队、用户交互操作、启动历史清理门控、前后台中断门控与单活任务上下文；`start` 启动常驻后台循环，结合会话代际轮询、前后台监听与取消信号顺序调度任务并落库终态；`Context` 封装取消/恢复原语、CDP/标签页状态与开发者模式脱敏调试事件上报；`pipeline::process` 负责“来源采集 → HTML 清洗与 CMS 格式化 → AI 元数据 → AI 正文整理 → AI 自动分页 → 提交 CMS（或开发者模式本地止步）”的检查点复用与错误回退执行。

## Interface

- `[context.rs:Stop]`：`pub(super) enum Stop { None, Cancel, Session, Background }`，活动任务中断原因。
- `[context.rs:Context]`：`pub(in crate::harvest) struct Context`，活动任务运行时上下文，持有 `id`、`user_id`、`generation`、`source_mode`、`source_interaction`、`selected_tab`、`cdp_client`、`cdp_target`、`developer_mode`、`attempt`、`cancelled` 与 `resume`。
- `[context.rs:changed]`：`pub(crate) fn changed(app: &AppHandle)`，向 `"main"` 窗口发射 `"harvest-changed"` 状态变更事件。
- `[context.rs:Context::trace]` / `[context.rs:Context::error]`：在开发者模式且非 Android 平台向 `"main"` 窗口发送脱敏后的 `"harvest-debug"` 调试或错误诊断事件。
- `[context.rs:Context::progress]` / `[context.rs:Context::title]` / `[context.rs:Context::warning]`：持久化更新任务阶段、标题或告警，按需输出调试日志并广播 `"harvest-changed"`。
- `[mod.rs:HarvestService]`：`pub struct HarvestService`，采集服务状态容器，管理 `started`、`cleanup_done`、`background_epoch`、`foreground`、`wake`、`active`、`maintenance_warning`、非 Android 的 `source_ready` 与 `cdp` 缓存。
- `[mod.rs:HarvestService::new]` / `[mod.rs:HarvestService::new_pending_cleanup]`：构造 `HarvestService`（`new` 仅用于 `#[cfg(test)]` 且默认清理完成；`new_pending_cleanup` 默认等待启动清理）。
- `[mod.rs:HarvestService::enqueue]` / `[mod.rs:HarvestService::enqueue_if_ready]`：桌面 IPC 与油猴 HTTP 共用入队入口（`enqueue_if_ready` 仅桌面/测试编译，清理未完成时返回 `BRIDGE_STARTING`），执行演示版拦截、清理门控、会话代际校验、Android 校验、加锁入队与唤醒 worker。
- `[mod.rs:HarvestService::is_cleanup_done]` / `[mod.rs:HarvestService::wait_cleanup]` / `[mod.rs:HarvestService::wait_cleanup_for_session]`：查询与等待启动历史清理完成（后者复验 `CmsService::ensure_generation`）。
- `[mod.rs:HarvestService::maintenance_warning]` / `[mod.rs:HarvestService::set_maintenance_warning]`：读写启动历史清理失败产生的维护告警。
- `[mod.rs:HarvestService::set_foreground]`：`#[cfg(any(target_os = "android", test))]` 更新前后台状态，切后台时递增 `background_epoch` 并向当前活动任务发送 `Stop::Background`。
- `[mod.rs:HarvestService::source_event]`：记录 Webview 来源窗口调试事件，在 `"source.window.destroyed"` 时唤醒 `context.resume`。
- `[mod.rs:HarvestService::stop]`：停止当前采集活动（Android 关闭 webview、发送 `Stop::Session`、关闭活动 `cdp_client` 及缓存 `cdp::Browser`）。
- `[mod.rs:HarvestService::decorate_jobs]`：将内存中活动任务的 `source_interaction` 合并到同用户且处于 `Status::WaitingUser` 的任务视图。
- `[mod.rs:HarvestService::select_source_tab]`：校验 `WaitingUser` 与 `SourceMode::Cdp` 后委托 `cdp::select_tab` 绑定目标标签页。
- `[mod.rs:HarvestService::action]`：处理 `Action::Cancel`、`Action::Delete`、`Action::Show`、`Action::Resume` 及透传至 `Database::harvest_action` 的其他任务动作。
- `[mod.rs:start]`：`pub fn start(app: AppHandle)`，幂等启动常驻采集后台异步 worker 循环。
- `[pipeline.rs:Outcome]`：`pub(super) enum Outcome { Created(Option<String>), DebugCompleted }`，区分 CMS 创建成功与开发者模式本地完成。
- `[pipeline.rs:process]`：`pub(super) async fn process(app, context, stored) -> Result<Outcome, HarvestError>`，执行完整分段采集流水线。

## Invariants

- `[mod.rs:HarvestService::enqueue]` / `[pipeline.rs:process]`：演示版（`cfg!(feature = "android-demo")`）直接返回 `"DEMO_ONLY"`，禁止访问来源站、CMS 或 AI。
- `[mod.rs:HarvestService::enqueue]` / `[mod.rs:HarvestService::enqueue_if_ready]` / `[mod.rs:HarvestService::action]` / `[mod.rs:HarvestService::select_source_tab]`：启动历史清理完成前禁止读写任务表（需经 `wait_cleanup_for_session`）；油猴桥接 `enqueue_if_ready` 立即返回 `"BRIDGE_STARTING"` 而非阻塞。
- `[mod.rs:HarvestService::enqueue]` / `[mod.rs:HarvestService::action]` / `[mod.rs:start]`：会话代际与账号强隔离——写入前经 `cms.run_async_if_generation` / `run_if_generation` / `ensure_generation` 校验；worker 领取后复核 `user == job.user_id`（变化记为 `Status::Interrupted`），运行期每 250ms 轮询 `cms.ensure_generation`。
- `[mod.rs:HarvestService::enqueue]` / `[mod.rs:HarvestService::action]` / `[pipeline.rs:process]`：Android 入队 URL 必须为 `https`，入队、`Action::Retry` 与 `process` 均须通过 `ensure_mobile_source`；`foreground` 在 Android 初始为 `false`、桌面端为 `true`。
- `[mod.rs:HarvestService::set_foreground]` / `[mod.rs:start]`：切后台递增 `background_epoch` 并触发 `Stop::Background`；worker 登记 `active` 后复核 `background_epoch` 与 `foreground` 防止快切漏中断。
- `[mod.rs:HarvestService::action]` / `[mod.rs:start]`：`Action::Cancel` 先在会话锁内持久取消再通知活动任务；worker 登记 `active` 后复核数据库状态仍为 `Status::Running`；`Action::Delete` 禁止删除仍在 `active` 中的任务；`Action::Resume` 在等待 `SourceInteraction::SelectTab` 时拒绝恢复；CDP 模式下 `Action::Show` 要求已选定 `cdp_target`。
- `[mod.rs:outcome_status]`：`Stage::Submitting` 阶段出现非 `"CMS_REMOTE" | "CMS_FORBIDDEN" | "AUTH_EXPIRED"` 错误一律映射为 `Status::SubmissionUnknown`（防止盲目重试导致重复投稿）；`"AUTH_EXPIRED" | "SESSION_CHANGED"` 映射 `Status::WaitingLogin`；`"HARVEST_CANCELLED"` 映射 `Status::Cancelled`；`"HARVEST_BACKGROUND"` 映射 `Status::Interrupted`；其余映射 `Status::Failed`。
- `[pipeline.rs:Outcome]` / `[pipeline.rs:process]`：`options.developer_mode` 为真时在调用 `harvest_submitting` 前返回 `Outcome::DebugCompleted`，绝不调用 CMS 创建文章接口，也不产生 `Submitting`/`SubmissionUnknown` 状态。
- `[context.rs:Context::trace]` / `[context.rs:Context::error]` / `[mod.rs:HarvestService::enqueue]` / `[pipeline.rs:process]`：调试日志依据任务快照 `developer_mode` 控制（Android 永不输出），载荷经 `crate::error::redact` 脱敏，`diagnostic` 经 `Diagnostic::sanitized` 脱敏，且 `cdp_address` 不写入 `enqueue` 与 `start` 调试事件。
- `[pipeline.rs:process]`：检查点复用与原文不可变——`stored.prepared` 存在时跳过采集至分页；`stored.raw` 不可变复用；`stored.formatted` 独立复用；`stored.organized` 仅在开启 `ai_organize_body` 且快照与检查点均满足 `contract_version == 2` 且 `input_html == organization_input` 时复用。
- `[pipeline.rs:process]`：AI 步骤回退边界——元数据仅透传 `"AUTH_EXPIRED" | "SESSION_CHANGED" | "HARVEST_STORAGE"`；正文整理仅透传上述与 `"AI_STORAGE" | "AI_CREDENTIAL_STORE" | "HARVEST_CANCELLED" | "AI_CANCELLED"`（回退时仍持久化 `OrganizationCheckpoint`）；自动分页仅透传上述及 `"AI_STORAGE" | "HARVEST_CANCELLED" | "AI_CANCELLED"`，其余异常均回退保留原结果并记录告警。
- `[mod.rs:start]`：通过 `HarvestService::started.swap(true, SeqCst)` 保证后台 worker 仅启动一次。

## Side Effects

- `[context.rs:changed]` / `[context.rs:Context::trace]` / `[context.rs:Context::error]` / `[mod.rs:HarvestService::enqueue]` / `[mod.rs:HarvestService::action]`：向 `"main"` 窗口发射 `"harvest-changed"` 与（非 Android 开发者模式下）`"harvest-debug"` Tauri 事件。
- `[context.rs:Context::progress]` / `[context.rs:Context::title]` / `[context.rs:Context::warning]`：写入 SQLite（`harvest_progress`、`harvest_title`、`harvest_warning`）并广播变更事件。
- `[mod.rs:HarvestService::enqueue]`：读写 SQLite（Android 读取 `harvest_settings`、执行 `harvest_enqueue`），获取 `AiService::operations` 异步锁，唤醒 `service.wake` 并广播变更。
- `[mod.rs:HarvestService::stop]`：Android 下关闭采集 webview（`webview::close`），发送 `Stop::Session`，关闭活动 `cdp_client` 及缓存 `cdp::Browser`。
- `[mod.rs:HarvestService::select_source_tab]` / `[mod.rs:HarvestService::action]`：读写 SQLite（`harvest_settings`、`harvest_view`、`harvest_cancel`、`harvest_delete`、`harvest_action`），通过 CDP 绑定或聚焦标签页或显示采集窗口（`webview::show`），唤醒 `context.resume` / `service.wake`。
- `[mod.rs:start]`：通过 `tauri::async_runtime::spawn` 启动常驻后台任务；执行 SQLite 历史清理（`harvest_cleanup`）、轮询领取（`harvest_claim`）、查询（`harvest_view`）与终态落库（`harvest_finish`）；每 250ms 轮询会话代际；每轮任务结束调用 `webview::release`；异常写 stderr（`eprintln!`）。
- `[pipeline.rs:process]`：调用 `source::collect` 抓取外部网页；读写 SQLite（`harvest_save_raw`、`harvest_save_result`、`ai_execution_snapshot`、`harvest_save_organized`、`harvest_submitting`）；调用 CMS HTTP 接口（`cms.harvest_format`、`/api/Util/FormatContent` 与 `cms.harvest_submit`）；调用 AI 服务（`content::metadata`、`organization::organize`、`pagination::paginate`）。

## Verification

在 `src-tauri` 目录下执行：

```bash
cargo test --locked
```
