# src/components/layout

## Overview

`src/components/layout` 实现应用主壳层的导航元数据与核心交互组件，包括主导航菜单树、顶部工具栏（含全局搜索与 Android 路由适配）、账号/主题与退出控制以及底部运行环境状态栏。

## Interface

- **导航配置常量** `[navigation.ts:navigation]`：导出 `NavigationItem[]`，定义 7 个顶级导航项（`/dashboard`、`/channels`、`/import`、含 `quality`/`review-1`/`review-2`/`review-3` 子项的 `/articles`、`/images`、`/publish`、`/settings`）。
- **导航菜单项组件** `[NavigationItems.tsx:NavigationItems]`：`NavigationItems({ expanded = true, onExpand, onNavigate })`，按运行平台与路由可用性渲染导航链接、折叠子菜单与收起态 `Tooltip`。
- **顶部工具栏** `[TopBar.tsx:TopBar]`：`TopBar({ onMenu })`，桌面端提供菜单开关、全局文章搜索与账号控制；Android 端提供文章分类下拉切换、渠道标题与设置子页返回交互。
- **账号与主题控制器** `[AccountControls.tsx:AccountControls]`：`AccountControls({ mobile = false })`，提供浅色/深色/跟随系统主题切换、当前账号信息展示与带二次确认对话框的安全登出流程。
- **底部状态栏** `[StatusBar.tsx:StatusBar]`：`StatusBar()`，展示当前工作区数据模式（演示 Mock / 桌面 SQLite / 浏览器会话）与应用版本号 `v{APP_VERSION}`。

## Invariants

- **主题取值与退出确认守卫** `[AccountControls.tsx:choices]`、`[AccountControls.tsx:AccountControls]`、`[AccountControls.tsx:logout]`：主题值限定为 `"light" | "dark" | "system"`（移动端清空值时不覆写）；登出必须经 `Dialog` 二次确认，并按 Android / 编辑器脏状态（`editorDirtyAtom`）分支提示文案；登出严格通过 `authService.logout()` 执行，捕获 `ServiceError` 且 `code === "SESSION_CHANGED"` 时静默返回，凭据未清理或非演示模式远端登出失败分别弹出错误或警告。
- **路由可用性与演示模式隐藏规则** `[NavigationItems.tsx:NavigationItems]`：菜单项受 `routeAvailable(item.to)` 过滤，且在 `isAndroid() && isDemo()` 时显式隐藏 `/articles` 分组；`/settings` 项前固定插入 `Separator`；收起态点击含子项分组会触发 `onExpand` 并展开子组，仅 `!expanded` 时渲染 `Tooltip`。
- **状态栏展示优先级** `[StatusBar.tsx:StatusBar]`：按 `isDemo()` → `isDesktop()` → 浏览器演示的严格顺序输出工作区数据源标识。
- **顶栏路径断言与 Android 设置返回拦截** `[TopBar.tsx:TopBar]`：`articleCategories` 依赖 `navigation` 中 `/articles` 项始终包含 `children`；非 Android 全局搜索若已在 `/articles/(quality|review-[123])` 则沿用当前路径，否则跳往 `/articles/quality` 并固定附带 `title`、`current=1`、`pagesize=50`；Android 端位于 `/settings` 子页时先向 `window` 派发可取消事件 `pressdock-settings-back`，仅在 `!defaultPrevented` 时移除 `tab`/`purpose` 并返回 `/settings`。

## Side Effects

- **全局状态与业务服务调用** `[AccountControls.tsx:AccountControls]`、`[AccountControls.tsx:logout]`：读写 Jotai `themeAtom` 与重置 `editorDirtyAtom`，异步调用 `authService.logout()` 并按结果调用 `sonner` 的 `toast.error` / `toast.warning`。
- **路由导航与自定义事件** `[NavigationItems.tsx:NavigationItems]`、`[TopBar.tsx:TopBar]`：通过 `NavLink` 与 `useNavigate` 执行路由跳转，更新 `globalSearchAtom`，在 Android 设置页返回时向 `window` 派发 `pressdock-settings-back` 自定义事件，并调用外部 `onMenu`、`onExpand`、`onNavigate` 回调。

## Verification

- `npm test`
- `npm run lint`
- `npm run build`
