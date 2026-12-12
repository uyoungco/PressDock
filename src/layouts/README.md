# src/layouts

## Overview

`src/layouts` 提供桌面端与移动端两套应用主壳层布局组件，统一编排侧边栏或抽屉导航、顶部工具栏、主内容滚动容器与底部状态栏，并隔离 Android 安全区、演示模式横幅与原生独立窗口启动入口。

## Interface

- **桌面端主布局** `[DesktopLayout.tsx:DesktopLayout]`：`DesktopLayout({ children, contentScroll = "page" })`，组合 `sidebarOpenAtom`、`TopBar`、`NavigationItems`、`PhotoCraftLauncher`、`StatusBar`、`ScrollArea` 与 `/settings` 跳转提示卡，渲染桌面工作区壳层。
- **移动端主布局** `[MobileLayout.tsx:MobileLayout]`：`MobileLayout({ children, contentScroll = "page" })`，组合左侧 `Sheet` 导航抽屉、`TopBar`、`NavigationItems`、`AccountControls`、`StatusBar`、`ScrollArea` 以及平台/演示状态判断（`isAndroid`/`isDemo`）。

## Invariants

- **桌面侧边栏状态与独立窗口边界** `[DesktopLayout.tsx:DesktopLayout]`：侧边栏展开与收起宽度固定为 `w-58` 与 `w-16`（受 `sidebarOpenAtom` 控制），品牌名、“编辑工作空间”标题及底部“本地优先”提示卡仅在展开态渲染；`PhotoCraftLauncher` 仅打开独立原生窗口，不接入业务路由。
- **主内容滚动模式分离** `[DesktopLayout.tsx:DesktopLayout]`、`[MobileLayout.tsx:MobileLayout]`：`contentScroll="contained"` 由子页面自行管理内部滚动（桌面端加 `p-4`，移动端仅非 Android 加 `p-2`）；默认 `"page"` 由壳层 `ScrollArea` 承接页面滚动，且 Android 端强制占满剩余高度以适配底部固定操作区。
- **Android 安全区与演示模式横幅** `[MobileLayout.tsx:MobileLayout]`：Android 端挂载 `data-mobile-shell` 并应用 `env(safe-area-inset-top)` / `env(safe-area-inset-bottom)` 安全区留白；`isDemo()` 为真时在 `TopBar` 下方固定渲染 `role="status"` 演示横幅；Android 端将 `AccountControls` 与 `StatusBar` 收纳进左侧抽屉，非 Android 移动端则在主界面底部展示 `StatusBar`。

## Side Effects

- **侧边栏与抽屉状态读写** `[DesktopLayout.tsx:DesktopLayout]`、`[MobileLayout.tsx:MobileLayout]`：桌面端通过 Jotai `useAtom(sidebarOpenAtom)` 读写侧边栏展开状态，底部卡片经 `NavLink` 跳转 `/settings`；移动端通过局部 `useState` 控制左侧 `Sheet` 抽屉开关并在导航时自动关闭。

## Verification

- `npm test`
- `npm run lint`
- `npm run build`
