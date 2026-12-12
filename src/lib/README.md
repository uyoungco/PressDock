# lib

## Overview

`src/lib` 封装 PressDock 前端的底层基础设施与运行时原语，涵盖 TanStack Table 特性集与固定列样式计算、弹层容器防滚动聚焦、构建期平台/演示模式路由能力判定、TanStack Query + Jotai 业务查询运行时（含多用户缓存隔离与微任务去重失效队列），以及样式类名合并工具透出。

## Interface

- 表格基础能力：`dataTableFeatures`（启用 `columnPinningFeature`、`columnSizingFeature`、`columnVisibilityFeature` 与 `{ label: string; resizable?: boolean }` 列元信息）、类型 `DataTableFeatures`、`DataTableColumnDef<TData>`、`DataTableInstance<TData>` 与函数 `getColumnPinningStyle(column)` `[data-table.ts:dataTableFeatures]` `[data-table.ts:getColumnPinningStyle]`。
- 浮层焦点辅助：`focusOverlayContent(event)`，阻止默认自动聚焦并直接聚焦弹层容器本身 `[overlay-focus.ts:focusOverlayContent]`。
- 平台与演示开关：`isAndroid()`、`isDemo()`、`homePath()`、`routeAvailable(path)` `[platform.ts:isAndroid]` `[platform.ts:routeAvailable]`。
- 业务筛选与运行时原子：`channelFilterAtom`（`null`）、`channelPositionsAtom`（`{}`）、`articleFiltersAtom`（`{}`）、`harvestDateAtom`（`null`）、`harvestUrlAtom`（`""`）、`publishTabAtom`（`"pending"`）、`harvestNotificationErrorAtom`（`null`）、`harvestNotificationsReadyAtom`（`false`）、`businessQueriesEnabledAtom`（`true`） `[query-runtime.ts:channelFilterAtom]`。
- 业务查询键工厂 `businessKeys`：提供 `user`、`channels`、`channelPage`、`groups`、`articles`、`articlePage`、`classes`、`harvest`、`harvestDate`、`localArticles`，统一组织于 `["business", user, ...]` 命名空间 `[query-runtime.ts:businessKeys]`。
- 查询运行时控制：`createQueryRuntime()`、类型 `QueryRuntime`、默认实例 `appQueryRuntime`、`registerQueryRuntime(runtime)`、`resetQueryRuntime(runtime)`、`retainQueryUser(user)`、`suspendBusinessQueries()`、`clearBusinessQueries()`、`invalidateBusinessQueries(client, ...keys)` `[query-runtime.ts:createQueryRuntime]` `[query-runtime.ts:retainQueryUser]` `[query-runtime.ts:invalidateBusinessQueries]`。
- 类名合并工具：透出 `cn`（来自 `"cn"` 包） `[utils.ts:cn]`。

## Invariants

- `getColumnPinningStyle` 对固定列返回 `position: "sticky"`、`zIndex: 10` 及按 `"start"`/`"end"` 计算的 `insetInlineStart`/`insetInlineEnd`；非固定列返回 `position: "relative"`，两类均显式设置 `width: column.getSize()` `[data-table.ts:getColumnPinningStyle]`。
- `isAndroid()` 检查 `VITE_PRESSDOCK_PLATFORM === "android"`，`isDemo()` 检查 `VITE_PRESSDOCK_DEMO === "1"`；`homePath()` 在 Android 返回 `"/channels"`，其余返回 `"/dashboard"` `[platform.ts:isAndroid]`。
- `routeAvailable(path)` 在非 Android 环境恒为 `true`；在 Android 环境仅放行 `"/channels"`、`"/images"`、`"/import"`、`"/settings"` 及匹配 `/^\/articles(?:\/(?:quality|review-[123]))?$/` 的路径 `[platform.ts:routeAvailable]`。
- `createQueryRuntime` 固定查询策略为 `staleTime: Infinity`、`refetchOnWindowFocus: false`、`refetchOnReconnect: false`、`refetchInterval: false`、`queries.retry: false`、`mutations.retry: false`；`gcTime` 在 Android 为 `5 * 60 * 1000`（5 分钟），其余平台为 `Infinity`，并将 `client` 写入独立 Jotai store 的 `queryClientAtom` `[query-runtime.ts:createQueryRuntime]`。
- `registerQueryRuntime` 返回的注销回调不会移除默认单例 `appQueryRuntime` `[query-runtime.ts:registerQueryRuntime]`。
- `retainQueryUser(user)` 保证跨账号缓存零串读：当已注册运行时的 `owner !== null && owner !== user` 时先调用 `resetQueryRuntime(runtime)` 清除全部缓存与业务原子，再更新 `owner` 并启用 `businessQueriesEnabledAtom = true` `[query-runtime.ts:retainQueryUser]`。
- `resetQueryRuntime` 清空该 `client` 的待合并失效队列、调用 `client.clear()`、将所有业务原子与 `globalSearchAtom` 复位并置 `owner = null`；`suspendBusinessQueries` 置 `businessQueriesEnabledAtom = false`、取消在途查询并对 `["business"]` 执行 `refetchType: "none"` 的仅标脏失效；`clearBusinessQueries` 对全部运行时重置并关闭查询开关 `[query-runtime.ts:resetQueryRuntime]` `[query-runtime.ts:suspendBusinessQueries]` `[query-runtime.ts:clearBusinessQueries]`。
- `invalidateBusinessQueries` 基于按 `QueryClient` 隔离的 `WeakMap` 队列按 `JSON.stringify(key)` 去重，在微任务批次内并发执行 `client.invalidateQueries({ queryKey }, { cancelRefetch: false })`，批次执行期间新增的 key 会通过循环继续补刷，结束后清理队列 `[query-runtime.ts:invalidateBusinessQueries]`。

## Side Effects

- `focusOverlayContent` 调用 `event.preventDefault()` 及 `HTMLElement.focus({ preventScroll: true })` 变更 DOM 焦点 `[overlay-focus.ts:focusOverlayContent]`。
- `isAndroid` 与 `isDemo` 读取 Vite 构建期环境变量 `import.meta.env.VITE_PRESSDOCK_PLATFORM` 与 `import.meta.env.VITE_PRESSDOCK_DEMO` `[platform.ts:isAndroid]`。
- `query-runtime.ts` 修改模块级 `runtimes` 集合与 `refreshQueues` WeakMap，操作 `QueryClient` 缓存/在途请求并变更 Jotai store 内的业务与搜索原子状态 `[query-runtime.ts:resetQueryRuntime]`。

## Verification

```bash
npm test
npm run lint
npm run build
```
