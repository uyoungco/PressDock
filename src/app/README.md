# app

## Overview

`src/app` 是 PressDock 前端应用的根装配层，负责挂载应用顶层 Provider（TanStack Query、Jotai、采集事件监听、Tooltip、Toaster 与主题同步）、定义基于 Hash 路由的工作区与鉴权边界，以及在 Android WebView 环境下接管系统返回键的层级退回行为。

## Interface

- 根组件 `App`：默认导出，使用 `AppProviders` 包裹 `RouterProvider` 并挂载 `router` `[App.tsx:App]`。
- 全局 Provider 装配 `AppProviders({ children, runtime = appQueryRuntime })`：串联 `QueryClientProvider`、Jotai `Provider`、`HarvestQueryEvents`、`TooltipProvider`、`ThemeProvider` 与 `Toaster`（`richColors`、`closeButton`、跟随当前主题） `[providers.tsx:AppProviders]`。
- 路由配置 `routes` 与 Hash 路由实例 `router`（`createHashRouter(routes)`）：包含根边界 `SessionBoundary` + `RouteError`、公开路由 `/login`，以及受 `RequireSession` 与 `ConfigBoundary` 保护的 `Workspace` 子路由（索引页重定向至 `homePath()`、`/dashboard`、`/articles` 重定向至 `/articles/quality`、`/articles/quality`、`/articles/review-1`、`/articles/review-2`、`/articles/review-3`、`/import`、`/images`、`/publish`、`/settings`、`/channels`、通配 `*` 重定向至 `homePath()`） `[router.tsx:routes]` `[router.tsx:router]`。
- Android 壳层 Hook `useAndroidShell()`：在 Android 平台监听原生返回事件并协调浮层关闭、设置页内部回退与首页跳转 `[android-shell.ts:useAndroidShell]`。

## Invariants

- `useAndroidShell` 仅在 `isAndroid()` 为 `true` 时激活；处理 `pressdock-back` 按固定优先级执行：存在打开浮层（匹配 Radix `data-state="open"` 或 Base UI `data-open` 的 `dialog`/`alertdialog`/`listbox`/`menu`）时 `preventDefault` 并派发 `Escape` 键；否则非 `homePath()` 且非 `/login` 时阻止默认退后台——位于 `/settings` 时先派发可取消的 `pressdock-settings-back`，未被拦截则导航到 `settingsFallbackTarget(search)`，其余页面回退至 `homePath()`；根页面不拦截并交还原生 `[android-shell.ts:useAndroidShell]`。
- `settingsFallbackTarget(search)` 存在 `tab` 查询参数时移除 `tab` 与 `purpose` 返回 `/settings`（保留其余参数）；否则 `returnTo` 匹配 `/^articles\/(quality|review-[123])$/` 时返回 `/${returnTo}`，等于 `"import"` 时返回 `/import`，其余回退 `homePath()` `[android-shell.ts:settingsFallbackTarget]`。
- `Workspace` 在 `isAndroid() || useIsMobile()` 为真时渲染 `MobileLayout`，否则渲染 `DesktopLayout`；当 `!routeAvailable(pathname)` 时强制 `<Navigate replace to={homePath()} />` `[router.tsx:Workspace]`。
- `Workspace` 对 `/dashboard`、`/channels`、`/import`、`/articles*`、`/settings` 传入 `contentScroll="contained"`，其余路由使用 `contentScroll="page"`；全部 8 个页面组件均通过 `React.lazy` 懒加载并由 `Suspense` + `Skeleton` 兜底 `[router.tsx:Workspace]`。
- `RouteError` 区分路由响应错误（展示 `statusText`）、`Error` 实例（展示 `message`）与未知错误（展示 `"发生未知错误"`），始终提供返回 `homePath()` 的入口 `[router.tsx:RouteError]`。

## Side Effects

- `useAndroidShell` 写入并清理 `document.documentElement.dataset.platform = "android"`，在 `window` 上注册/移除 `pressdock-back` 监听，向 `document` 派发 `Escape` 键盘事件，向 `window` 派发 `pressdock-settings-back` 事件并触发 React Router `navigate` `[android-shell.ts:useAndroidShell]`。
- `AppProviders` 在 `useEffect` 中调用 `registerQueryRuntime(runtime)` 并在卸载时注销查询运行时 `[providers.tsx:AppProviders]`。
- `ThemeProvider` 调用 `useTheme()` 将主题类与 `colorScheme` 同步至文档根元素 `[providers.tsx:ThemeProvider]`。
- `Workspace` 挂载时执行 `useAndroidShell()` 与 `useDeveloperTools()` `[router.tsx:Workspace]`。

## Verification

```bash
npm test
npm run lint
npm run build
```
