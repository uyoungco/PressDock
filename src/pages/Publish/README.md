# src/pages/Publish

## Overview

`src/pages/Publish` 实现发布管理页面，从稿件列表中筛选待发布（`review`）稿件并展示仅用于演示失败状态的发布任务列表，同时显式声明外部 CMS 发布接口尚未接入，提供经由 `articleService` 的发布连接检查入口。

## Interface

- **发布管理页面组件** `[index.tsx:Publish]`：默认导出无 props 页面组件 `Publish()`，组合 `publishTabAtom`、`useArticles`、`demoPublishJobs`、`PageHeader`、`ArticleTable`（`preferenceKey="publish"`）、`LoadState` 与 `Tabs` 渲染“待发布稿件”和“发布任务”两个页签。
- **发布连接检查函数** `[index.tsx:publish]`：内部异步函数 `publish()`，取首条待发布稿件调用 `articleService.publishArticle(pending[0].id)` 并处理错误提示与忙碌态复位。

## Invariants

- **演示声明与禁止模拟发布成功** `[index.tsx:Publish]`：顶部横幅明确声明“发布接口尚未接入”且所有操作均不会向外部 CMS 发布文章；“发布任务”页签仅渲染 `demoPublishJobs`，明确标注“以下记录仅用于展示失败状态”及“演示 · 失败”徽章。
- **待发布筛选与加载守卫** `[index.tsx:Publish]`：仅筛选 `status === "review"` 的稿件构成 `pending` 列表；`loading` 为真时通过 `LoadState` 展示骨架屏而不渲染 `ArticleTable`；任务标题缺失时回退为 `"演示发布任务"`。
- **交互锁与空列表守卫** `[index.tsx:publish]`、`[index.tsx:Publish]`：`!pending[0]` 时 `publish()` 直接返回；“检查发布连接”按钮在 `!pending.length || busy` 时禁用；页头刷新按钮在 `refreshing` 时禁用并透传 `aria-busy={refreshing}`。
- **分层调用约束** `[index.tsx:Publish]`、`[index.tsx:publish]`：不直接调用 Tauri `invoke` 或 SQL，列表数据来自 `useArticles`，连接检查经 `articleService.publishArticle` 执行。

## Side Effects

- **发布检测与错误通知** `[index.tsx:publish]`：异步调用 `articleService.publishArticle(pending[0].id)`，捕获异常时调用 `toast.error` 提示，并在 `finally` 中复位 `busy`。
- **数据刷新与页签持久化** `[index.tsx:Publish]`：点击刷新或错误重试触发 `useArticles().refresh`；通过 Jotai `useAtom(publishTabAtom)` 读写当前激活页签（`"pending"` / `"jobs"`）。

## Verification

- `npm test`
- `npm run lint`
- `npm run build`
