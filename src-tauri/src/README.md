# src-tauri/src

## Overview

`src-tauri/src` 是 PressDock Rust 后端（`pressdock_lib` crate）的顶层入口与基础设施装配层，负责 Tauri 应用生命周期引导、插件/自定义协议/受管状态/61 个 IPC 命令与 8 个子业务模块的注册、跨模块统一错误转换与诊断脱敏、桌面端 PhotoCraft 自定义协议与独立窗口托管、Android 原生平台插件及 JNI（TLS 初始化与前后台状态）桥接，以及全窗口右键菜单策略注入与同步。

下属子模块文档：

- [./ai/README.md](./ai/README.md)：AI 配置、安全凭据、双协议网关客户端、标题建议、正文整理与 V9 语义分页。
- [./cms/README.md](./cms/README.md)：CMS 原生认证会话、推荐素材管理、后台文章管理、三审流程、匿名图片加载与 `DemoCms`。
- [./commands/README.md](./commands/README.md)：61 个 Tauri IPC 命令聚合层与会话/代际/窗口边界守卫。
- [./database/README.md](./database/README.md)：SQLx + SQLite 连接池、自动迁移与基础仓储。
- [./harvest/README.md](./harvest/README.md)：外部网页采集桥接、CDP、双端 WebView、清洗排版、持久化与后台工作器。
- [./imaging/README.md](./imaging/README.md)：内存图片解码、ICC 色彩转换、缩放、量化压缩与不覆盖导出。
- [./settings_sync/README.md](./settings_sync/README.md)：全局配置云同步协议 v2、差分补丁引擎、同步运行时与运维工具。
- [./system/README.md](./system/README.md)：静态应用元信息 `AppInfo`。

## Interface

- `[main.rs:main]`：桌面二进制入口，调用 `pressdock_lib::run()`（非 debug 构建声明 `windows_subsystem = "windows"`）。
- `[lib.rs:run]`：应用核心入口（标注 `#[cfg_attr(mobile, tauri::mobile_entry_point)]`），装配插件、`photocraft` 自定义协议、全部受管状态、`setup` 引导流程、61 个 `invoke_handler` 命令与退出钩子。
- `[lib.rs:app_context]`：`pub(crate)` 函数，统一封装单次 `tauri::generate_context!()` 调用。
- `[lib.rs:modules]`：对外导出 `pub mod ai`、`pub mod cms`、`pub mod settings_sync`；内部组织 `commands`、`database`、`error`、`harvest`、`imaging`、`photocraft`、`platform`、`system`、`window_policy`。
- `[error.rs:Diagnostic]` / `[error.rs:redact]` / `[error.rs:response_context]`：`pub(crate)` 诊断错误链收集与 JSON/HTTP 响应脱敏工具。
- `[error.rs:AppError]` / `[error.rs:CommandError]`：本地存储/校验错误枚举与统一前端 IPC 错误 DTO（实现 `SyncError`/`AiError`/`ImageError`/`CmsError`/`AppError`/`HarvestError` 到 `CommandError` 的 `From` 转换）。
- `[photocraft.rs:open]` / `[photocraft.rs:resource]`：`#[cfg(desktop)]` 单例 `photocraft` 独立窗口管理与 `photocraft://` 自定义协议静态资源处理器。
- `[platform.rs:init]` / `[platform.rs:bind]` / `[platform.rs:is_foreground]` / `[platform.rs:call]` / `[platform.rs:harvestForeground]` / `[platform.rs:initializeTls]`：`#[cfg(target_os = "android")]` Android 原生插件注册、Rust 内部桥接调用与 JNI 回调导出。
- `[window_policy.rs:WindowPolicy]` / `[window_policy.rs:script]` / `[window_policy.rs:main_script]` / `[window_policy.rs:enabled]` / `[window_policy.rs:apply]` / `[window_policy.rs:sync]`：全局原生右键菜单开关状态、初始化脚本生成与全窗口同步接口。

## Invariants

- `[lib.rs:app_context]`：整个 crate 仅允许展开一次 `tauri::generate_context!()`，防止 macOS 下 `_EMBED_INFO_PLIST` 符号重定义。
- `[lib.rs:run]`：严格启动时序——先同步完成数据目录创建、`pressdock.db` 打开、`database.harvest_recover()`（防重发未记账 CMS 写入）与 `developer_mode` 读取（`android-demo` 同步初始化 `DemoCms`）；注册全部受管状态与 `HarvestService::new_pending_cleanup(None)` 门控后再启动桌面 `Bridge::start`（端口冲突仅降级不阻断启动）；手动创建桌面主窗口以确保初始化脚本先于页面脚本执行；最后启动 `harvest::start` 与非 `android-demo` 下的 `settings_sync::runtime::start_background`。
- `[main.rs:windows_subsystem]`：release 构建保留 `windows_subsystem = "windows"`，避免 Windows 弹出控制台窗口。
- `[error.rs:CommandError]` / `[error.rs:redact]`：IPC 仅暴露简短 `code` 与用户文案，不泄露堆栈、原文、令牌或密钥；`redact` 归一化后强制脱敏 10 个敏感键并经正则屏蔽敏感 HTTP 头、`Bearer` 令牌与 `key[:=]value` 字段。
- `[photocraft.rs:resource]` / `[photocraft.rs:asset_entry]` / `[photocraft.rs:read_asset]` / `[photocraft.rs:open]`：`photocraft://` 仅放行 `webview_label() == "photocraft"`（否则 `403`）、`GET`/`HEAD`（否则 `405`）与 13 条硬编码精确资源白名单，强制严格 CSP 与 `no-cache`；发布版仅读安装包 `resource_dir()/photocraft/`（仅 debug/test 回退仓库 `vendor/`）；窗口保持单例、下载仅允许 `blob:` scheme。
- `[platform.rs:call]` / `[platform.rs:initializeTls]`：`pressdock-platform` 不对前端开放权限；`initializeTls` 须早于任何 HTTPS 请求；前后台状态由进程观察器驱动，弹出验证 Dialog 不误判退后台。
- `[window_policy.rs:SCRIPT]`：捕获阶段拦截 `contextmenu`；仅 `main_script` 且 `window === window.top` 时放行 `[data-pressdock-context-menu="article-body"]`（来源窗口与 iframe 无此例外）；`postMessage` 通道严格校验 `window.parent`/`window.frames` 且仅传递布尔值。

## Side Effects

- `[lib.rs:run]`：创建应用数据目录并打开/恢复 SQLite `pressdock.db`；注册插件与 `photocraft` 协议；启动桌面油猴监听与主窗口、后台采集与同步协程；`RunEvent::Exit` 时停止 `Bridge` 与 `HarvestService`。
- `[error.rs:From<AppError>]`：内部存储/迁移/IO 错误写入 stderr（`eprintln!`）。
- `[photocraft.rs:open]` / `[photocraft.rs:read_asset]`：创建/聚焦独立桌面窗口、同步读取静态资源文件、操作窗口 `localStorage['photocraft.preferences']`，下载失败时弹出原生错误提示框。
- `[platform.rs]`：通过 JNI 初始化 `rustls_platform_verifier::android`，读写全局 `OnceLock`/原子前台标志，并调用 Android 原生插件命令。
- `[window_policy.rs:apply]` / `[window_policy.rs:sync]`：更新 `WindowPolicy` 原子状态，并在所有已打开窗口执行 `window.eval` 级联通知子 iframe。

## Verification

在 `src-tauri` 目录下执行：

```bash
cargo test --locked
```
