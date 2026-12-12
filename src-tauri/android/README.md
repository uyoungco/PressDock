# android

## Overview

实现 PressDock 在 Android 端的原生 Tauri 插件层（`package com.example.pressdock`），由 Rust 插件句柄调用，涵盖四大能力：基于 `AndroidKeyStore`（AES/GCM/NoPadding）的 CMS 会话凭据与 AI/同步密钥分域加密持久化存储；独立于业务 WebView 的受限来源采集 WebView（`HarvestWebView`）及其纯策略模块（`HarvestPolicy`）；进程前后台生命周期与返回键事件桥接（JNI `initializeTls`/`harvestForeground` 与 `pressdock-back` DOM 事件）；基于 SAF `content://` URI 的图片文档写入（`writeDocument`）。

## Interface

- `[AiSecretEnvelope.kt:AiSecretEnvelope]`：`internal object`，提供 `encode(reference, secret, key)` 与 `decode(reference, bytes, key)`，实现带 AAD 绑定的 AES-GCM 密文编解码。
- `[HarvestPolicy.kt:HarvestPolicy]`：`internal object` 纯策略模块，暴露 `desktopUserAgent(defaultAgent, providerVersion)`、`navigationAllowed(value)` 与 `reference(value)`。
- `[HarvestWebView.kt:HarvestWebView]`：`internal class`，封装独立采集 WebView 生命周期与交互：`open`、`navigate`、`snapshot`、`show`、`hide`、`close`。
- `[PlatformPlugin.kt:SecretArgs]` / `[PlatformPlugin.kt:WriteArgs]` / `[PlatformPlugin.kt:AiSecretArgs]` / `[PlatformPlugin.kt:HarvestArgs]`：Tauri `@InvokeArg` 参数定义类。
- `[PlatformPlugin.kt:PlatformPlugin]`：`@TauriPlugin` 插件类，声明 JNI 外部函数 `initializeTls(context)` 与 `harvestForeground(foreground)`，覆写 `load(webView)` 与 `onDestroy(activity)`，并暴露以下 `@Command`：
  - 采集控制：`harvestOpen`、`harvestNavigate`、`harvestSnapshot`、`harvestShow`、`harvestHide`、`harvestClose`；
  - AI/同步密文存储：`saveAiSecret`、`loadAiSecret`、`deleteAiSecret`；
  - CMS 会话密文存储：`saveSecret`、`loadSecret`、`deleteSecret`；
  - 文档写入：`writeDocument`（写入 Base64 数据至 `content://` URI 并返回 `{ fileName }`）。

## Invariants

- `[PlatformPlugin.kt:PlatformPlugin]`：仅由 Rust 插件句柄调用，不向业务 WebView 暴露前端命令权限。
- `[HarvestPolicy.kt:desktopUserAgent]`：桌面 UA 必须从默认 UA 的 `Chrome/<version>` 或 `providerVersion` 提取有效版本且主版本号 `>= 111`，否则抛错，并在首次 `loadUrl` 前设置。
- `[HarvestPolicy.kt:navigationAllowed]` / `[HarvestWebView.kt:navigate]`：导航白名单仅允许 `about:blank`（但 `navigate` 显式禁止）或同时满足 `https`、无自定义端口、无 `rawUserInfo` 且域名为 `baidu.com` / `*.baidu.com` 的 URL。
- `[HarvestPolicy.kt:reference]` / `[AiSecretEnvelope.kt:encode]` / `[AiSecretEnvelope.kt:decode]`：AI/同步引用 ID 必须匹配 `(?:sync-secret-|sync-payload-)?[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}`；`reference` UTF-8 字节作为 AES-GCM AAD 绑定密文防止跨引用替换，解码要求长度 `> 28`（12B IV + 16B GCM Tag + 至少 1B 密文）。
- `[PlatformPlugin.kt:aiKey]` / `[PlatformPlugin.kt:key]`：AI 凭据（`pressdock.ai.credentials.v1`）与 CMS 会话（`pressdock.cms.session.v1`）使用隔离的 `AndroidKeyStore` 密钥，密文存于 `activity.noBackupFilesDir`（不参与云备份）。
- `[PlatformPlugin.kt:saveAiSecret]` / `[PlatformPlugin.kt:loadAiSecret]` / `[HarvestWebView.kt:open]`：Demo 构建（`BuildConfig.PRESSDOCK_DEMO == true`）通过 `check(!BuildConfig.PRESSDOCK_DEMO)` 硬性禁用。
- `[HarvestWebView.kt:open]` / `[HarvestWebView.kt:current]` / `[HarvestWebView.kt:navigate]` / `[HarvestWebView.kt:snapshot]`：采集 WebView 禁用文件/内容访问、禁止混合内容与自动弹窗、无 JS interface、禁用长按与下载；所有操作要求 Activity 存活、进程处于 `Lifecycle.State.STARTED` 及以上前台且会话 ID 匹配；导航前注入 `window.__pressdockHarvestPreviousDocument` token 防串页；快照须为合法 JSON 且 `<= 10 MiB`；渲染进程崩溃时自动 `close()`。
- `[PlatformPlugin.kt:loadSecret]` / `[PlatformPlugin.kt:writeDocument]`：CMS 会话密文长度须 `> 28`；文档写入仅接受 `content` scheme URI，Base64 解码后非空且 `<= 20 MiB`。

## Side Effects

- `[PlatformPlugin.kt:init]` / `[PlatformPlugin.kt:load]` / `[PlatformPlugin.kt:onDestroy]`：初始化时通过 JNI 调用 `initializeTls`；向 `ProcessLifecycleOwner` 注册前后台观察者（触发 JNI `harvestForeground`）；注册返回键拦截器向主 WebView 派发 `pressdock-back` DOM 事件或退至后台；销毁时反注册并关闭采集 WebView。
- `[HarvestWebView.kt:open]` / `[HarvestWebView.kt:navigate]` / `[HarvestWebView.kt:snapshot]` / `[HarvestWebView.kt:show]` / `[HarvestWebView.kt:hide]` / `[HarvestWebView.kt:close]`：在 UI 线程创建/挂载/销毁 Android `WebView` 与全屏验证 `Dialog`，注入 JS 并加载外部 HTTPS 页面。
- `[PlatformPlugin.kt:aiKey]` / `[PlatformPlugin.kt:key]`：在 `AndroidKeyStore` 访问或生成持久化 AES-GCM 密钥。
- `[PlatformPlugin.kt:saveAiSecret]` / `[PlatformPlugin.kt:loadAiSecret]` / `[PlatformPlugin.kt:deleteAiSecret]` / `[PlatformPlugin.kt:saveSecret]` / `[PlatformPlugin.kt:loadSecret]` / `[PlatformPlugin.kt:deleteSecret]`：在 `noBackupFilesDir` 通过临时文件 + `fd.sync()` + `renameTo` 原子读写或删除 `ai-<reference>.enc` 与 `cms-session.enc`。
- `[PlatformPlugin.kt:writeDocument]`：通过 `contentResolver` 向 `content://` URI 写入二进制并查询 `DISPLAY_NAME`，异常时通过 `DocumentsContract.deleteDocument` 删除半成品文档。

## Verification

在 `src-tauri` 目录下执行：

```bash
cargo test --locked
```
