# src/pages/Images

## Overview

`src/pages/Images` 实现本地图片处理工作页，负责本地静态图片（JPG/PNG/WebP）选择与体积校验，集成 `ImageProcessor` 完成裁剪与格式压缩调整，并通过 `imageService` 将处理结果另存为本地文件，同时支持导出中途取消与 Android 端文件选择回显适配。

## Interface

- **图片处理页面组件** `[index.tsx:Images]`：默认导出无 props 页面组件 `Images()`，维护选中文件 `file`、导出状态 `saving` 与 `AbortController` 引用 `save`，组合 `PageHeader`、文件选择区、空态占位、`ImageProcessor` 与导出遮罩层。
- **图片导出处理函数** `[index.tsx:exportImage]`：内部异步函数 `exportImage(result: ImageProcessorResult)`，委托 `imageService.export(result, controller.signal)` 执行另存为并处理取消保护与反馈提示。

## Invariants

- **分层服务约束** `[index.tsx:Images]`、`[index.tsx:exportImage]`：不直接调用 Tauri `invoke` 或 SQL，文件保存与导出全部通过 `imageService.export` 完成。
- **文件格式与体积守卫** `[index.tsx:Images]`：文件输入限制 `accept="image/jpeg,image/png,image/webp"`；读取选中文件后立即清空 `e.target.value = ""`；若 `!next.size || next.size > MAX_IMAGE_SIZE` 则弹出错误提示并拒绝更新 `file`。
- **导出防重入、取消与交互锁定** `[index.tsx:Images]`、`[index.tsx:exportImage]`：`save.current` 非空时直接返回防止并发导出；成功/失败提示及 `finally` 中的 `setSaving(false)` 均受 `!controller.signal.aborted` 守卫；`saving` 为真时禁用文件选择、对 `ImageProcessor` 容器设置 `inert={saving}` 并覆盖带“取消导出”按钮的遮罩；触发 `onCancel` 时重置 `file` 为 `null`。
- **Android 文件选择适配** `[index.tsx:Images]`：非 Android 显示 `PageHeader(demo={false})`；Android 端隐藏 `PageHeader`，以 `sr-only` 原生输入搭配自定义按钮及应用内文件名回显（`file?.name ?? "尚未选择图片"`），避免清空 input 值后误报未选择。

## Side Effects

- **系统导出与 Toast 反馈** `[index.tsx:Images]`、`[index.tsx:exportImage]`：调用 `imageService.export(result, controller.signal)` 触发保存流程；按校验与导出结果调用 `sonner` 的 `toast.success` / `toast.error`。
- **DOM 输入重置与中止清理** `[index.tsx:Images]`：文件 `onChange` 直接重置 `e.target.value = ""`；点击取消导出及组件卸载 `useEffect` 清理阶段调用 `save.current?.abort()` 中断未完成导出。

## Verification

- `npm test`
- `npm run lint`
- `npm run build`
