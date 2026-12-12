# PhotoCraft (`src/features/photocraft`)

## Overview

本模块提供独立图片工具 PhotoCraft 的前端侧边栏启动入口与业务服务封装。`service.ts` 将 `photoCraftService` 映射到类型化 IPC 模块 `photoCraftIpc`；`PhotoCraftLauncher.tsx` 仅在原生运行时渲染启动按钮，支持展开/折叠两种侧边栏外观，并负责并发点击防护与错误提示。

## Interface

- `[service.ts:photoCraftService]`：导出 PhotoCraft 服务常量，直接映射 `@/services/tauri/photocraft` 中的 `photoCraftIpc`（提供 `open()` 启动方法）。
- `[PhotoCraftLauncher.tsx:PhotoCraftLauncher]`：导出侧边栏启动按钮组件（`props: { expanded: boolean }`），展开态显示图标与 `"PhotoCraft"` 文本标签，折叠态显示图标并在右侧提供 Tooltip 提示。

## Invariants

- `[PhotoCraftLauncher.tsx:PhotoCraftLauncher]`：仅在原生运行时（`isAppRuntime()` 为真）渲染入口，非原生运行时直接返回 `null`。
- `[PhotoCraftLauncher.tsx:open]`：通过 `opening` ref 同步拦截同帧或进行中的重复点击，同时以 `pending` 状态驱动按钮 `disabled` 与 `aria-busy`，并在 `finally` 中无条件复位 `opening.current` 与 `pending`；独立窗口复用由 Rust 侧按固定标识保证。
- `[service.ts:photoCraftService]`、`[PhotoCraftLauncher.tsx:open]`：遵循独立工具隔离与分层约束，UI 仅经 `photoCraftService` 间接调用类型化 IPC，不接入素材、图片处理或 CMS 业务数据。

## Side Effects

- `[PhotoCraftLauncher.tsx:open]`：点击按钮调用 `photoCraftService.open()`（转发至 `photoCraftIpc`）向原生层请求打开或复用 PhotoCraft 独立窗口。
- `[PhotoCraftLauncher.tsx:open]`：启动失败时调用 `sonner` 的 `toast.error()` 展示错误信息（`Error` 实例展示 `error.message`，其余回退为 `"无法打开 PhotoCraft"`）。

## Verification

- `npm test`
- `npm run lint`
- `npm run build`
