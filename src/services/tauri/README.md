# tauri

## Overview

`src/services/tauri` 是前端访问 Rust/Tauri 后端的唯一类型化 IPC 边界层，封装运行时检测、会话纪元防串读、认证过期广播、统一错误规范化、二进制帧打包解包、Android 传输降级以及按业务域拆分的全部 Tauri 命令客户端与事件订阅器。

## Interface

- IPC 基础原语与会话生命周期：`ServiceError`（`name = "ServiceError"`，只读 `code`）、`isAppRuntime()`、`isDesktop()`（`@deprecated` 兼容别名，指向 `isAppRuntime`）、`invalidateClientRequests()`、`onClientInvalidated()`、`onAuthenticationExpired()`、`reportAuthenticationExpired()`、`invokeCommand<T>(command, schema, args?)`、`invokeBinaryCommand<T>(command, payload, parse)`、`invokeBinaryJsonCommand<T>(command, payload, schema)` `[client.ts:ServiceError]` `[client.ts:isAppRuntime]` `[client.ts:invokeCommand]` `[client.ts:invokeBinaryCommand]` `[client.ts:invokeBinaryJsonCommand]` `[client.ts:invalidateClientRequests]`。
- AI 设置与推理 `aiIpc`：`load`（`ai_load_settings`）、`saveProvider`（`ai_save_provider`）、`saveModel`（`ai_save_model`）、`saveTemplate`（`ai_save_template`）、`remove`（`ai_delete_config`）、`clearSecret`（`ai_clear_provider_secret`）、`listModels`（`ai_list_models`）、`testModel`（`ai_test_model`）、`suggest`（`ai_suggest_titles`）、`paginate`（`ai_suggest_pagination`）、`cancel`（`ai_cancel`） `[ai.ts:aiIpc]`。
- CMS 后台文章 `articleIpc`：`review`（`cms_review_article`）、`reviewBatch`（`cms_review_articles`）、`list`（`cms_list_articles`）、`classes`（`cms_list_article_classes`）、`get`（`cms_get_article`）、`update`（`cms_update_article`）、`promote`（`cms_add_article_to_promote`） `[articles.ts:articleIpc]`。
- CMS 会话与推荐位 `cmsIpc`：`login`（`cms_login`）、`restore`（`cms_restore_session`）、`logout`（`cms_logout`）、`channels`（`cms_list_promote_channels`）、`list`（`cms_list_promote_data`）、`image`（`cms_load_promote_image`）、`get`（`cms_get_promote_data`）、`create`（`cms_create_promote_data`）、`update`（`cms_update_promote_data`）、`remove`（`cms_delete_promote_data`）、`order`（`cms_save_promote_order`）、`upload`（`cms_upload_promote_image`）、`openLink`（`open_external_link`） `[cms.ts:cmsIpc]`。
- 采集队列与桥接 `harvestIpc`：`bridgeStatus`（`harvest_bridge_status`）、`installUserscript`（`harvest_install_userscript`）、`setDeveloperMode`（`harvest_set_developer_mode`）、`openDevtools`（`harvest_open_devtools`）、`settings`（`harvest_load_settings`）、`saveSettings`（`harvest_save_settings`）、`list`（`harvest_list_jobs`）、`enqueue`（`harvest_enqueue`）、`action`（`harvest_job_action`）、`selectSourceTab`（`harvest_select_source_tab`）、`subscribe`（监听 `harvest-changed`）、`subscribeDebug`（监听 `harvest-debug`） `[harvest.ts:harvestIpc]`。
- 频道图片预设 `imagePresetsIpc`：`list`（`list_channel_image_presets`）、`save`（`save_channel_image_presets`） `[image-presets.ts:imagePresetsIpc]`。
- 本地图片处理与二进制帧编解码：`packBinaryFrame(meta, bytes?)`、`unpackBinaryFrame<T>(buffer, schema)` 及 `imagesIpc`（`inspect` -> `image_inspect`、`process` -> `image_process`、`cancel` -> `image_cancel`、`release` -> `image_release`、`export` -> `image_export`） `[images.ts:packBinaryFrame]` `[images.ts:unpackBinaryFrame]` `[images.ts:imagesIpc]`。
- 第三方窗口 `photoCraftIpc`：`open`（`open_photocraft`） `[photocraft.ts:photoCraftIpc]`。
- 设置同步 `syncStatusSchema` / `SyncStatus`（`phase` 枚举含 `idle`、`blocked`、`waitingAuth`、`failedValidation`、`protocolMismatch`、`uploading`、`pending`、`cache`、`reported`、`demo`、`restartRequired`）与 `settingsSyncIpc`（`manual` -> `settings_sync_manual`、`start` -> `settings_sync_start`、`status` -> `settings_sync_status`、`wake` -> `settings_sync_wake`、`resolve` -> `settings_sync_resolve`） `[settings-sync.ts:syncStatusSchema]` `[settings-sync.ts:settingsSyncIpc]`。
- 系统信息与健康检查：`appInfoSchema` / `AppInfo`、`healthSchema` / `HealthStatus`（`database` 固定字面量 `"ready"`）与 `systemService`（`getAppInfo` -> `get_app_info`、`healthCheck` -> `health_check`） `[system.ts:systemService]` `[system.ts:healthSchema]`。

## Invariants

- 跨登录态响应阻断：`invokeCommand`、`invokeBinaryCommand` 与 `invokeBinaryJsonCommand` 在调用前快照 `sessionEpoch`，返回或出错时若 `epoch !== sessionEpoch` 一律抛出 `ServiceError("SESSION_CHANGED", "登录状态已变化，请重试")` `[client.ts:invokeCommand]` `[client.ts:invokeBinaryCommand]` `[client.ts:invokeBinaryJsonCommand]`。
- 统一错误规范化与认证过期广播：结构化错误 `{ code, message }` 转为 `ServiceError(code, message)`，且 `code === "AUTH_EXPIRED"` 时先触发 `reportAuthenticationExpired()`；Tauri 字符串错误仅按固定正则归类为 `IPC_PERMISSION_DENIED` 或 `IPC_COMMAND_UNAVAILABLE` 且不回显原始底层文案，其余收敛为 `IPC_ERROR` `[client.ts:normalizeInvokeError]`。
- 二进制响应兼容：`invokeBinaryCommand` 同时接受原生 `ArrayBuffer` 与 postMessage 降级返回的字节数组（`Array.isArray` 转为 `Uint8Array.from(result).buffer`），其余类型抛 `ServiceError("IPC_ERROR", ...)` `[client.ts:invokeBinaryCommand]`。
- 二进制帧格式与 Android 降级：`packBinaryFrame` 按 4 字节大端无符号 `metaLength` + UTF-8 JSON + 原始字节打包，强制 `0 < metaLength <= 65536` 且载荷 `<= MAX_IMAGE_SIZE`（20 MiB）；`unpackBinaryFrame` 校验帧头与边界、Zod 校验元数据且载荷非空；非 Android 发送原生二进制帧，Android 通过 `buildImageRequestPayload` 降级为 `{ meta, dataBase64? }`（优先 `Uint8Array.toBase64`，否则按 `0x8000` 分块 `btoa` 防栈溢出） `[images.ts:packBinaryFrame]` `[images.ts:unpackBinaryFrame]` `[images.ts:buildImageRequestPayload]`。
- 业务边界严格校验与密钥隔离：`aiIpc.saveProvider` 的 `baseline` 仅透传 `{ id, displayName, baseUrl, protocol, compatibility }`（不含密钥），`testModel` 强制响应为 `true`；`cmsIpc.image` 与 `imagesIpc.process` 解包后均强制校验 `bytes.byteLength === meta.byteSize`；`cmsIpc.order` 限制 `ids` 为 2..50 个安全正整数；`harvestIpc.subscribeDebug` 对非法调试载荷忽略并记录 `warn`；`photoCraftIpc.open` 不接受任何路径或 URL 参数；`settingsSyncIpc` 状态计数全为非负整数；`healthSchema.database` 严格等于 `"ready"` `[ai.ts:aiIpc.saveProvider]` `[cms.ts:cmsIpc.image]` `[cms.ts:cmsIpc.order]` `[harvest.ts:harvestIpc]` `[images.ts:imagesIpc.process]` `[photocraft.ts:photoCraftIpc.open]` `[settings-sync.ts:syncStatusSchema]` `[system.ts:healthSchema]`。

## Side Effects

- 全部业务客户端通过 `@tauri-apps/api/core` 的 `invoke` 与 Rust 后端通信，涵盖本地 SQLite 读写、系统密钥读写、CMS 网络请求、AI 推理与取消、采集队列控制、本地图像处理与导出、设置云端同步以及打开外部链接/PhotoCraft 窗口 `[client.ts:invokeCommand]` `[ai.ts:aiIpc]` `[articles.ts:articleIpc]` `[cms.ts:cmsIpc]` `[harvest.ts:harvestIpc]` `[image-presets.ts:imagePresetsIpc]` `[images.ts:imagesIpc]` `[photocraft.ts:photoCraftIpc]` `[settings-sync.ts:settingsSyncIpc]` `[system.ts:systemService]`。
- `client.ts` 维护并变更模块级 `sessionEpoch` 以及 `invalidationListeners`/`authExpiredListeners` 集合，并在触发时同步广播回调 `[client.ts:invalidateClientRequests]` `[client.ts:reportAuthenticationExpired]`。
- `harvestIpc` 通过 `@tauri-apps/api/event` 的 `listen` 订阅 `"harvest-changed"` 与 `"harvest-debug"` 事件，并在调试事件校验失败时输出 `console.warn` `[harvest.ts:harvestIpc]`。

## Verification

```bash
npm test
npm run lint
npm run build
```
