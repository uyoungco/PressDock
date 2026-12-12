# commands

## Overview

`src-tauri/src/commands` 是 PressDock Rust 后端的 Tauri IPC 命令聚合层，共导出 61 个 `#[tauri::command]`，覆盖 AI 配置与生成、本地示例文章、本机渠道编辑草稿、CMS 认证/渠道素材/后台文章管理、网页采集、渠道图片预设、图像处理与导出、PhotoCraft 独立窗口、全局配置同步与系统健康检查。通过 `feature = "android-demo"` 在正式 `cms.rs` 与本机演示 `demo_cms.rs` 之间无感切换同一套 IPC 契约，并统一施加会话鉴权、代际一致性校验、互斥锁串行化与窗口来源守卫。

## Interface

- `[mod.rs:pub use *]` / `[mod.rs:promote_image_response]`：聚合重导出 10 个子模块的全部命令与公共类型（`android-demo` 下将 `cms` 切换为 `demo_cms.rs`），并提供渠道图片二进制帧打包辅助函数。
- `[ai.rs]`（11 个命令）：`ai_load_settings`、`ai_save_provider`、`ai_save_model`、`ai_save_template`、`ai_delete_config`、`ai_clear_provider_secret`、`ai_list_models`、`ai_test_model`、`ai_suggest_titles`、`ai_cancel`、`ai_suggest_pagination`。
- `[articles.rs]`（2 个命令）：`list_articles`、`create_demo_article`。
- `[channel_drafts.rs]`（3 个命令 + 2 个类型）：`DraftGate`（草稿/登出串行互斥状态）、`ChannelDraft`（`base`、`input`），以及 `channel_draft_load`、`channel_draft_save`、`channel_draft_clear`。
- `[cms.rs]` / `[demo_cms.rs]`（20 个命令）：`cms_login`、`cms_restore_session`、`cms_logout`、`cms_list_promote_channels`、`cms_list_promote_data`、`cms_load_promote_image`、`cms_get_promote_data`、`cms_create_promote_data`、`cms_update_promote_data`、`cms_delete_promote_data`、`cms_save_promote_order`、`cms_upload_promote_image`、`open_external_link`、`cms_list_articles`、`cms_list_article_classes`、`cms_get_article`、`cms_update_article`、`cms_review_article`、`cms_review_articles`、`cms_add_article_to_promote`（`demo_cms.rs` 对后 8 项返回 `DEMO_ONLY`）。
- `[harvest.rs]`（10 个命令）：`harvest_bridge_status`、`harvest_install_userscript`、`harvest_load_settings`、`harvest_save_settings`、`harvest_set_developer_mode`、`harvest_list_jobs`、`harvest_enqueue`、`harvest_job_action`、`harvest_select_source_tab`、`harvest_open_devtools`。
- `[image_presets.rs]`（2 个命令）：`list_channel_image_presets`、`save_channel_image_presets`。
- `[images.rs]`（5 个命令 + 1 个返回类型）：`image_inspect`、`image_process`、`image_cancel`、`image_release`、`image_export` 与 `ExportResult`。
- `[photocraft.rs]`（1 个命令 + 1 个错误类型）：`open_photocraft` 与 `Error`。
- `[settings_sync.rs]`（5 个命令）：`settings_sync_manual`、`settings_sync_start`、`settings_sync_resolve`、`settings_sync_status`、`settings_sync_wake`。
- `[system.rs]`（2 个命令 + 1 个返回类型）：`get_app_info`、`health_check` 与 `HealthStatus`。

## Invariants

- `[system.rs:get_app_info]`：除 6 个免会话非认证命令（`get_app_info`、`health_check`、`ai_cancel`、`image_cancel`、`image_release`、`open_photocraft`）及 3 个认证生命周期入口（`cms_login`、`cms_restore_session`、`cms_logout`）外，其余全部业务命令均要求有效 CMS 会话；其中 `channel_draft_*` 通过 `DraftGate` 锁与 `cms.draft_user()` 绑定账号，其余关键业务读写命令在完成后复核 `cms.ensure_generation(generation)`。
- `[ai.rs:ai_load_settings]` / `[ai.rs:ai_test_model]` / `[ai.rs:ai_list_models]` / `[image_presets.rs:save_channel_image_presets]` / `[harvest.rs:harvest_save_settings]`：AI 配置、图片预设、采集设置与采集重试共用 `ai.operations.lock()` 串行化；`ai_test_model` 要求模型已落库；耗时 AI 调用均包装在 `ai.run(&job_id, ...)` 内以支持取消。
- `[channel_drafts.rs:DraftGate]` / `[channel_drafts.rs:channel_draft_save]` / `[channel_drafts.rs:ChannelDraft]`：草稿读写与 `cms_logout` 共用 `DraftGate`；保存前核对 `user == expected_user`（否则 `SESSION_CHANGED`）；`draft.input` 须恰好为 9 个指定键的对象且值限于 `null`/`string`（`channel`/`title`/`titlePic` 必为 `string`），序列化上限 256 KiB；未知顶层字段被 `deny_unknown_fields` 拒绝。
- `[cms.rs:cms_login]` / `[cms.rs:cms_logout]` / `[demo_cms.rs:cms_logout]` / `[cms.rs:open_external_link]`：登录切号前先 `harvest.stop()`，登录成功后才唤醒新账号队列；登出先停止采集并推进会话代际，随后立即清空 `ImageJobs` 缓存与 `channel_edit_drafts`；`open_external_link` 强制经 `CmsService::external_link` 校验；`demo_cms.rs` 对外链及后台文章命令一律返回 `DEMO_ONLY`。
- `[harvest.rs:harvest_install_userscript]` / `[harvest.rs:harvest_select_source_tab]` / `[harvest.rs:harvest_open_devtools]` / `[photocraft.rs:open_photocraft]`：窗口来源守卫要求 `window.label() == "main"`；油猴安装仅打开固定 `bridge::INSTALL_URL` 且要求 `bridge.info.running == true`；`harvest_open_devtools` 要求桌面端且已落库 `developer_mode == true`；`harvest_job_action` 先等待 `wait_cleanup_for_session`；Android 端保存采集设置强制 `ensure_mobile_source`。
- `[images.rs:image_inspect]` / `[images.rs:image_process]` / `[images.rs:image_export]` / `[images.rs:encode_non_empty_frame]` / `[mod.rs:promote_image_response]`：空图像字节拒绝返回；原图缓存按 `(generation, source_id)` 隔离并在会话锁内原子复核代际与取消标记后才写入；导出文件名须非空、`<= 255` 字节且不含路径分隔/控制字符，导出前校验格式与字节一致性，弹窗前后复核代际与取消，桌面端校验/补全扩展名，Android 仅允许 `content://` URI。
- `[settings_sync.rs:settings_sync_start]`：`android-demo` 特性下跳过远端同步并固定返回 `ready = true, phase = "demo"`。

## Side Effects

- `[ai.rs]` / `[image_presets.rs]` / `[harvest.rs:harvest_save_settings]` / `[settings_sync.rs]`：读写 SQLite 配置表、操作系统密钥库、触发 `SettingsSync` 云同步与后台队列唤醒，并调用 `window_policy::sync` 同步窗口开发者策略。
- `[ai.rs:ai_suggest_titles]` / `[cms.rs]`：向外部 AI 网关与远端 CMS 发起 HTTP 请求（`demo_cms.rs` 仅读写本机演示状态）。
- `[articles.rs]` / `[channel_drafts.rs]` / `[system.rs:health_check]`：直接或通过 `Database` 读写本地 SQLite 表（`source_articles`、`drafts`、`channel_edit_drafts`）。
- `[cms.rs:open_external_link]` / `[harvest.rs:harvest_install_userscript]`：经 `tauri_plugin_opener` 启动系统浏览器。
- `[harvest.rs:harvest_enqueue]` / `[harvest.rs:harvest_open_devtools]`：操作采集 SQLite 队列、内存工作器与主窗口 DevTools。
- `[images.rs]`：在 `ImageJobs` 登记任务、占用并发信号量并在阻塞线程执行图像处理与系统保存对话框，向本地文件系统（`imaging::write_new`）或 Android SAF（`platform::call("writeDocument", ...)`）写盘。
- `[photocraft.rs:open_photocraft]`：桌面端在主线程创建或聚焦 PhotoCraft 独立窗口，异常时向 stderr 打印日志。

## Verification

在 `src-tauri` 目录下执行：

```bash
cargo test --locked
```
