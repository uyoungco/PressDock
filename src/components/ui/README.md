# src/components/ui

## Overview

`src/components/ui` 是应用的基础 UI 设计系统与交互原语层，汇总 27 个基于 shadcn/ui（Radix UI 与部分已迁移的 `@base-ui/react` 组件）、Sonner 及 TanStack Table 封装的无业务展示/交互组件。所有组件仅负责样式令牌、无障碍语义、浮层定位与交互原语，不涉及业务服务、Tauri IPC 或 SQL 访问。

## Interface

- **基础展示与表单原语** `[alert.tsx:Alert]`、`[badge.tsx:Badge]`、`[badge.tsx:badgeVariants]`、`[button.tsx:Button]`、`[button.tsx:buttonVariants]`、`[card.tsx:Card]`、`[checkbox.tsx:Checkbox]`、`[field.tsx:Field]`、`[input.tsx:Input]`、`[label.tsx:Label]`、`[separator.tsx:Separator]`、`[skeleton.tsx:Skeleton]`、`[textarea.tsx:Textarea]`：提供提示框（含 `AlertTitle`/`AlertDescription`/`AlertAction`）、徽章、按钮、卡片（含 `CardHeader`/`CardTitle`/`CardDescription`/`CardAction`/`CardContent`/`CardFooter`）、复选框、表单字段布局族（`FieldSet`/`FieldLegend`/`FieldGroup`/`Field`/`FieldContent`/`FieldLabel`/`FieldTitle`/`FieldDescription`/`FieldSeparator`/`FieldError`）、单/多行输入框、标签、分隔线与骨架屏。
- **选择器与组合框原语（Base UI）** `[combobox.tsx:Combobox]`、`[select.tsx:Select]`：基于 `@base-ui/react/combobox` 与 `@base-ui/react/select` 导出组合框系列（`Combobox`/`ComboboxValue`/`ComboboxTrigger`/`ComboboxContent`/`ComboboxInput`/`ComboboxList`/`ComboboxItem`/`ComboboxEmpty`）与泛型下拉选择器系列（`Select`/`SelectGroup`/`SelectValue`/`SelectTrigger`/`SelectContent`/`SelectLabel`/`SelectItem`/`SelectSeparator`/`SelectScrollUpButton`/`SelectScrollDownButton`）。
- **浮层、菜单与反馈原语** `[dialog.tsx:Dialog]`、`[sheet.tsx:Sheet]`、`[dropdown-menu.tsx:DropdownMenu]`、`[context-menu.tsx:ContextMenu]`、`[tooltip.tsx:Tooltip]`、`[sonner.tsx:Toaster]`：封装对话框、侧边抽屉、下拉菜单、右键菜单、悬浮提示（`TooltipProvider`/`Tooltip`/`TooltipTrigger`/`TooltipContent`）及全局 Toast 容器。
- **导航、滚动与切换原语** `[sidebar.tsx:SidebarProvider]`、`[sidebar.tsx:useSidebar]`、`[sidebar.tsx:Sidebar]`、`[scroll-area.tsx:ScrollArea]`、`[scroll-area.tsx:ScrollBar]`、`[tabs.tsx:Tabs]`、`[tabs.tsx:tabsListVariants]`、`[toggle.tsx:Toggle]`、`[toggle.tsx:toggleVariants]`、`[toggle-group.tsx:ToggleGroup]`：提供响应式侧边栏体系（含触发器、轨道、分组、菜单与骨架子组件）、双轴自定义滚动区域、选项卡与切换按钮组。
- **数据表格组件族** `[data-table.tsx:DataTable]`、`[data-table-resize-handle.tsx:DataTableResizeHandle]`、`[data-table-column-settings.tsx:DataTableColumnSettings]`：基于 TanStack Table 提供支持固定列、列宽拖拽/键盘调整、弹性拉伸列与列显隐配置的数据表格组件。

## Invariants

- **分层与纯原语边界** `[alert.tsx:Alert]`、`[data-table.tsx:DataTable]`、`[sidebar.tsx:SidebarProvider]`：目录内全部 27 个文件均不直接调用 Tauri `invoke`、SQL、业务服务或 `localStorage`，统一注入 `data-slot` 属性与 Tailwind/CVA 变体约定。
- **Base UI 浮层禁用收起与尺寸约束** `[select.tsx:Select]`、`[combobox.tsx:ComboboxContent]`：`Select` 在 `disabled` 变为真时通过 `actions.current?.close()` 强制关闭已展开弹层；`ComboboxContent` 约束最大高度与锚点宽度并支持自定义 Portal 容器。
- **字段错误去重与响应式布局** `[field.tsx:FieldError]`、`[field.tsx:Field]`：`FieldError` 优先渲染 `children`，否则对 `errors` 按 `message` 去重并在结果为空时返回 `null`；`orientation="responsive"` 依赖外层 `FieldGroup` 提供的 `@container/field-group` 容器查询上下文。
- **滚动区域隐式内容替换** `[scroll-area.tsx:ScrollArea]`：强制在 `Viewport` 启用 `disableImplicitContentElement` 并显式包裹 `flow-root` 内容节点，按 `orientation`（`vertical` / `horizontal` / `both`）按需渲染滚动条。
- **数据表格列宽、拉伸与留白规则** `[data-table.tsx:DataTable]`、`[data-table-resize-handle.tsx:DataTableResizeHandle]`、`[data-table-column-settings.tsx:DataTableColumnSettings]`：表格仅订阅 `columnPinning`/`columnSizing`/`columnVisibility`，无数据时渲染 `role="status"` 空态；仅当 `stretchColumnId` 未被手动调宽时启用弹性拉伸，非拉伸模式自动插入 `aria-hidden` 留白列防比例拉伸；拖拽/键盘列宽经 `Math.round` 夹紧在 `[minSize ?? 64, maxSize ?? 960]`；`enableHiding === false` 的列在设置菜单中不可取消隐藏且点击勾选不关闭菜单。
- **侧边栏上下文与模式互斥** `[sidebar.tsx:useSidebar]`、`[sidebar.tsx:SidebarProvider]`、`[sidebar.tsx:Sidebar]`、`[sidebar.tsx:SidebarMenuButton]`：`useSidebar` 在 `SidebarProvider` 外调用直接抛错；桌面端与移动端使用独立开关状态（`open` vs `openMobile`），`collapsible="none"` 渲染静态容器，折叠态 `Tooltip` 仅在桌面端折叠时可见。
- **切换组上下文覆盖与浮层自动 Portal** `[toggle-group.tsx:ToggleGroupItem]`、`[dialog.tsx:DialogContent]`、`[sheet.tsx:SheetContent]`、`[dropdown-menu.tsx:DropdownMenuContent]`：`ToggleGroup` 显式传入的 `variant`/`size` 覆盖子项设置；`DialogContent`、`SheetContent`、`DropdownMenuContent`、`ContextMenuContent`、`TooltipContent` 均内置 Portal 挂载（子菜单 `DropdownMenuSubContent` 不自动包裹 Portal）。

## Side Effects

- **侧边栏 Cookie 持久化与全局快捷键** `[sidebar.tsx:SidebarProvider]`：每次桌面端 `setOpen` 时写入 `document.cookie`（`sidebar_state=<openState>; path=/; max-age=604800`），并在 `useEffect` 中注册/清理 `window` `keydown` 监听以拦截 `Cmd+B` / `Ctrl+B` 切换侧边栏，同时通过 `useIsMobile()` 订阅视口变化。
- **表格实例变更与指针捕获** `[data-table.tsx:DataTable]`、`[data-table-resize-handle.tsx:DataTableResizeHandle]`、`[data-table-column-settings.tsx:DataTableColumnSettings]`：订阅 TanStack Table 状态、修改列宽与可见性配置、调用 DOM Pointer Capture API（`setPointerCapture`/`releasePointerCapture`）及 `getBoundingClientRect()`。
- **命令式弹层关闭、Portal 挂载与 Toast 宿主** `[select.tsx:Select]`、`[dialog.tsx:DialogContent]`、`[sheet.tsx:SheetContent]`、`[dropdown-menu.tsx:DropdownMenuContent]`、`[combobox.tsx:ComboboxContent]`、`[context-menu.tsx:ContextMenuContent]`、`[tooltip.tsx:TooltipContent]`、`[sonner.tsx:Toaster]`：`Select` 在禁用时命令式关闭弹层；各浮层组件向 Portal 目标挂载节点；`Toaster` 订阅全局 Sonner 通知队列。

## Verification

- `npm test`
- `npm run lint`
- `npm run build`
