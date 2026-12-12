# src/components/common

## Overview

`src/components/common` 提供跨页面复用的通用业务展示与表单组件，包含带列宽/显隐偏好的文章表格、加载与错误状态占位、带演示标识的页头以及支持中文 IME 保护和历史值回显的可搜索下拉选择框。

## Interface

- **时间格式化函数** `[ArticleTable.tsx:formatDate]`：`formatDate(value: string): string`，使用 `Intl.DateTimeFormat("zh-CN")` 将时间字符串格式化为 `MM/DD HH:mm`。
- **通用文章表格** `[ArticleTable.tsx:ArticleTable]`：`ArticleTable({ articles, preferenceKey })`，接收文章列表与排除 `"channels"` 的偏好键（`Exclude<TablePreferenceKey, "channels">`），组合 `useColumnPreferences`、`useDataTable`、`DataTableColumnSettings` 与 `DataTable` 渲染文章表。
- **加载与错误占位** `[LoadState.tsx:LoadState]`：`LoadState({ loading, error, retry })`，在错误或加载状态下输出对应提示与重试操作。
- **页面头部** `[PageHeader.tsx:PageHeader]`：`PageHeader({ title, description, action, demo = true })`，渲染页面标题、描述、操作槽位以及可选演示工作区标识。
- **可搜索下拉选择框及类型** `[SearchableSelect.tsx:SearchableSelect]`、`[SearchableSelect.tsx:SelectOption]`、`[SearchableSelect.tsx:SearchableSelectProps]`：封装 Base UI `Combobox` 系列原语，提供带搜索过滤、历史值回显、禁用保护与自定义 Portal 容器的选择控件。

## Invariants

- **表格偏好键与固定列约束** `[ArticleTable.tsx:ArticleTable]`、`[ArticleTable.tsx:columnPreferences]`、`[ArticleTable.tsx:getRowId]`：`preferenceKey` 禁止为 `"channels"`；固定声明 5 列（`title`/`source`/`createdAt`/`updatedAt`/`status`），其中 `title` 列设置 `enableHiding: false` 不可隐藏；行 ID 固定取 `row.id`。
- **演示标识与来源解析** `[ArticleTable.tsx:cells]`、`[PageHeader.tsx:PageHeader]`：`article.isDemo` 为真时必须在标题旁展示“演示”标识；来源列通过 `new URL(article.source.url).hostname` 提取域名；状态徽章仅在 `status === "failed"` 时使用 `destructive` 变体；`PageHeader` 默认 `demo = true`，未显式关闭时始终展示“演示工作区”徽章。
- **错误优先于加载态** `[LoadState.tsx:LoadState]`：当 `error` 非空时优先渲染 `role="alert"`（仅传入 `retry` 时展示重试按钮）；否则 `loading` 为真时渲染 3 条 `Skeleton`；均无则返回 `null`。
- **IME 组合输入与禁用安全守卫** `[SearchableSelect.tsx:SearchableSelect]`：搜索按去空白小写子串过滤，仅在明确选中且 `!disabled && !composing.current` 时触发 `onValueChange`；若 `value` 非空且不在 `options` 中则自动在末尾追加回显项；`disabled` 为真或弹层关闭时强制清空 `query` 与 `composing` 状态；中文 IME 组合输入期间在捕获阶段拦截 Enter，触摸打开时将焦点保留在弹层容器以防弹出软键盘，非触摸打开时以 `preventScroll: true` 聚焦输入框。

## Side Effects

- **表格列偏好读写** `[ArticleTable.tsx:ArticleTable]`：经 `useColumnPreferences(preferenceKey, columnPreferences)` 读写并持久化列宽与可见性偏好。
- **回调派发与焦点控制** `[LoadState.tsx:LoadState]`、`[SearchableSelect.tsx:SearchableSelect]`：点击重试触发外部 `retry` 回调；`SearchableSelect` 通过 `useEffect` 响应 `disabled` 重置状态、执行 `inputRef.current?.focus({ preventScroll: true })` 并在选中项变更时调用 `onValueChange`。

## Verification

- `npm test`
- `npm run lint`
- `npm run build`
