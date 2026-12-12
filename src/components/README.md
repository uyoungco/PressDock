# src/components

## Overview

`src/components` 是 PressDock 前端共享组件层根目录（不含直接业务源码），按职责垂直划分为基础 UI 原语库、跨页通用业务组件与应用外壳布局组件三层。所有子模块均严格停留在视图与交互层，不直接发起 Tauri `invoke` 或 SQL 操作。

## Subdirectories & Boundaries

- **[`common`](./common/README.md)**：跨页面复用的通用业务展示与表单组件，提供带列偏好持久化的文章表格（`ArticleTable`）、错误优先的加载占位（`LoadState`）、默认带演示标识的页头（`PageHeader`）以及具备 IME 组合输入保护与历史值回显的可搜索下拉框（`SearchableSelect`）。
- **[`layout`](./layout/README.md)**：应用外壳导航与全局控制组件，定义主导航树（`navigation`），提供按平台/演示态裁剪的导航项（`NavigationItems`）、全局搜索与 Android 返回拦截顶栏（`TopBar`）、主题切换与二次确认安全登出控制（`AccountControls`）以及运行环境状态栏（`StatusBar`）。
- **[`ui`](./ui/README.md)**：基于 shadcn/ui（Radix UI、`@base-ui/react`、Sonner）与 TanStack Table 封装的 27 个纯基础 UI 原语与数据表格组件（含 `DataTable`、`Sidebar`、`Select`、`Combobox`、`Dialog`、`Sheet` 等），统一承载样式令牌、无障碍语义、浮层 Portal 与交互原语边界。
