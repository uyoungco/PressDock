# hooks

## Overview

`src/hooks` 提供 PressDock 前端复用的自定义 React Hooks，封装外部认证状态订阅、用户作用域受控业务查询、本地文章读取、表格列偏好持久化、TanStack DataTable 组装、移动端视口判定以及主题同步逻辑。

## Interface

- `useArticles()`：基于 `businessKeys.localArticles(user)` 调用 `articleService.getArticles()`，返回 `{ articles, loading, error, refreshing, refresh }` `[use-articles.ts:useArticles]`。
- `useAuth()`：通过 `useSyncExternalStore` 订阅 `authService.subscribe` / `authService.getSnapshot` 返回当前登录态快照 `[use-auth.ts:useAuth]`。
- `useQueryUser()` 与 `useBusinessQuery<T>(key, load, enabled = true)`：前者返回当前登录用户 `userId`（未登录为 `0`），后者结合 `atomWithQuery` 与 `businessQueriesEnabledAtom` 发起受全局开关控制的业务查询 `[use-business-query.ts:useQueryUser]` `[use-business-query.ts:useBusinessQuery]`。
- 表格列偏好工具与 Hook：类型 `TablePreferenceKey`（`"channels" | "dashboard" | "dashboard-harvest" | "articles" | "publish" | "import" | \`cms-articles-${ArticleView}\``）、接口 `PreferenceColumn`、`ColumnPreferences`、类型 `ColumnPreferencesController`、函数 `columnStorageKey(key)`（返回 `` `pressdock.table.${key}.v1` ``）、`normalizeColumnPreferences(value, columns)`与 Hook`useColumnPreferences(key, columns)` `[use-column-preferences.ts:useColumnPreferences]` `[use-column-preferences.ts:columnStorageKey]` `[use-column-preferences.ts:normalizeColumnPreferences]`。
- `useDataTable<TData>({ data, columns, preferences, getRowId, pinnedEnd, pinnedStart })`：基于 `dataTableFeatures` 构建 TanStack React Table 实例 `[use-data-table.ts:useDataTable]`。
- `useIsMobile()`：通过 `useSyncExternalStore` 监听视口宽度是否小于 `MOBILE_BREAKPOINT`（`768px`） `[use-mobile.ts:useIsMobile]`。
- `useTheme()`：结合 `themeAtom` 与系统 `prefers-color-scheme` 解析并返回实际主题 `"dark" | "light"` `[use-theme.ts:useTheme]`。

## Invariants

- `useBusinessQuery` 仅在 `enabled && get(businessQueriesEnabledAtom)` 为 `true` 时执行查询；内部 `useMemo` 仅依赖 `JSON.stringify(key)` 与 `enabled`，避免组件重渲染在相同 key 下重建查询 observer `[use-business-query.ts:useBusinessQuery]`。
- `normalizeColumnPreferences` 要求输入为非数组对象且 `version === 1`，否则回退默认结构 `{ version: 1, visibility: {}, sizing: {} }`；仅保留已声明列，`enableHiding === false` 的列忽略持久化隐藏配置，列宽仅接受有限数字并钳制在 `[minSize, maxSize]` 后四舍五入 `[use-column-preferences.ts:normalizeColumnPreferences]`。
- `useColumnPreferences` 中 `enableHiding === false` 的列可见性恒为 `true`，其余按 `preferences.visibility[id] ?? column.defaultVisible ?? true` 计算；每次 `setVisibility`/`setSizing` 更新均经 `normalizeColumnPreferences` 校验；`localStorage` 读写异常静默捕获，不阻塞内存交互 `[use-column-preferences.ts:useColumnPreferences]`。
- `useDataTable` 仅管理列可见性、列宽与起止固定列（默认空数组），不接管数据排序、筛选或服务端分页 `[use-data-table.ts:useDataTable]`。
- `useIsMobile` 服务端快照恒为 `false`，客户端以 `window.innerWidth < 768` 与 `(max-width: 767px)` 媒体查询为准 `[use-mobile.ts:useIsMobile]`。
- `useTheme` 仅在 `theme === "dark"` 或 `theme === "system"` 且系统处于暗色模式时返回 `"dark"`，其余返回 `"light"` `[use-theme.ts:useTheme]`。

## Side Effects

- `useArticles` 触发 `articleService.getArticles()` 异步加载及 `query.refetch()` `[use-articles.ts:useArticles]`。
- `useAuth` 订阅 `authService` 外部认证事件源 `[use-auth.ts:useAuth]`。
- `useColumnPreferences` 在初始化（`getOnInit: true`）与变更/重置时读写或删除 `localStorage` 键 `` `pressdock.table.${key}.v1` `` `[use-column-preferences.ts:useColumnPreferences]`。
- `useIsMobile` 在 `window.matchMedia("(max-width: 767px)")` 上注册与注销 `change` 监听 `[use-mobile.ts:subscribe]`。
- `useTheme` 在 `window.matchMedia("(prefers-color-scheme: dark)")` 上注册与注销 `change` 监听，并直接修改 `document.documentElement.classList`（切换 `"dark"`）与 `document.documentElement.style.colorScheme` `[use-theme.ts:useTheme]`。

## Verification

```bash
npm test
npm run lint
npm run build
```
