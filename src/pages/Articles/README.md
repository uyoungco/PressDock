# src/pages/Articles

## Overview

`src/pages/Articles` 实现 CMS 文章管理页面，覆盖优质稿件（`quality`）及各级待审核视图（`ArticleView`）。模块根据运行平台与演示状态在 Android 演示降级提示、桌面端表格工作台与移动端懒加载卡片列表之间分流；围绕 URL 查询参数、Jotai 查询记忆、分层业务查询（`useBusinessQuery` + `articleService`）与操作控制器（`useArticleActions`），提供筛选校验、批量/单条审核、编辑、转渠道素材与原图预览能力。

## Interface

- **页面入口组件** `[index.tsx:Articles]`：默认导出组件 `Articles({ view }: { view: ArticleView })`。读取 URL `SearchParams` 与 `articleFiltersAtom`，在 Android 演示版下输出降级提示；无查询参数时重定向补全默认或记忆查询；否则按 `isAndroid()` 渲染懒加载的 `MobileArticles`（包裹 `Suspense` + `Skeleton`）或桌面端内部工作台 `[index.tsx:ArticleResults]`。
- **桌面端工作台** `[index.tsx:ArticleResults]`：内部组件 `ArticleResults({ view })`，整合 `useBusinessQuery`、`useQueryUser`、`useColumnPreferences`（键名 `cms-articles-${view}`）、`useArticleLayout` 与 `useArticleActions`，渲染 `ImagePermissionProvider`、`ArticleFilters`、`ReviewToolbar`、`DataTableColumnSettings`、`ArticleTable`、分页控件、原图预览 `Dialog` 及操作弹窗。
- **移动端懒加载入口** `[index.tsx:MobileArticles]`：通过 `React.lazy(() => import("./MobileArticles"))` 异步加载移动端文章页。
- **移动端主视图** `[MobileArticles.tsx:MobileArticles]`：默认导出组件 `MobileArticles({ view })`，消费 `useMobileArticles(view)` 并维护原图预览状态，渲染顶部筛选/刷新栏、`selection` 与 `dock` 双位置 `ReviewToolbar`、未保存草稿恢复/放弃提示、卡片列表、分页控件、`MobileArticleFilters` 与原图预览 `Dialog`。
- **移动端状态控制器** `[useMobileArticles.ts:useMobileArticles]`：命名导出 Hook `useMobileArticles(view)`，管理 URL 查询解析、分类与文章分页查询、移动端筛选草稿与滚动位置记忆（`articleMemory`）、`cmsArticleQuerySchema` 校验及 `useArticleActions`，返回视图状态与交互回调集合。
- **移动端筛选弹窗** `[MobileArticleFilters.tsx:MobileArticleFilters]`：命名导出组件 `MobileArticleFilters({ controller })`，基于 `Dialog`、`FieldGroup` 与 `SearchableSelect` 提供按视图条件显示的筛选表单、分类错误重试及重置/搜索操作。
- **移动端文章卡片** `[MobileArticleCard.tsx:MobileArticleCard]`：命名导出组件 `MobileArticleCard`，展示可选审核复选框、外链标题、元数据、主图、可折叠详情（摘要、多图、标签、推荐备注与来源链接）及底部编辑/审核/转渠道素材/更多菜单操作栏。

## Invariants

- **Android 演示版阻断** `[index.tsx:Articles]`：当 `isAndroid() && isDemo()` 为真时仅渲染降级 `Alert`，不连接 CMS 且不发起分类或文章列表查询。
- **URL 参数规范化与跨视图隔离** `[index.tsx:Articles]`：当 `params.size === 0` 时通过 `<Navigate replace />` 补齐默认或记忆参数；`MobileArticles` 与 `ArticleResults` 均绑定 `key={view}`，切换视图时强制重挂以防筛选、列表和分页状态串用。
- **分层数据访问约束** `[index.tsx:ArticleResults]`、`[useMobileArticles.ts:useMobileArticles]`：不直接调用 Tauri `invoke` 或 SQL，所有分类查询、文章列表请求与外链打开均通过 `articleService` 与 `useBusinessQuery` 完成。
- **查询校验与同参强制刷新** `[index.tsx:ArticleResults]`、`[useMobileArticles.ts:useMobileArticles]`：提交查询必须先通过 `cmsArticleQuerySchema.safeParse`，失败时以“；”拼接错误写入 `filterError` 并中止；校验通过后清空审核选中，若序列化参数与当前 `key` 相同则触发 `refresh()` 重拉，否则更新 URL 参数。
- **自动清空选中与越界页码纠正** `[index.tsx:ArticleResults]`、`[useMobileArticles.ts:useMobileArticles]`：查询 `key`、`list.dataUpdatedAt` 或当前用户变更时自动调用 `actions.review.clearSelection()`；当 `!list.isFetching && !actions.busy` 且 `applied.current > totalPages` 时，以 `replace: true` 将 URL 页码纠正至 `totalPages`。
- **移动端三态分离记忆** `[useMobileArticles.ts:useMobileArticles]`：已提交查询写入 `articleFiltersAtom`，未提交筛选草稿与列表 `scrollTop` 独立保存在 `articleMemory.mobileList(view)`；仅在已提交 `key` 变化时重置滚动位置并同步覆盖草稿，关闭弹窗保留未提交输入。
- **视图条件字段与权限锁** `[MobileArticleFilters.tsx:MobileArticleFilters]`、`[MobileArticleCard.tsx:MobileArticleCard]`、`[MobileArticles.tsx:MobileArticles]`：作者与 `editor` 筛选项仅在 `quality` / `review-1` 展示，努比亚筛选项与转渠道素材操作仅在 `quality` 展示；提交搜索固定重置 `current: 1` 并保留 `pagesize`；`busy`、加载中或出错状态下按规则锁定表单、审核栏、卡片按钮与分页按钮。
- **草稿与原文分离提示** `[MobileArticles.tsx:MobileArticles]`：仅当 `actions.savedDraft` 存在时展示恢复/放弃草稿提示，明确标注仅本次运行保留并区分文章编辑草稿与转素材草稿。

## Side Effects

- **路由重定向与动态分包加载** `[index.tsx:Articles]`：执行 `<Navigate replace />` 及动态 `import("./MobileArticles")`。
- **业务查询与刷新确认** `[index.tsx:ArticleResults]`、`[useMobileArticles.ts:useMobileArticles]`：经 `useBusinessQuery` 调用 `articleService.classes`、`articleService.list(applied)` 及 `refetch`，在手动刷新或 `refreshImagePermissions`（`throwOnError: true`）成功后调用 `articleMemory.confirmReviewRefresh(view)`。
- **状态与偏好持久化** `[index.tsx:ArticleResults]`、`[useMobileArticles.ts:useMobileArticles]`：更新 URL `SearchParams`、写入 Jotai `articleFiltersAtom`、通过 `useColumnPreferences` 读写列配置，并在移动端通过 `articleMemory.saveMobileList` 持久化筛选草稿与滚动位置。
- **DOM 滚动控制与弹窗容器挂载** `[index.tsx:ArticleResults]`、`[useMobileArticles.ts:useMobileArticles]`、`[MobileArticleFilters.tsx:MobileArticleFilters]`：桌面端在 `applied` 变化时重置 `viewport.current.scrollTop = 0`，移动端在滚动事件中记录并在 `page` 变化时恢复 `viewport.current.scrollTop`；移动端筛选弹窗绑定 `setFilterContainer` 供 `SearchableSelect` Portal 使用。
- **外链打开与消息提示** `[MobileArticleCard.tsx:MobileArticleCard]`：点击标题或来源链接异步调用 `articleService.openLink(url)`，失败时通过 `sonner` 的 `toast.error` 提示；点击图片触发原图预览，其余按钮派发编辑、审核、转渠道素材及草稿恢复/放弃动作。

## Verification

- `npm test`
- `npm run lint`
- `npm run build`
