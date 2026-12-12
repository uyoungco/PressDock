# src/pages/Settings

## Overview

`src/pages/Settings` 实现系统设置页面与子模块编排，按运行平台分发桌面端紧凑标签页工作区与移动端层级导航视图；通过按需懒加载装配常规、采集、图片预设、服务连接、AI 模型、提示词模板与关于应用七大设置板块，并统一处理主题偏好、后端健康检查、配置同步锁定与移动端未保存修改离开拦截。

## Interface

- **设置页面入口** `[index.tsx:Settings]`：默认导出无 props 组件 `Settings()`，组合 `useSettingsActivity`、`useAuth`、`themeAtom`、`systemService`、`DesktopSettingsProvider`、`ConfigSyncStatus`、`Tabs` 以及懒加载的 `MobileSettings` 与四大业务设置面板。
- **移动端设置视图** `[MobileSettings.tsx:MobileSettings]`：默认导出组件 `MobileSettings({ theme, onThemeChange, health, info, session })`，提供 `MobileSettingsContext.Provider` 供子模块协调编辑器栈、提供商选择、用途切换与脏/忙碌状态上报。
- **懒加载业务面板** `[lazy-sections.ts:HarvestSettings]`、`[lazy-sections.ts:ImagePresetSettings]`、`[lazy-sections.ts:ModelSettings]`、`[lazy-sections.ts:TemplateSettings]`：通过 `React.lazy` 按需加载采集、图片预设、AI 模型与提示词模板设置面板。
- **内置设置分区组件** `[sections.tsx:GeneralSettings]`、`[sections.tsx:ServiceConnections]`、`[sections.tsx:AboutApplication]`：分别提供外观主题切换器、本地/CMS/AI 服务连接状态面板以及应用版本与本地优先声明。

## Invariants

- **路由参数白名单与历史防重** `[index.tsx:Settings]`、`[MobileSettings.tsx:MobileSettings]`：桌面端 `tab` 严格限定 7 个白名单值（非法或缺失回退 `"general"`），`purpose` 严格归一化为 `"pagination" | "bodyOrganization" | "title"`（默认 `"title"`）；`go()` 以 `pendingSearch` ref 去重避免同帧写入重复历史记录；移动端 `tab` 仅匹配 `settingsModules` 已注册 ID，且仅在 `ai-templates` 时保留 `purpose`。
- **账号隔离、按需挂载与同步锁定** `[index.tsx:Settings]`、`[MobileSettings.tsx:MobileSettings]`：桌面与移动端均以 `auth.session?.user.userId` 作为 `key`（桌面端同步重置 `visited` 集合），防止跨账号残留状态；重型懒加载面板首次访问后以 `hidden` 保活；配置同步中（`synchronizing`）对交互区设置 `inert={synchronizing}`。
- **移动端层级返回与离开拦截** `[MobileSettings.tsx:MobileSettings]`：返回顺序严格为 `settingsEditor` → `settingsProvider` → 当前 `tab` → 退出设置页；退出目标仅接受白名单 `returnTo`（`/^articles\/(quality|review-[123])$/` 或 `"import"`），否则回退 `"/channels"`；`useBlocker` 仅在离开设置页路径且 `dirty || busy` 时拦截，`busy` 为真时禁用“放弃并离开”按钮。
- **分层检查与状态语义清晰** `[index.tsx:Settings]`、`[sections.tsx:GeneralSettings]`、`[sections.tsx:ServiceConnections]`、`[sections.tsx:AboutApplication]`：不直接调用 Tauri `invoke` 或 SQL，非桌面端跳过 `systemService` 查询并显示预览降级文案；主题切换回调拒绝空值；AI 连接状态严格区分“已配置”与“已连通”且仅桌面紧凑模式加载 `useAiSettings`；Android 演示会话、只读素材与未接入发布接口均显式标注；后端 `AppInfo` 缺失时回退至 `APP_NAME`/`APP_VERSION`。

## Side Effects

- **桌面后端信息与健康检查** `[index.tsx:Settings]`：桌面环境下挂载后通过 `Promise.all` 并发调用 `systemService.getAppInfo()` 与 `systemService.healthCheck()`（带 `active` 卸载取消标志），失败时调用 `toast.error`。
- **全局状态与 URL 参数同步** `[index.tsx:Settings]`、`[MobileSettings.tsx:MobileSettings]`：读写 Jotai `themeAtom`，经 `setParams` 与 `useNavigate` 更新查询参数及历史栈。
- **移动端返回事件与卸载拦截** `[MobileSettings.tsx:MobileSettings]`：向 `window` 注册并清理 `"pressdock-settings-back"` 事件监听（调用 `event.preventDefault()` 执行层级返回），注册 `useBeforeUnload` 与 `react-router-dom` 的 `useBlocker`。
- **AI 设置查询与回调触发** `[sections.tsx:GeneralSettings]`、`[sections.tsx:ServiceConnections]`：桌面紧凑模式下调用 `useAiSettings(compact)`，并向外部派发 `onThemeChange`、`onConfigureModels`、`onConfigureTemplates` 回调。

## Verification

- `npm test`
- `npm run lint`
- `npm run build`
