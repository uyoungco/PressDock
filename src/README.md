# src

## Overview

PressDock 前端 React 19 + TypeScript 6 应用源码根目录，负责浏览器/Tauri WebView 启动挂载、全局样式导入，以及按严格分层组织的路由装配、状态原子、通用组件、页面壳层、领域特性模块、基础 Hooks、查询运行时与类型化服务层。

## Interface

### 根入口文件

- `[main.tsx:ReactDOM.createRoot]` - 获取 `#root` 节点并在 `React.StrictMode` 下挂载根组件 `App`，导入全局样式 `./styles/globals.css`。
- `[vite-env.d.ts:vite/client]` - 声明 Vite 客户端构建期环境变量与静态资源（如 `?raw`）类型引用。

### 子目录契约

- [app](./app/README.md) - 根组件 `App`、`AppProviders`、Hash 路由表、鉴权/布局壳层与 Android 返回键适配。
- [atoms](./atoms/README.md) - 全局轻量 Jotai 原子（全局搜索、编辑器脏态、侧边栏展开、主题偏好）。
- [components](./components/README.md) - 跨页面通用展示组件（`common`）、主壳层导航/顶栏/状态栏（`layout`）与 27 个无业务基础 UI 原语（`ui`）。
- [constants](./constants/README.md) - 应用名称、版本号与带演示标识的本地文章状态文案常量。
- [features](./features/README.md) - 13 个按领域划分的前端核心业务特性模块。
- [hooks](./hooks/README.md) - 认证订阅、用户作用域业务查询、列偏好持久化、DataTable 组装、移动端断点与主题同步 Hooks。
- [layouts](./layouts/README.md) - 桌面端与移动端应用壳层布局及 Android 安全区/演示横幅编排。
- [lib](./lib/README.md) - TanStack Table 特性与固定列工具、浮层聚焦、平台/演示路由门控与 TanStack Query + Jotai 查询运行时。
- [pages](./pages/README.md) - 8 个路由懒加载页面入口（Articles、Channels、Dashboard、Images、Import、Login、Publish、Settings）。
- [services](./services/README.md) - CMS 适配器工厂、本地文章仓储与前端唯一类型化 Tauri IPC 客户端层。
- [types](./types/README.md) - 基于 Zod 的本地文章、CMS 文章/审核与渠道推广/图片上传领域 Schema 与类型契约。

## Invariants

- `[main.tsx:ReactDOM.createRoot]` - 应用必须在 `React.StrictMode` 下启动，统一由 `./app/App` 接管路由、查询运行时与配置就绪门禁。
- `[services/tauri/client.ts:invokeCommand]` - 前端所有后端通信必须经 `src/services/tauri/` 发起，UI 页面与组件不得直接调用 Tauri `invoke` 或 SQL。
- `[atoms/theme.ts:themeAtom]` - 仅 UI 偏好（主题、侧边栏展开、表格列偏好）允许写入 `localStorage`，业务正文、任务数据与认证/AI 密钥严禁写入 `localStorage`。

## Side Effects

- `[main.tsx:ReactDOM.createRoot]` - 向 DOM `#root` 挂载 React 应用树并加载 `./styles/globals.css`。
- 其余网络、IPC、剪贴板、DOM 观察器与 `localStorage` 偏好副作用均收敛在对应子目录契约中。

## Verification

- Run: `npm run lint && npm test && npm run build && npm run format:check`
