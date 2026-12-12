# cms-articles

## Overview

实现 CMS 文章全生命周期前端功能，涵盖文章列表筛选与多布局数据表格、单篇与批量三审工作流、转渠道素材流程、基于 TipTap/ProseMirror 的文章富文本编辑工作区（含三图封面、正文粘贴/选图上传、HTML 源码编辑、链接编辑与不兼容正文只读保护模式），以及支持手动插入/拖拽重排与 AI 辅助切块的智能分页系统。

## Interface

- `[service.ts:articleService]` / `[service.ts:defaultQuery]` / `[service.ts:readArticleQuery]` / `[service.ts:articleQueryParams]` / `[service.ts:articleInput]` / `[service.ts:articleUrl]` / `[service.ts:articleImageUrl]` / `[service.ts:articleColumns]` — 文章业务服务门面、URL 查询条件双向序列化、文章详情转更新载荷、外链/展示图片 URL 归一化与 14 列配置常量。
- `[state.ts:ArticleEdit]` / `[state.ts:articleMemory]` / `[state.ts:articleEditIsDirty]` — 当前登录账号的进程内存状态管理器（编辑/转素材草稿、审核结果摘要与刷新标记、移动端列表态与筛选记忆）及脏状态判定。
- `[preview-html.ts:cleanHtml]` / `[preview-html.ts:previewHtml]` — 基于 DOMPurify 的正文 HTML 净化与保护模式静态预览净化。
- `[editor-content.ts:editorExtensions]` / `[editor-content.ts:prepareHtml]` / `[editor-content.ts:parseCompatible]` — TipTap 扩展集合、白名单与 DOM Range 分页拆段预处理、以及 ProseMirror 语义往返兼容性校验。
- `[editor-pagination.ts:readPagination]` / `[editor-pagination.ts:pagePreview]` / `[editor-pagination.ts:pageBreakShortcutLabel]` / `[editor-pagination.ts:pageBreakShortcutKeys]` — 带 `WeakMap` 缓存的分页统计、单页预览 HTML 序列化与分页快捷键常量。
- `[editor-page-break.ts:pageBreak]` / `[editor-page-break.ts:isPageBreak]` / `[editor-page-break.ts:readPageBreaks]` / `[editor-page-break.ts:insertionBoundary]` / `[editor-page-break.ts:movePageBreakAt]` / `[editor-page-break.ts:deletePageBreakAt]` / `[editor-page-break.ts:CmsPagination]` — `[!--empirenews.page--]` 分页符识别、边界计算、移动/删除事务及优先级 1000 的 TipTap 装饰/快捷键保护扩展。
- `[editor-page-break-drag.ts:createPageBreakDrag]` — 桌面端分页线指针捕获、吸附命中、边缘自动滚动与拖拽取消控制器。
- `[ai-pagination.ts:PreparedPagination]` / `[ai-pagination.ts:preparePagination]` / `[ai-pagination.ts:buildPagination]` — AI 分页预处理切块（含图注关联与标题防孤立标记）及断点校验与候选文档重组。
- `[use-article-actions.tsx:useArticleActions]` / `[use-article-review.ts:useArticleReview]` / `[use-article-review.ts:ArticleReviewController]` / `[use-article-layout.ts:useArticleLayout]` — 文章编辑/转素材/草稿恢复与离开拦截编排 Hook、审核权限/多选/单条与批量提交控制器及容器宽度响应式布局 Hook。
- `[use-article-image.tsx:useArticleImage]` / `[useEditorImageUpload.ts:imageTypes]` / `[useEditorImageUpload.ts:useEditorImageUpload]` / `[usePaginationAssistant.ts:usePaginationAssistant]` — 三图封面裁剪上传 Hook、正文粘贴/选图上传 Hook 与 AI 分页助手状态/请求取消 Hook。
- `[ArticleFilters.tsx:ArticleFilters]` / `[ArticleTable.tsx:ArticleTable]` / `[ReviewToolbar.tsx:ReviewToolbar]` / `[ReviewDialogs.tsx:ReviewDialogs]` — 文章筛选表单、`wide`/`compact`/`cards` 多布局表格（内置只读完整信息弹窗）、批量审核工具栏及全流程审核弹窗组。
- `[EditorSheet.tsx:EditorSheet]` / `[EditorToolbar.tsx:EditorToolbar]` / `[RichTextEditor.tsx:RichTextEditor]` — 桌面双栏与 Android 页签自适应编辑抽屉、双布局富文本工具栏及 TipTap 核心编辑器（懒加载）。
- `[EditorCoverGrid.tsx:EditorCoverGrid]` / `[EditorOutlinePanel.tsx:EditorOutlinePanel]` / `[EditorOutlinePanel.tsx:EditorWorkspaceSnapshot]` / `[EditorLinkDialog.tsx:EditorLinkDialog]` / `[EditorSourceDialog.tsx:EditorSourceDialog]` / `[EditorPageMenu.tsx:EditorPageMenu]` — 封面三图槽位、侧边分页大纲面板、链接编辑弹窗、HTML 源码弹窗及桌面右键插分页菜单。
- `[PaginationAssistant.tsx:PaginationAssistant]` / `[DesktopPaginationAssistant.tsx:DesktopPaginationAssistant]` / `[MobilePaginationAssistant.tsx:MobilePaginationAssistant]` — 跨端分页助手入口及桌面双栏 / 移动端单栏分页预览与调整弹窗。

## Invariants

- `[service.ts:readArticleQuery]` / `[service.ts:articleImageUrl]` — 隐藏筛选按视图强隔离（非 `quality` 强制 `nubia=false`；`review-2`/`review-3` 强制清空 `author` 与 `editor=false`）；展示图片 URL 仅接受无鉴权信息的 `https` 地址且不修改提交原值。
- `[state.ts:articleMemory]` — 所有草稿与审核摘要仅驻留内存不落盘，经 `structuredClone` 隔离引用，账号变更调用 `retainUser` 全量清空；`unconfirmed` 审核结果写入 `reviewChecks` 直到刷新核对才解除。
- `[editor-content.ts:prepareHtml]` / `[editor-content.ts:parseCompatible]` — 必须在 DOMPurify 净化前检查原始 DOM 中的禁用嵌入标签并禁止 `!important` 或非法样式，且要求 ProseMirror 语义往返签名完全一致；不兼容时拒绝可视化改写，进入只读保护模式（`[RichTextEditor.tsx:initial]` 渲染 `previewHtml` 并拦截链接跳转），保障原文不被破坏。
- `[RichTextEditor.tsx:onUpdate]` / `[RichTextEditor.tsx:useEditor]` — 关闭 `enablePasteRules` 防止改写分页标记；仅当文档与初始基线不等时输出 `cleanHtml(editor.getHTML())`，否则原样回传原始 HTML 字节；通过 `key={input.id}`（`[EditorSheet.tsx:RichTextEditor]`）隔离不同文章实例。
- `[editor-page-break.ts:insertionBoundary]` / `[editor-page-break.ts:CmsPagination]` / `[editor-page-break-drag.ts:onDown]` — 存在嵌套分页或边界任一侧无有效内容时禁止插入/移动，且自动越过紧随 `img-caption` 保持图文成组；`CmsPagination`（`priority=1000`）拦截 Backspace/Delete 防止误合并，并以 `closeHistory` 隔离撤销栈；Android、只读或 IME 组合态禁用拖拽，拖拽位移需 `>= 4px` 且文档变更即取消。
- `[ai-pagination.ts:preparePagination]` / `[ai-pagination.ts:buildPagination]` / `[usePaginationAssistant.ts:configured]` — 存在嵌套分页或正文既无文本也无图片时拒绝生成；纯图片无文本正文（`hasText: false`）跳过远程 AI 请求并直接构造 0 分页点的单页预览初稿；仅对纯文本且非 `img-caption`/署名段落按引号栈安全断句，重组后强制 `candidate.check()`；必须配置默认 `pagination` 模板与有效模型，正文或标题变化时标记初稿 `stale` 禁止应用。
- `[use-article-actions.tsx:useArticleActions]` / `[use-article-actions.tsx:save]` — 编辑与转素材严格区分协议（`articleUpdateSchema` / `articlePromoteSchema`）；桌面端自动恢复内存草稿，Android 端以 `savedDraft` 显式恢复并在冲突时弹窗确认；脏态驱动 `editorDirtyAtom` 与已登录态路由/离开拦截，通过 `gate` 互斥锁防止并发操作。
- `[use-article-review.ts:allowed]` / `[use-article-review.ts:submit]` — 仅非 `quality` 视图、已登录且角色不含 `editor` 时允许审核；发起前检查刷新提醒与关联脏草稿；提交写回校验 `epoch` 与 `userId`，IPC 不确定异常标记 `status="unconfirmed"`（`IPC_RESULT_UNCONFIRMED`）提示刷新核对而非自动重试。
- `[use-article-image.tsx:isCurrent]` / `[useEditorImageUpload.ts:pasteImages]` — 仅接受 `<= 20 MiB` 的 `image/jpeg`/`image/png`/`image/webp` 静态图片；封面上传经五重守卫防切文或会话失效后串写；正文粘贴单图剥离无关样式、图文混排仅转存内嵌图并在克隆副本预跑 `parseCompatible`，以 `closeHistory` 单事务替换；HTML 源码应用拦截 `data:/blob:/file:/filesystem:` 临时图。
- `[EditorSheet.tsx:onKeyDownCapture]` / `[EditorSheet.tsx:isAndroid]` / `[EditorToolbar.tsx:sourceLocked]` — 仅纯 `Ctrl+S`（非 IME、非子弹框冒泡、未锁定）触发表单提交；Android 页签使用 `forceMount + hidden` 保留选区与撤销栈；工具栏按钮通过 `onMouseDown` `preventDefault()` 保持选区不失焦，HTML 源码查看在保护模式下仍受 `sourceLocked` 独立允许（只读不可应用）。
- `[ArticleTable.tsx:selectionColumns]` / `[ReviewDialogs.tsx:discard]` — 仅 `review?.allowed` 时渲染多选与审核入口，仅 `quality` 视图渲染“转素材”；未保存草稿拦截弹窗采用二步放弃确认；`[EditorOutlinePanel.tsx:EditorOutlinePanel]` 标示单页 `< 80` 或 `> 420` 字预警。

## Side Effects

- `[service.ts:articleService]` / `[use-article-actions.tsx:save]` / `[use-article-review.ts:submit]` — 经 `articleIpc` 与 `channelService` 执行 Tauri IPC 请求、图片上传与外链打开；保存/审核后调用 `invalidateBusinessQueries` 刷新缓存、触发 `reportAuthenticationExpired()` 或 `sonner` `toast` 提示。
- `[state.ts:articleMemory]` / `[use-article-actions.tsx:useArticleActions]` — 读写 Jotai（`articleFiltersAtom`/`editorDirtyAtom`）与模块内存缓存，注册 `react-router-dom` `useBlocker`/`useBeforeUnload` 及跨视图 `navigate`。
- `[usePaginationAssistant.ts:usePaginationAssistant]` — 加载 `aiService.load()`，发起可中止的 `aiService.paginate` 请求，订阅 `onClientInvalidated` 并在失效/卸载时 `AbortController.abort()`。
- `[use-article-image.tsx:useArticleImage]` / `[useEditorImageUpload.ts:useEditorImageUpload]` / `[RichTextEditor.tsx:onClientInvalidated]` — 订阅会话失效通知、触发隐藏 `<input type="file">` 选择与上传、解析离屏 DOM 并派发 ProseMirror 事务。
- `[editor-page-break.ts:CmsPagination]` / `[editor-page-break-drag.ts:createPageBreakDrag]` / `[RichTextEditor.tsx:ResizeObserver]` / `[use-article-layout.ts:useArticleLayout]` — 创建原生 DOM 控件、绑定全局指针/键盘/滚动/窗口事件与 `ResizeObserver`、调度 `requestAnimationFrame` 并更新 `scrollTop`/`scrollMargin`。
- `[EditorSheet.tsx:navigator.clipboard]` / `[EditorSheet.tsx:articleService.openLink]` / `[ArticleTable.tsx:open]` — 读写系统剪贴板、调用系统浏览器打开外链，并借助 `focusOverlayContent`/`restoreTrigger` 与 `requestAnimationFrame` 管理弹层焦点与页签滚动恢复。

## Verification

- `npm test`
- `npm run lint`
- `npm run build`
