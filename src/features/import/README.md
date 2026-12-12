# import

## Overview

实现素材导入与网页采集的前端核心模块，涵盖采集契约与任务能力矩阵、采集业务服务与串行防抖自动保存设置仓库、全局采集事件同步与桌面端调试工具、桌面工作区 UI、任务记录单元格以及采集与 AI 处理设置面板。

## Interface

- `[contracts.ts:harvestBridgeSchema]` / `[contracts.ts:harvestSettingsSchema]` / `[contracts.ts:harvestJobSchema]` / `[contracts.ts:harvestListSchema]` / `[contracts.ts:harvestActionSchema]` / `[contracts.ts:harvestDiagnosticSchema]` / `[contracts.ts:harvestDebugSchema]` — 采集桥接状态、采集设置、采集任务（含 `verification`/`selectTab` 交互联合类型与 10 种状态）、任务列表与维护告警、任务动作及调试日志的 Zod 契约与对应 TypeScript 类型。
- `[contracts.ts:localCollectionDate]` / `[contracts.ts:harvestStatus]` — 按本地时区格式化 `YYYY-MM-DD` 采集日期，以及将 `HarvestJob` 映射为中文状态文案（含开发调试后缀）。
- `[service.ts:importService]` — 素材导入业务服务门面，封装 `bridgeStatus`、`installUserscript`、`setDeveloperMode`、`openDevtools`、`subscribeDebug`、`enqueue`、`list`、`subscribe`、`action`、`selectSourceTab`、`settings`、`settingsAutosave` 与 `openSource`。
- `[settings-service.ts:harvestSettingsService]` — 采集设置订阅与自动保存服务，暴露 `subscribe`、`getSnapshot`、`load`、`update`、`updateDays`、`setDeveloperMode`、`flush`、`withSavedSettings`、`retry`。
- `[table-model.ts:importColumns]` / `[table-model.ts:needsHarvestAttention]` / `[table-model.ts:HarvestConfirmation]` / `[table-model.ts:harvestJobCapabilities]` — 采集任务列定义、需人工关注判定、二次确认动作类型，以及桌面与移动端共用的任务操作能力矩阵。
- `[query-events.tsx:HarvestQueryEvents]` — 无 UI 渲染的全局事件桥接组件，监听采集变更通知并失效查询缓存。
- `[use-developer-tools.ts:useDeveloperTools]` — 桌面端调试 Hook，订阅 Rust 采集调试日志并绑定 `F12` 打开 DevTools。
- `[use-import-layout.ts:useImportLayout]` — `(enabled: boolean) => { ref, layout: "cards" | "compact" | "wide" }`，基于容器实时宽度返回响应式布局档位。
- `[DesktopImportWorkspace.tsx:DesktopImportWorkspace]` — 桌面端素材导入主工作区组件，根据 `layout` 在卡片视图与 `DataTable` 之间切换。
- `[ImportRecord.tsx:ImportTitle]` / `[ImportRecord.tsx:ImportStatus]` / `[ImportRecord.tsx:ImportActions]` — 采集记录的标题、状态/告警与按能力矩阵渲染的操作列组件。
- `[HarvestSettings.tsx:HarvestSettings]` — 采集与 AI 处理设置卡片组件，包含非 Android 端的 `[HarvestSettings.tsx:UserscriptConnection]` 油猴桥接状态与安装入口。
- `[import-workspace.css:.import-workspace]` — 采集工作区局部主题色、状态圆点、关注/失败左侧强调边框及 `data-import-layout="cards"` 样式作用域。

## Invariants

- `[contracts.ts:harvestBridgeSchema]` — 本机油猴桥接状态独立于采集设置，不纳入任务获取方式或处理快照；`[contracts.ts:harvestJobSchema]` 约束任务 `url` 仅允许 `http`/`https` 协议、`collectionDate` 符合 `YYYY-MM-DD`、`attempts` 为非负整数。
- `[contracts.ts:harvestSettingsSchema]` — `retentionDays` 必须为 `1..36500` 整数或 `null`，`cdpAddress` 长度 `<= 4096`，`modelConfigId` 长度 `1..100` 或 `null`；获取配置在手动重试时更新，AI/开发者模式沿用入队快照。
- `[service.ts:importService.enqueue]` / `[service.ts:importService.action]` — 入队与 `openSource` 均经 `importUrlSchema.parse` 校验；入队与 `action === "retry"` 必须先通过 `harvestSettingsService.withSavedSettings` 刷盘待保存设置，其余动作直接透传 `harvestIpc.action`。
- `[settings-service.ts:serial]` — `load`、普通防抖保存、`withSavedSettings` 与 `setDeveloperMode` 共用单一串行队列 `tail`，执行前后经 `ensureEpoch` 校验会话代际，不一致抛 `ServiceError("SESSION_CHANGED")`。
- `[settings-service.ts:saveReady]` / `[settings-service.ts:schedule]` / `[settings-service.ts:update]` — 500ms 防抖与 `writing ?? confirmed` 对比且强制以 `confirmed.developerMode` 覆盖表单值，避免旧表单覆盖开发者模式；存在 `retentionError` 或 `settingsActivity.getSnapshot().synchronizing` 为真时禁止写入（`setDeveloperMode` 抛 `ServiceError("SETTINGS_SYNC_BUSY")`）；`load` 遇到本地未保存改动时仅同步服务端 `developerMode` 保留草稿。
- `[table-model.ts:importColumns]` / `[table-model.ts:harvestJobCapabilities]` — `title`/`status`/`actions` 三列不可隐藏；`waitingUser` 下 `canSelectTab` 与 `canVerifySource` 互斥，`canCancel` 限 `queued`/`running`/`waitingUser`，`canRetry` 限 `failed`/`interrupted`/`cancelled`/`waitingLogin`，`canDelete` 限终态，`canConfirmSubmission` 限 `submissionUnknown`。
- `[query-events.tsx:HarvestQueryEvents]` — 切换登录用户时先将 `harvestNotificationsReadyAtom` 置 `false`，待 `subscribe` 完成（即使失败也记录错误并置 `true`）后放行首次读取，并通过 `active` 守卫避免卸载后泄漏。
- `[use-developer-tools.ts:useDeveloperTools]` — 仅在桌面非 Android 生效；按当前 `userId` 过滤调试事件，退出/换号/卸载时立即 `console.clear()` 防止正文跨账号泄露；`F12` 忽略 `repeat`/`isComposing`，且正文仅作为数据打印而不执行为 HTML。
- `[use-import-layout.ts:layout]` — 初始宽度 960（`wide`），忽略 `<= 0` 测量宽度，断点固定为 `<640`（`cards`）、`640..959`（`compact`）、`>=960`（`wide`）。
- `[DesktopImportWorkspace.tsx:DesktopImportWorkspace]` — `layout === "cards"` 渲染 `<article>` 卡片与 `<FlexRender>`，否则渲染 `<DataTable externalScroll density="compact" stretchColumnId="title">`；采集设置跳转路径固定为 `/settings?tab=harvest&returnTo=import`。
- `[HarvestSettings.tsx:HarvestSettings]` — Android 端隐藏 `UserscriptConnection` 与 `"cdp"` 模式（仅保留 `"webview"`）并将开发者模式文案切换为“仅处理，不提交 CMS”；`setDeveloperMode` 使用 ref 锁防重入并绕过防抖即时保存；离页 `flushOnLeave` 静默忽略 `SESSION_CHANGED`；正文整理与自动分页绑定 `aiSettings.templates` 中对应 `purpose` 且 `isDefault === true` 的默认模板。
- `[ImportRecord.tsx:ImportTitle]` / `[ImportRecord.tsx:ImportActions]` — 点击标题阻止默认导航并经 `openSource` 打开；按钮渲染严格受 `harvestJobCapabilities(job)` 驱动。
- `[import-workspace.css:.import-workspace]` — 局部校样配色限定在 `.import-workspace` 内，失败态左边框覆盖待处理警告态，并在 `prefers-reduced-motion: reduce` 下关闭过渡动画。

## Side Effects

- `[service.ts:importService]` — 调用 `harvestIpc`（`bridgeStatus`/`installUserscript`/`openDevtools`/`subscribeDebug`/`enqueue`/`list`/`subscribe`/`action`/`selectSourceTab`）与 `cmsIpc.openLink`。
- `[settings-service.ts:harvestSettingsService]` — 调用 `harvestIpc.settings`/`saveSettings`/`setDeveloperMode`，订阅 `onClientInvalidated`，使用 `setTimeout`/`clearTimeout` 执行 500ms 防抖保存并广播快照。
- `[query-events.tsx:HarvestQueryEvents]` — 订阅 `importService.subscribe`，触发 `invalidateBusinessQueries` 失效 `harvest` 与 `articles` 缓存，并更新 Jotai `harvestNotificationErrorAtom` / `harvestNotificationsReadyAtom`。
- `[use-developer-tools.ts:useDeveloperTools]` — 订阅 `authService.subscribe` 与 `importService.subscribeDebug`，监听 `window` `keydown`，调用 `importService.openDevtools`，写入/清空浏览器 `console`，失败时弹 `toast.error`。
- `[use-import-layout.ts:useLayoutEffect]` — 读取 DOM `getBoundingClientRect().width` 并注册/销毁 `ResizeObserver`。
- `[HarvestSettings.tsx:HarvestSettings]` / `[HarvestSettings.tsx:UserscriptConnection]` — 激活或 `revision` 变更时请求 `importService.settings()`、`aiService.load()` 与 `importService.bridgeStatus()`；离页时调用 `importService.settingsAutosave.flush()`；安装油猴脚本或切换开发者模式时调用服务并触发 `toast.success`/`toast.error`。
- `[ImportRecord.tsx:openSource]` — 调用 `importService.openSource(job.url)` 打开外部原文，失败时调用 `toast.error`。

## Verification

- `npm test`
- `npm run lint`
- `npm run build`
