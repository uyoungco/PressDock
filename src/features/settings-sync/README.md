# Settings Sync (`src/features/settings-sync`)

## Overview

本模块实现全局配置同步的前端业务状态协调、设置编辑器写锁治理与根级配置就绪门禁。`activity.ts` 聚合所有活跃设置编辑器的脏/忙状态与全局同步锁，并在同步期间拦截写操作；`service.ts` 通过类型化 IPC（`settingsSyncIpc`）封装启动加载、手动同步、状态轮询、联网补传与校验失败恢复流程，并以代际号防止并发响应覆盖；`ConfigBoundary.tsx` 在配置就绪前阻断子应用渲染，并提供运行时轮询、异常横幅、诊断计数与同步恢复交互。

## Interface

- `[activity.ts:settingsActivity]`：全局设置活动存储对象，提供 `subscribe`、`getSnapshot`、`report(editor, dirty, busy)`、`remove(editor)`、`lock(synchronizing)`、`applied()`。
- `[activity.ts:useSettingsActivity]`：基于 `useSyncExternalStore` 订阅 `settingsActivity` 快照（`dirty`、`busy`、`synchronizing`、`revision`）的 React Hook。
- `[activity.ts:guardSettingsWrite]`：高阶写操作守卫函数，在 `synchronizing` 期间阻断持久化写入并抛出 `ServiceError("SETTINGS_SYNC_BUSY", ...)`。
- `[service.ts:settingsSyncService]`：配置同步业务服务单例，暴露 `subscribe`、`getSnapshot`、`start(retry = false)`、`manual()`、`refresh()`、`wake()`、`resolve()`。
- `[service.ts:syncMessage]`：纯函数 `(status: SyncStatus | null) => string`，按同步阶段与错误码映射中文状态提示文案。
- `[ConfigBoundary.tsx:ConfigBoundary]`：根级配置就绪门禁组件（`props: { children }`），未就绪时阻断子应用并展示启动/错误卡片，就绪后按需渲染缓存/协议不兼容横幅。
- `[ConfigBoundary.tsx:ConfigSyncStatus]`：配置同步状态面板组件，展示当前文案、同步诊断、手动同步按钮、校验失败恢复入口与立即补传按钮。

## Invariants

- `[ConfigBoundary.tsx:ConfigBoundary]`：当 `state.status?.ready` 为假时阻断 `children` 渲染；`phase === "restartRequired"` 时不展示重试读取按钮；仅当 `usingCache` 或 `phase === "protocolMismatch"` 时在子应用顶部渲染提示横幅。
- `[ConfigBoundary.tsx:ManualSyncButton]`、`[ConfigBoundary.tsx:RejectedChangesRecovery]`、`[ConfigBoundary.tsx:ConfigSyncStatus]`：未 `ready` 或 `phase` 处于 `["demo", "restartRequired", "waitingAuth", "failedValidation"]` 时禁用手动同步；仅 `phase === "failedValidation"` 显示恢复副本弹窗且提交期间禁止通过关闭按钮、Escape 或点击外部关闭；仅 `status.pending` 非零且 `phase` 非 `failedValidation`/`protocolMismatch`/`waitingAuth` 时显示“立即补传”。
- `[activity.ts:publish]`、`[activity.ts:guardSettingsWrite]`：`dirty` 与 `busy` 始终由 `editors` Map 实时聚合且仅在浅比较变化时通知订阅者；`synchronizing === true` 时所有经 `guardSettingsWrite` 包装的写操作必须同步抛出 `ServiceError("SETTINGS_SYNC_BUSY", ...)`。
- `[service.ts:settingsSyncService]`、`[service.ts:onClientInvalidated]`：`start()` 与 `manual()` 互斥且去重（进行中直接复用现有 Promise），任一进行中时 `refresh()` 直接跳过；所有异步操作通过单调递增的 `epoch` 与 `operation` 代际号防止过期响应覆盖新状态，客户端失效时递增代际号作废在途请求。
- `[service.ts:settingsSyncService]`：`manual()` 执行前必须确认 `settingsActivity` 非 `dirty` 且非 `busy`、`harvestSettingsService` 无 `retentionError` 且非 `modeSaving`，并先完成 `harvestSettingsService.flush()` 后再调用 `settingsSyncIpc.manual()`；仅当新状态 `successfulReads` 严格大于原值时判定远端配置已应用并调用 `settingsActivity.applied()` 递增 `revision`。
- `[service.ts:syncMessage]`：按固定优先级映射文案：`null` → `restartRequired`/`demo`/`protocolMismatch` → `!ready` 错误码 → `waitingAuth`/`AUTH_EXPIRED` → `failedValidation`（区分 `UNSUPPORTED_VERSION`）→ `uploading` → `usingCache` 错误码 → `pending` → 默认已上报。

## Side Effects

- `[ConfigBoundary.tsx:ConfigBoundary]`：挂载时调用 `settingsSyncService.start()`，注册每 2000ms 轮询 `settingsSyncService.refresh()` 的 `setInterval` 定时器，并在 `window` 上监听 `online` 事件触发 `settingsSyncService.wake()`；卸载时清理定时器与事件监听。
- `[activity.ts:onClientInvalidated]`、`[service.ts:onClientInvalidated]`：模块加载时注册全局会话失效监听，失效时清空活跃编辑器状态、重置同步锁、递增 `epoch`/`operation` 并重置同步状态为加载态。
- `[service.ts:settingsSyncService]`：通过类型化 IPC 调用 `settingsSyncIpc.start`、`manual`、`status`、`wake`、`resolve`；`manual()` 期间切换 `settingsActivity.lock(true/false)`、刷写 `harvestSettingsService.flush()` 并按需调用 `settingsActivity.applied()`；`refresh()` 与 `wake()` 捕获并消化底层异常（`refresh` 保留最近状态，`wake` 返回 `undefined`）。

## Verification

- `npm test`
- `npm run lint`
- `npm run build`
