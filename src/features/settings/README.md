# Settings (`src/features/settings`)

## Overview

本模块提供系统设置的框架基础设施，包括 7 个设置模块的清单定义、桌面端与移动端草稿/忙碌状态上报上下文、跨路由导航与窗口卸载防护，以及桌面端弹窗编辑器（含未保存草稿二次确认与焦点恢复）和移动端全模态编辑器容器。

## Interface

- `[modules.ts:settingsModules]`：只读设置模块清单常量（`as const`），定义 7 个模块 `[id, title, description]`：`general`、`harvest`、`image-presets`、`services`、`ai-models`、`ai-templates`、`about`。
- `[desktop-state.ts:DesktopSettingsContext]`、`[desktop-state.ts:useDesktopSettings]`：桌面端设置草稿上报上下文（值类型 `{ report: (key: string, dirty: boolean, busy: boolean) => void } | null`）与读取 Hook。
- `[mobile-state.ts:MobileSettingsContext]`、`[mobile-state.ts:useMobileSettings]`：移动端设置编辑导航与草稿上报上下文（含 `editor`、`providerId`、`purpose`、`openEditor`、`closeEditor`、`selectProvider`、`changePurpose`、`report`）及读取 Hook。
- `[mobile-state.ts:useSettingsDraft]`：统一草稿状态上报 Hook `(key: string, dirty: boolean, busy = false)`，同步通知移动端/桌面端上下文与全局 `settingsActivity`。
- `[DesktopSettingsProvider.tsx:DesktopSettingsProvider]`：桌面端设置容器组件（`props: { children }`），汇总各子模块 `dirty`/`busy` 状态并在存在未保存修改或进行中操作时拦截路由离开与窗口关闭。
- `[SettingsEditorDialog.tsx:SettingsEditorDialog]`：桌面端提供商/模型编辑弹框组件（`props: { open, title, formId, busy, dirty, error, onClose, onDiscard, children }`），内置未保存草稿二级确认弹框与焦点恢复。
- `[MobileEditor.tsx:MobileEditor]`：移动端设置编辑全模态 `Dialog` 容器（`props: { title, formId, busy, error, children }`），提供统一返回栏与外部表单提交按钮。

## Invariants

- `[DesktopSettingsProvider.tsx:DesktopSettingsProvider]`：仅当存在任意 `dirty` 或 `busy` 草稿且目标 `pathname` 变化时触发 `useBlocker` 路由拦截；当 `busy === true` 时禁用“丢弃修改并离开”按钮；`report` 在 `dirty` 与 `busy` 未变化时保持原 `drafts` 对象引用避免无效重渲染。
- `[MobileEditor.tsx:MobileEditor]`：依赖非空断言 `useMobileSettings()!`，必须在 `MobileSettingsContext` Provider 内挂载。
- `[MobileEditor.tsx:MobileEditor]`、`[SettingsEditorDialog.tsx:SettingsEditorDialog]`：均通过 `onInteractOutside` 阻止点击外部关闭；`busy === true` 时禁用 ESC 关闭、返回/关闭与提交按钮并忽略关闭动作。
- `[SettingsEditorDialog.tsx:SettingsEditorDialog]`：在 `!busy && dirty` 时不直接关闭主弹框，而打开二级确认弹框提供“丢弃修改”（先 `onDiscard` 再 `onClose`）、“继续编辑”或“保留草稿并关闭”（仅 `onClose`）；依据 `formId === "settings-provider-form"` 区分提供商与模型表单的说明文案与提交按钮文案。
- `[mobile-state.ts:useSettingsDraft]`：优先向 `MobileSettingsContext.report` 上报，缺失时回退至 `DesktopSettingsContext.report`，不在上下文中存储表单正文或密钥；每个组件实例持独立 `useRef({})` 令牌上报 `settingsActivity`，卸载或清理时必将本地状态复位为 `(key, false, false)` 并移除全局令牌。

## Side Effects

- `[DesktopSettingsProvider.tsx:DesktopSettingsProvider]`：通过 React Router `useBlocker` 拦截路由跳转并调用 `blocker.reset()`/`blocker.proceed()`；通过 `useBeforeUnload` 在 `dirty || busy` 时调用 `event.preventDefault()` 并设置 `event.returnValue = ""` 阻止页面刷新或关闭。
- `[MobileEditor.tsx:MobileEditor]`：打开弹框时调用 `focusOverlayContent` 管理 DOM 焦点，点击返回或关闭时调用 `mobile.closeEditor()`。
- `[SettingsEditorDialog.tsx:SettingsEditorDialog]`：主弹框打开时记录 `document.activeElement` 至 `opener` ref 并调用 `focusOverlayContent`，关闭时阻止默认自动聚焦并主动调用 `.focus({ preventScroll: true })` 将焦点恢复至原触发元素或主弹框容器。
- `[mobile-state.ts:useSettingsDraft]`：在 `useEffect` 中向全局单例 `settingsActivity` 调用 `report(token, dirty, busy)`，清理时调用 `settingsActivity.remove(token)`。

## Verification

- `npm test`
- `npm run lint`
- `npm run build`
