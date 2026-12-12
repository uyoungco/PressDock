# src/pages/Dashboard

## Overview

`src/pages/Dashboard` 实现应用工作台首页，展示当日日期、统计口径说明、演示模式隔离提示或真实采集与 CMS 三级待审核概览卡片、异常/维护提醒、近期采集任务列表及高频功能快捷入口。

## Interface

- **工作台首页组件** `[index.tsx:Dashboard]`：默认导出无 props 页面组件 `Dashboard()`，消费 `useDashboard()` 返回的 `date`、`stats`、`harvest`、`reviews`、`reviewTotal`、`refreshing`、`refresh`、`openToday` 与 `notificationError`，结合 `isDemo()`、`RecentHarvest`、`QueryNotice`、`reviewOverviewLink` 及 `./dashboard.css` 渲染首页。

## Invariants

- **分层数据约束** `[index.tsx:Dashboard]`：不直接调用 Tauri `invoke` 或 SQL，所有采集统计、CMS 待审核查询与通知异常状态均由 `useDashboard()` 统一提供。
- **演示模式显式标识与统计隔离** `[index.tsx:Dashboard]`：`isDemo()` 为真时展示“演示工作区”徽章与“演示模式 · Mock 数据”提示框，明确声明不连接真实 CMS 且不展示真实业务统计，同时隐藏统计口径弹窗按钮、禁用刷新按钮，不渲染业务概览卡片、异常通知与 `RecentHarvest`。
- **指标空值、单位与异常标记** `[index.tsx:Dashboard]`：指标为 `undefined` 或 `null` 时展示 `"—"` 且省略单位；`cms` 卡片单位固定为“篇”，其余为“条”；`attention` 卡片仅在值非零时标记 `data-attention={true}` 并显示提示圆点；三级待审核明细缺失时文案回退为 `"—"`、`aria-label` 回退为“未读取”。
- **待审核错误聚合与日期防偏移** `[index.tsx:Dashboard]`：仅聚合存在 `review.error` 的审核级别（映射“一级/二级/三级”）并仅在错误非空时渲染 `QueryNotice`，以 `reviewTotal !== null` 判断 `stale`；星期计算固定拼接 `${date}T12:00:00` 后格式化，避免跨时区日期漂移。

## Side Effects

- **查询刷新与重试** `[index.tsx:Dashboard]`：经 `useDashboard()` 拉取数据；点击刷新调用 `refresh()`，`QueryNotice` 重试遍历出错的审核项调用 `review.refetch()`，`RecentHarvest` 重试调用 `harvest.refetch()`。
- **路由导航与样式导入** `[index.tsx:Dashboard]`：通过 `Link` 导航至 `/import`（点击触发 `openToday()`）、`reviewOverviewLink(review.view)`、`/articles` 与 `/channels`；模块级直接导入 `./dashboard.css`。

## Verification

- `npm test`
- `npm run lint`
- `npm run build`
