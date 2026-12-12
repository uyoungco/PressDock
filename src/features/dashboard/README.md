# dashboard

## Overview

实现首页仪表盘的数据汇总模型、查询编排 Hook、失败重试告警组件与最近采集记录展示卡片，串联当日采集任务与三审待办概览。

## Interface

- `[model.ts:reviewViews]` — 常量元组 `["review-1", "review-2", "review-3"] as const`，定义仪表盘汇总的三审视图列表。
- `[model.ts:summarizeHarvest]` — `summarizeHarvest(jobs: HarvestJob[]) -> { today, succeeded, active, attention, recent }`，汇总当日正式采集指标并提取最近 5 条记录。
- `[model.ts:reviewOverviewQuery]` — `reviewOverviewQuery(view: ReviewView)`，基于 `defaultQuery(view)` 生成 `pagesize` 固定为 `10` 的审核列表查询条件。
- `[model.ts:reviewOverviewLink]` — `reviewOverviewLink(view: ReviewView)`，生成 `/articles/${view}?${articleQueryParams(defaultQuery(view))}` 跳转链接。
- `[model.ts:harvestBadgeVariant]` — `harvestBadgeVariant(status: HarvestJob["status"]) -> "success" | "destructive" | "warning" | "secondary"`，将采集任务状态映射为徽章样式变体。
- `[use-dashboard.ts:useDashboard]` — 仪表盘主 Hook，返回 `{ date, harvest, stats, reviews, reviewTotal, notificationError, refreshing, refresh, openToday }`。
- `[QueryNotice.tsx:QueryNotice]` — 查询失败告警组件，接收 `{ error: string; stale?: boolean; retry: () => void; label: string }`。
- `[RecentHarvest.tsx:RecentHarvest]` — 最近采集记录卡片组件，接收 `{ jobs: HarvestJob[]; loading: boolean; error: string | null; hasData: boolean; onRetry: () => void; openToday: () => void }`。

## Invariants

- `[model.ts:summarizeHarvest]` — 统计与最近列表过滤排除 `developerMode` 为真及 `status === "debugCompleted"` 的调试任务；`active` 计入 `queued`/`running`，`attention` 计入 `waitingUser`/`waitingLogin`/`failed`/`interrupted`/`submissionUnknown`；`recent` 不修改输入数组，按 `updatedAt` 降序再按 `id` 降序截取前 5 条。
- `[model.ts:harvestBadgeVariant]` — `succeeded` 映射 `success`；`failed`/`submissionUnknown` 映射 `destructive`；`running`/`waitingUser`/`waitingLogin`/`interrupted` 映射 `warning`；其余状态映射 `secondary`。
- `[use-dashboard.ts:useDashboard]` — 仅在 `user > 0 && !isDemo()` 时启用查询；采集列表查询额外要求 `harvestNotificationsReadyAtom` 为真；`reviewTotal` 仅在三个审核视图均返回数据时求和，否则为 `null`；`stats` 在 `harvest.data` 缺失时为 `null`；`refresh()` 在未启用时早退，且仅在通知就绪时重新拉取采集数据。
- `[QueryNotice.tsx:QueryNotice]` — 固定以 `Alert variant="destructive"` 渲染；`stale` 为真时标题展示“刷新失败，保留上次数据”，否则展示“读取失败”；重试按钮提供 `aria-label="重试${label}"`。
- `[RecentHarvest.tsx:columnPreferences]` — `title` 列设置 `enableHiding: false` 不可隐藏；卡片布局（`cards`）下隐藏列设置弹窗，表格布局下以 `stretchColumnId="title"` 渲染 `DataTable`；空态仅在 `!loading && !jobs.length && hasData` 时出现。
- `[RecentHarvest.tsx:HarvestTitle]` — 标题为空时回退 `job.url`，域名经 `new URL(job.url).hostname` 解析；`[RecentHarvest.tsx:HarvestState]` 将 `error` 与 `warnings` 去空后以“；”拼接并在徽章上标注 `data-status={job.status}`。

## Side Effects

- `[use-dashboard.ts:useDashboard]` — 注册 30 秒间隔定时器（`window.setInterval(..., 30_000)`）及 `window` `focus` 事件监听以刷新本地采集日期 `localCollectionDate()`，卸载时清理；经 `useBusinessQuery` 调用 `importService.list(date)` 与 `articleService.list(query)`，并在 `openToday()` 中写入 Jotai atom `harvestDateAtom`。
- `[QueryNotice.tsx:QueryNotice]` — 点击重试按钮触发外部传入的 `retry` 回调。
- `[RecentHarvest.tsx:HarvestTitle]` — 点击标题链接阻止默认跳转并调用 `importService.openSource(job.url)` 打开原文，失败时经 `sonner` 的 `toast.error` 提示错误。
- `[RecentHarvest.tsx:RecentHarvest]` — 通过 `useColumnPreferences("dashboard-harvest", columnPreferences)` 读写列偏好，通过 `useImportLayout(true)` 绑定容器 DOM ref 监测宽度切换布局，点击跳转 `/import` 时触发 `openToday` 回调。

## Verification

- `npm test`
- `npm run lint`
- `npm run build`
