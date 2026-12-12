# src/pages/Channels

## Overview

`src/pages/Channels` 实现渠道素材管理页面入口，负责 URL 查询参数初始化与记忆恢复，按运行平台与视口在桌面端表格工作台与懒加载移动端视图之间切换，并统一编排筛选表单、刷新、列宽/显隐偏好、当前页排序、素材详情弹窗及新增/编辑/删除操作。

## Interface

- **页面入口组件** `[index.tsx:Channels]`：默认导出组件 `Channels()`，读取 URL `SearchParams` 与 `channelFilterAtom`；当无查询参数时重定向补齐默认或记忆查询参数，否则渲染内部工作台 `[index.tsx:ChannelResults]`。
- **主工作台编排** `[index.tsx:ChannelResults]`：内部组件 `ChannelResults()`，整合 `useChannelController`、`useColumnPreferences("channels", materialColumnPreferences)`、`ImagePermissionProvider`、`SearchableSelect`、`DataTableColumnSettings`、`MaterialTable`、分页栏、`[index.tsx:MaterialDetail]` 与 `actions.dialogs`。
- **移动端懒加载视图** `[index.tsx:MobileChannelView]`：通过 `React.lazy` 按需加载 `@/features/channels/MobileChannelView` 导出的 `MobileChannelView`。
- **素材详情弹窗** `[index.tsx:MaterialDetail]`：内部组件 `MaterialDetail({ row, onClose, onEdit })`，展示双图（`MaterialImage`）与 17 个 `PromoteField` 字段，配合空值格式化辅助函数 `[index.tsx:show]` 提供链接复制与跳转编辑入口。

## Invariants

- **分层调用约束** `[index.tsx:Channels]`、`[index.tsx:ChannelResults]`：不直接调用 Tauri `invoke` 或 SQL，全部数据获取、刷新、增删改查与排序均委托给 `useChannelController` 与 `@/features/channels/service`。
- **URL 初始化与平台默认分页** `[index.tsx:Channels]`、`[index.tsx:ChannelResults]`：当 `!params.size` 时以 `<Navigate replace />` 补齐 `channelQueryParams`（无记忆参数且在 Android 端默认 `pagesize: 20`）；`isAndroid() || useIsMobile()` 统一渲染 `MobileChannelView`，同时复用 `ImagePermissionProvider`、`MaterialDetail` 与 `actions.dialogs`。
- **筛选草稿与子渠道联动** `[index.tsx:ChannelResults]`：表单输入仅写入 `draft`，切换渠道时清空 `draft.subchannel`；子渠道选择器在 `locked || !draft.channel || groupsLoading || !!groupsError` 时禁用；提交、重置与修改 `pagesize` 均重置 `current: 1`。
- **操作锁定、排序范围与分页边界** `[index.tsx:ChannelResults]`：`locked` 为真时锁定筛选表单、刷新、列设置、新增与分页控件；存在 `sortReason` 时禁用“开始排序”，`actions.busy` 期间禁用排序确认与取消，排序仅作用于当前页且序号从 1 开始；仅填写 `publishdate` 而未选渠道/子渠道时隐藏服务端参考总数；上下页按钮严格按页边界、加载与错误态禁用。
- **详情弹窗防重与复制守卫** `[index.tsx:MaterialDetail]`、`[index.tsx:show]`：Android 端顶部优先摘要展示 5 个核心字段并在下方列表中去重过滤；点击“编辑此素材”先 `onClose()` 再 `onEdit(row)`；仅对非空的 `url`/`landUrl`/`titlePic`/`titlePic2` 渲染复制按钮，空值经 `show()` 统一显示为 `"—"`。

## Side Effects

- **路由重定向与状态读取** `[index.tsx:Channels]`：无参时触发 `<Navigate replace />`，并通过 `useAtomValue(channelFilterAtom)` 读取记忆筛选条件。
- **控制器业务调用与列偏好持久化** `[index.tsx:ChannelResults]`、`[index.tsx:MobileChannelView]`：派发 `useChannelController` 的查询、刷新、图片权限刷新、分组重试及增删改排动作，通过 `useColumnPreferences("channels", materialColumnPreferences)` 读写列偏好，并在移动端动态加载 `MobileChannelView`。
- **剪贴板写入与 Toast 提示** `[index.tsx:MaterialDetail]`：调用 `navigator.clipboard.writeText(value)` 复制链接，并按结果触发 `toast.success` 或 `toast.error`。

## Verification

- `npm test`
- `npm run lint`
- `npm run build`
