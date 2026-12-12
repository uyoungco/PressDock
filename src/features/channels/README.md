# channels

## Overview

实现 CMS 渠道素材管理（增删改、位置拖拽与按钮排序、按渠道/日期筛选分页、双端草稿留存、受租约控制的代理图片缓存与预设裁剪上传），并提供桌面端数据表/右侧编辑抽屉与移动端全屏列表/筛选 Sheet 视图。

## Interface

- `[service.ts:channelService]` — 渠道素材业务服务门面，封装 `groups`、`list`、`get`、`create`、`update`、`remove`、`order`、`upload`、`openLink`；`[service.ts:readChannelQuery]` 与 `[service.ts:channelQueryParams]` 负责 `PromoteQuery` 与 `URLSearchParams` 双向转换。
- `[draft-service.ts:channelDraftService]` — Android 端本机草稿持久化服务，暴露 `load()`、`save(user, draft)`、`clear(user)`。
- `[edit-buffer.ts:MaterialEdit]` / `[edit-buffer.ts:blankInput]` / `[edit-buffer.ts:recordInput]` / `[edit-buffer.ts:editIsDirty]` / `[edit-buffer.ts:channelEditBuffers]` — 素材编辑态模型、脏状态判定与按 `userId` 隔离的内存草稿缓冲池。
- `[query-memory.ts:channelQueryMemory]` — 按账号记录最近已提交筛选条件的内存工具（`read`/`remember`/`retainUser`/`clear`）。
- `[table-model.ts:materialColumns]` / `[table-model.ts:articleUrl]` / `[table-model.ts:materialColumnPreferences]` — 17 个素材字段定义、文章外链构造器及表格默认列偏好配置。
- `[image-permission.ts:RefreshImagePermission]` / `[image-permission.ts:ImagePermissionContext]` / `[image-permission.ts:useImagePermissionRefresh]` / `[ImagePermissionProvider.tsx:ImagePermissionProvider]` — 图片访问许可刷新回调的 React Context 与 Provider。
- `[images.ts:ImageLease]` / `[images.ts:PromoteImageCache]` / `[images.ts:promoteImages]` / `[images.ts:imageByteSize]` — 带并发限制、LRU 字节上限与引用计数租约的代理图片缓存与全局单例。
- `[upload.ts:prepareImageUpload]` — 本地图片体积/MIME 校验、浏览器解码验证与 Base64 上传载荷构造。
- `[use-channel-controller.ts:useChannelController]` — 渠道素材列表页总控 Hook，编排筛选态、分组/分页查询、滚动位置记忆、末页判断、排序准入及动作调度。
- `[use-channel-actions.tsx:useChannelActions]` — 素材 CRUD、排序状态、双端草稿恢复与路由离开拦截编排 Hook。
- `[use-material-drag.ts:useMaterialDrag]` — 桌面表格行双模式（Pointer + 原生 Drag）拖拽排序 Hook。
- `[use-material-image.tsx:useMaterialImage]` — 图片选图/粘贴、预设解析、裁剪弹窗与上传回填编排 Hook。
- `[MaterialTable.tsx:MaterialTable]` — 桌面端支持固定列与拖拽排序的渠道素材表格组件。
- `[MaterialForm.tsx:MaterialForm]` — 自适应桌面右侧 Sheet 与移动端 Dialog 的素材编辑表单组件（集成图片上传与标题优化）。
- `[MaterialImage.tsx:MaterialImage]` — 视口懒加载、租约释放、许可过期后展示失败态并在手动重试时刷新许可重新拉取及元信息展示的图片组件。
- `[MobileChannelView.tsx:MobileChannelView]` — 移动端渠道素材管理完整视图（含草稿恢复栏、排序/普通态工具栏、单列列表、分页与二级渠道筛选 Sheet）。

## Invariants

- `[service.ts:channelService]` — `list`/`create`/`update` 分别经 `promoteQuerySchema.parse` 与 `promoteInputSchema.parse` 校验；`upload` 在预处理期间若触发会话失效（`onClientInvalidated`）则抛 `ServiceError("SESSION_CHANGED")` 阻断跨账号上传；`[service.ts:readChannelQuery]` 非法时回退 `current=1, pagesize=30`。
- `[draft-service.ts:write]` — 草稿保存与清理在模块级串行队列 `queue` 中按 `structuredClone` 快照顺序执行，并校验 `expectedUser` 与会话代际 `epoch`，防止跨账号或乱序覆盖。
- `[edit-buffer.ts:channelEditBuffers]` / `[query-memory.ts:channelQueryMemory]` — 按 `userId` 严格隔离；`retainUser` 检测到换号时立即清空他账号草稿与 `channelFilterAtom`；`[edit-buffer.ts:recordInput]` 将 `publishDate` 截取为前 10 位日期；`[edit-buffer.ts:editIsDirty]` 以 JSON 深比较判定脏状态。
- `[images.ts:PromoteImageCache]` — 最大并发 4，LRU 缓存上限 Android 为 24 MiB、其他平台为 64 MiB（单图超限不入缓存但返回独立租约）；仅接受无 `username`/`password` 的 `https:` URL，需通过 `promoteImageSchema`、`byteSize` 完整性与 `Image` 宽高解码验证；会话失效递增 `epoch` 丢弃旧结果，租约 `release()` 幂等并在引用归零时吊销 `ObjectURL`。
- `[upload.ts:prepareImageUpload]` / `[use-material-image.tsx:start]` — 上传限制 `(0, 20 MiB]`；编辑表单选图/粘贴仅接受 `image/jpeg`、`image/png`、`image/webp`，回填前验证 `channel`/`subChannel` 未漂移，并通过 `generation`/`active`/`mounted`/`uploadGate` 防过期回写。
- `[table-model.ts:articleUrl]` / `[table-model.ts:materialColumnPreferences]` — 仅对正安全整数拼接 `https://mini.jnnc.com/h/${id}.html?zn=mr`；`position`/`title`/`actions` 不可隐藏，默认仅展示 `title`/`titlePic`/`titlePic2`。
- `[use-channel-controller.ts:sortReason]` — 排序要求已应用筛选的 `channel`/`subchannel`/`publishdate` 均非空、草稿与已应用查询一致、当前页无加载/错误且素材数 `>= 2`；滚动位置按 `${user}:${key}` 最多保留 30 条；删空非首页或翻到空下一页自动 `replace` 回退前页。
- `[use-channel-actions.tsx:dirty]` / `[use-channel-actions.tsx:draftReady]` — 脏态综合 `editIsDirty || sortChanged || uploading || busy` 并驱动 `editorDirtyAtom`、`useBeforeUnload` 与已登录态 `useBlocker`；`gate` 锁防 CRUD/排序并发；Android 草稿加载前或存在未处理恢复草稿时禁止新建/编辑覆盖；存在 `sortChanged` 时禁止“保留草稿并离开”。
- `[use-material-drag.ts:useMaterialDrag]` — 仅 `sorting && !busy` 启用，主指针左键位移 `>= 6px` 激活预览，落点行须同父容器且有效才调用 `onMove`；原生 `onDragStart` 会先 `reset` 接管指针态。
- `[MaterialForm.tsx:sheet]` / `[MaterialForm.tsx:onEscapeKeyDown]` — 非 Android 桌面 `channel-sheet` 以右侧 Sheet 分 4 组渲染，其余回退 Dialog；阻止外部点击关闭，且 Combobox 展开时拦截 Escape 避免连带关闭表单；切换 `channel` 清空 `subChannel`；标题优化仅回填表单不直接提交 CMS。
- `[MaterialImage.tsx:promoteImages]` / `[MaterialImage.tsx:permissionExpired]` — 进入视口 `240px` 内才申请租约并在卸载/切图/出错时释放；仅 `ServiceError("IMAGE_URL")` 标记 `permissionExpired` 并在用户手动点击“重试”时先刷新访问许可再重新拉取。
- `[MaterialTable.tsx:columns]` — 列定义、固定列（`pinnedStart`/`pinnedEnd`）与 `getRowId` 为模块级常量保持引用稳定，避免调宽卸载图片；排序态禁用列宽调整与行操作，位置列切为不可隐藏的 144px `SortCell`。
- `[MobileChannelView.tsx:closeFilter]` / `[MobileChannelView.tsx:mobile-channel-toolbar]` — 关闭筛选 Sheet 丢弃未应用草稿，二级选择态按 Escape 仅退回筛选页；排序态与普通态互斥；触控控件统一保证 `min-h-11`（44px）并适配底部 `env(safe-area-inset-bottom)`。

## Side Effects

- `[service.ts:channelService]` / `[draft-service.ts:channelDraftService]` — 调用 `cmsIpc.*` 与 Rust 命令 `channel_draft_load`/`channel_draft_save`/`channel_draft_clear`，订阅 `onClientInvalidated`。
- `[images.ts:PromoteImageCache]` / `[upload.ts:prepareImageUpload]` — 调用 `cmsIpc.image`，创建/吊销 `ObjectURL`，创建 `Image` 解码并使用 `FileReader.readAsDataURL`；会话失效自动清空缓存。
- `[use-channel-controller.ts:useChannelController]` / `[query-memory.ts:channelQueryMemory]` — 读写 `URLSearchParams`、TanStack Query 缓存与 Jotai（`channelFilterAtom`/`channelPositionsAtom`），监听并写回滚动容器 `scrollTop`，弹出 `toast.info`/`toast.warning`。
- `[use-channel-actions.tsx:useChannelActions]` — 读写 `editorDirtyAtom`、注册路由/窗口离开拦截，Android 端以 500ms 防抖及 `visibilitychange`（`hidden`）持久化本机草稿，保存后失效 `businessKeys.channels(user)` 并弹 `toast`。
- `[use-material-drag.ts:useMaterialDrag]` — 直接操作 `tr[data-material-id]` 样式与 `dataset`，调用指针捕获、`document.elementFromPoint` 及 `dataTransfer`。
- `[use-material-image.tsx:useMaterialImage]` — 订阅 `onClientInvalidated`，调用 `imagePresetsService.resolve`/`upload`，并在弹窗关闭时恢复 DOM 焦点。
- `[MaterialImage.tsx:IntersectionObserver]` — 注册 DOM `IntersectionObserver` 并通过 `promoteImages.acquire` 申请图片租约。
- `[MaterialTable.tsx:open]` / `[MaterialTable.tsx:copy]` — 调用 `channelService.openLink` 打开外链与 `navigator.clipboard.writeText` 复制内容，弹出 `toast` 反馈。

## Verification

- `npm test`
- `npm run lint`
- `npm run build`
