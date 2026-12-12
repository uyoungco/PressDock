# src/pages/Import

## Overview

`src/pages/Import` 实现新闻素材采集页面，依据运行平台在桌面端采集工作台（`DesktopImportWorkspace`）与 Android 移动端工作区（`MobileImportWorkspace`）之间分流，并通过控制器与表格 Hook 统一编排链接校验、幂等入队、按日查询、候选标签页选择及危险操作二次确认弹窗。

## Interface

- **页面入口组件** `[index.tsx:ImportPage]`：默认导出组件 `ImportPage()`，组合 `useImportController()` 与 `useImportTable(controller)`，按 `controller.android` 渲染移动端或桌面端工作区并统一挂载 `ImportDialogs`。
- **采集控制器 Hook** `[useImportController.ts:useImportController]`：命名导出 `useImportController()`，管理 URL 草稿、按日任务列表查询（`useBusinessQuery` + `importService.list`）、跨天自动刷新、`submit` 入队、`act` 任务操作、`selectSourceTab` 与确认弹窗状态。
- **采集表格模型 Hook** `[useImportTable.tsx:useImportTable]`：命名导出 `useImportTable(props)`，结合 `useColumnPreferences("import", importColumns)` 与 `useDataTable` 输出桌面表格与移动端卡片共享的列/行模型。
- **移动端采集工作区** `[MobileImportWorkspace.tsx:MobileImportWorkspace]`：命名导出 `MobileImportWorkspace({ controller, table })`，提供链接提交表单、日期筛选、刷新、采集设置入口与基于 `FlexRender` 的移动端任务卡片列表。
- **采集交互弹窗** `[ImportDialogs.tsx:ImportDialogs]`：命名导出 `ImportDialogs({ controller })`，渲染候选来源标签页选择弹窗与删除/CMS 核对二次确认弹窗。

## Invariants

- **分层调用与壳层边界** `[index.tsx:ImportPage]`、`[useImportController.ts:useImportController]`：不直接调用 Tauri `invoke` 或 SQL，全部采集查询与变更经 `importService`（`list`/`enqueue`/`action`/`selectSourceTab`）执行；页面入口不持有独立业务状态。
- **平台草稿隔离与查询门控** `[useImportController.ts:useImportController]`：Android 使用 Jotai `harvestUrlAtom` 持久保存 URL 草稿，桌面端仅在组件内 `useState` 维护且仅在桌面端启用 `useImportLayout`；列表查询受 `userId === 0 || notificationsReady` 门控以防漏收实时通知；仅当未显式选择历史日期时自动跟随当天日期。
- **幂等入队与操作互斥锁** `[useImportController.ts:submit]`、`[useImportController.ts:act]`、`[useImportController.ts:selectSourceTab]`、`[useImportController.ts:confirmAction]`：`submit` 先经 `importUrlSchema.safeParse` 校验并以 `submitLock` 防重入，对相同规范化 URL 在 `request.current` 中复用同一个 `crypto.randomUUID()` 直至入队成功再清空；`act` 与 `selectSourceTab` 共享 `actionLock` 与 `busyId` 互斥锁；确认弹窗仅在 `act` 返回 `true` 时关闭。
- **实时候选校验与弹窗交互锁** `[useImportController.ts:useImportController]`、`[ImportDialogs.tsx:ImportDialogs]`：`selectingTabs` 仅从当前实时 `jobs` 中匹配 `status === "waitingUser"` 且 `sourceInteraction?.kind === "selectTab"` 的任务，防止失效或换号残留；`busyId` 非空时两个弹窗均禁止关闭并锁定输入/按钮；删除确认明确保留 CMS 已有文章且仅清理本地未被草稿引用的数据，CMS 核对明确区分仅标记已添加与仅标记失败。
- **表格列偏好与能力门控** `[useImportTable.tsx:useImportTable]`、`[MobileImportWorkspace.tsx:MobileImportWorkspace]`：列偏好键固定为 `"import"`，操作列固定置末（`pinnedEnd = ["actions"]`），行 ID 取 `job.id`；Android 状态徽章覆盖全部 10 种 `HarvestJob["status"]`，操作按钮严格受 `harvestJobCapabilities(job)` 控制且删除仅终态可用；日期选择器忽略空值避免清空日期。

## Side Effects

- **跨天定时器与全局状态** `[useImportController.ts:useImportController]`：注册 30 秒 `window.setInterval` 监听 `localCollectionDate()` 跨天变更（卸载清理），读写 Jotai `harvestUrlAtom` 与 `harvestDateAtom`。
- **业务查询、缓存失效与焦点/通知** `[useImportController.ts:useImportController]`、`[useImportController.ts:submit]`、`[useImportController.ts:act]`、`[useImportController.ts:selectSourceTab]`：调用 `importService` 各方法与 `crypto.randomUUID()`，成功后通过 `invalidateBusinessQueries` 失效 `businessKeys.harvest(userId)` 与 `businessKeys.articles(userId)`，派发 `sonner` 的 `toast.success`/`toast.error`，并在提交成功后通过 `window.requestAnimationFrame` 恢复输入框焦点。
- **列偏好与页面导航** `[useImportTable.tsx:useImportTable]`、`[MobileImportWorkspace.tsx:MobileImportWorkspace]`、`[ImportDialogs.tsx:ImportDialogs]`：经 `useColumnPreferences` 读写列配置；移动端经 `<Link to="/settings?tab=harvest&returnTo=import">` 跳转采集设置；按钮与弹窗交互派发控制器操作。

## Verification

- `npm test`
- `npm run lint`
- `npm run build`
