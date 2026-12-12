# Images (`src/features/images`)

## Overview

本模块提供本地图片检视、裁剪、缩放、格式转换、体积压缩与导出能力，同时支持独立页面双栏工作区与素材/文章配图弹窗紧凑模式两种呈现形态。模块内部由领域契约（`model.ts`）、面向类型化 IPC 的业务服务与原图缓存管理（`service.ts`）、Reducer 驱动的处理状态 Hook（`use-image-processing.ts`）、缩放平移画布（`ImageCanvas.tsx`）以及编辑器组件与样式契约（`ImageProcessor.tsx`、`CompactImageEditor.tsx`、`image-processor.css`）构成，处理全程不覆盖原始图片。

## Interface

- `[index.ts:ImageProcessor]`：统一重导出主入口组件 `ImageProcessor` 及公开类型 `ImageFormat`、`ImageProcessorPreset`、`ImageProcessorResult`、`ImageProcessorProps`。
- `[model.ts:MAX_IMAGE_SIZE]`、`[model.ts:imageFormatSchema]`、`[model.ts:ImageProcessorProps]`、`[model.ts:imageProcessMetaSchema]`、`[model.ts:imageFileName]`：定义图片限制常量与 MIME 映射（`MAX_IMAGE_SIZE` 20 MiB、`MAX_IMAGE_PIXELS` 2400 万、`MAX_IMAGE_SIDE` 16384、`IMAGE_MIMES`）、格式/尺寸/预设/IPC 元数据 Zod Schema 与类型（含 `imageSizeSchema`、`imagePresetSchema`、`imageInspectionMetaSchema`、`imageOutputMetaSchema`），以及安全文件名生成 `imageFileName(image, format)` 与字节标签 `imageSizeLabel(bytes)`。
- `[service.ts:imageService]`：图片处理业务服务，提供 `inspect(image, signal?)`、`release(image?)`、`process(image, options, preset?, signal?)`、`export(result, signal?)`。
- `[use-image-processing.ts:useImageProcessing]`：图片编辑与处理状态 Hook `(image, info, preset)`，返回 `settings`、`crop`、`zoom`、`processed`、`resultView`、`busy`、`error` 及 `changeSettings`、`changeDimension`、`changeCrop`、`invalidate`、`reset`、`setZoom`、`showResult`、`process`。
- `[ImageCanvas.tsx:ImageCanvas]`：画布缩放后平移容器组件（`props: { viewportRef, width, height, bounds, viewKey, children }`），支持空格拖拽、鼠标中键拖拽与方向键平移。
- `[CompactImageEditor.tsx:EditableImageSettings]`、`[CompactImageEditor.tsx:CompactImageEditor]`：弹窗紧凑版图片编辑纯受控表单组件与可编辑字段类型，包含参数锁定态、放大告警、错误详情二级弹框与底部操作栏。
- `[ImageProcessor.tsx:ImageProcessor]`：顶层图片处理器容器，负责预设校验、原图检视与资源生命周期管理，并在检视就绪后渲染默认工作区或弹窗紧凑编辑器。
- `[image-processor.css:.image-processor-dialog]`：定义图片处理器与桌面素材/文章配图弹框共享的样式类（`.image-processor`、`.image-transparency`、`.channel-image-dialog`、`.article-image-processing-dialog`、`.image-dialog-*`），并消费定义于 `src/styles/globals.css` 的主题变量 `--image-canvas-background`、`--image-warning-background`、`--image-warning-foreground`。

## Invariants

- `[model.ts:imageSizeSchema]`、`[model.ts:imageProcessMetaSchema]`、`[model.ts:imageFileName]`：宽高必须为 `1..16384` 正整数且总像素 ≤ 2400 万；文件大小与体积上限须在 `(0, 20 MiB]` 之间；质量 `quality` 为 `60..100` 整数；归一化裁剪框 `crop` 落在 `[0, 1]`、宽高 `> 0` 且 `x + width <= 1.000001`、`y + height <= 1.000001`；`imageFileName` 清洗 ASCII 控制字符与非法路径字符、去除原后缀并截断至 100 字符后拼接 `-processed.<ext>`。
- `[service.ts:readBytes]`、`[service.ts:optionsWithPreset]`、`[service.ts:imageService]`、`[service.ts:retainOrReleaseSource]`：拒绝空 Blob 或超过 20 MiB 的图片，中止统一抛出 `ServiceError("IMAGE_CANCELLED", "图片处理已取消")`；`optionsWithPreset` 校验并强制请求参数与预设锁定字段一致；`process` 优先复用 `cachedSources` 中的 `sourceId`，仅在后端抛出 `IMAGE_CACHE_MISS` 时删除缓存重传字节；返回结果必须通过 MIME、格式、字节长度、体积上限与目标尺寸严格后置断言；请求在途若发生换图、取消或显式释放，递增 `imageTokens` 阻止写入过期缓存并立即释放新返回的 `sourceId`。
- `[use-image-processing.ts:reduce]`、`[use-image-processing.ts:useImageProcessing]`：默认质量为 `90`，存在 `preset.size` 时默认启用 `resize` 与 `cropping` 并按目标宽高比居中初始化裁剪框；修改参数或裁剪框时重置预览为 `idle`，开启 `resize` 联动开启 `cropping`；`process` 具备单飞防重入保护（`operation.current`）与 `version` 代际校验，预设 `maxBytes` 优先于手填 `maxKiB`；进入结果视图或切换视图时 `zoom` 重置为 `null`。
- `[ImageCanvas.tsx:ImageCanvas]`：仅在超出视口边界（`canPan`）时允许平移，平移偏移量钳制于 `[-(width - bounds.width + 48) / 2, +(width - bounds.width + 48) / 2]`（纵向同理），`viewKey` 变更自动归零，不破坏子元素百分比裁剪坐标。
- `[CompactImageEditor.tsx:CompactImageEditor]`、`[ImageProcessor.tsx:ImageProcessor]`、`[ImageProcessor.tsx:ProcessorEditor]`：锁定预设字段以只读/禁用态呈现；启用 `resize` 时锁定裁剪开关与目标宽高比；画质滑块仅在 `format !== "png"` 时显示；预设校验失败时阻断 `imageService.inspect`；按 `JSON.stringify(preset)` 与 `image` 重建编辑态；仅 `processed && !busy` 允许确认（Android 默认布局下主按钮在未处理时先触发 `process()`）；放大判定 `resize && Number(width) > info.width * (cropping ? crop.width / 100 : 1)` 触发清晰度告警；自适应缩放限制在 `[0.01, compact ? 8 : 1]`，手动缩放限制在 `[0.01, 8]`。
- `[image-processor.css:.image-dialog-workspace]`：视口高度 ≤ 720px 时自动压缩弹框头尾高度，宽度 ≤ 900px 时将右侧参数栏由 `272px` 收窄至 `248px`。

## Side Effects

- `[service.ts:onClientInvalidated]`、`[service.ts:operation]`、`[service.ts:imageService]`：模块初始化注册客户端失效监听，失效时清空 `cachedSources`/`imageTokens`、中止所有在途 `AbortController` 并异步调用 `imagesIpc.release?.(null)` 清理 Rust 缓存；每次操作生成 UUID 任务 ID，通过 `imagesIpc.inspect`/`process`/`export`/`release`/`cancel` 与 Rust 交互，并读取 `Blob.arrayBuffer()` 及构造输出 `File`/`Blob`。
- `[use-image-processing.ts:useImageProcessing]`：变更参数、裁剪、重置、显式失效或组件卸载时递增 `version` 并调用 `operation.current?.abort()` 中止在途处理请求。
- `[ImageProcessor.tsx:ImageProcessor]`、`[ImageProcessor.tsx:useBlobUrl]`、`[ImageProcessor.tsx:ProcessorEditor]`：挂载与图片变更时调用 `imageService.inspect` 并订阅 `onClientInvalidated`，取消/换图/卸载时中止请求并调用 `imageService.release?.(image)`；通过 `URL.createObjectURL` / `URL.revokeObjectURL` 管理预览 Object URL；通过 `ResizeObserver` 监听视口尺寸并在清理时 `disconnect()`；顶层导入 `react-image-crop/dist/ReactCrop.css` 与 `./image-processor.css`。
- `[ImageCanvas.tsx:ImageCanvas]`：在捕获阶段拦截空格键、方向键与指针拖拽事件，调用 `focus({ preventScroll: true })`、`setPointerCapture` 与 `releasePointerCapture` 控制交互焦点与指针捕获。
- `[image-processor.css:.image-dialog-canvas-pan]`：在 `.image-processor` 作用域覆写 `react-image-crop` 样式，并在平移态通过 `!important` 设置 `grab`/`grabbing` 光标。

## Verification

- `npm test`
- `npm run lint`
- `npm run build`
