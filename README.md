# PressDock Blueprint

## System Overview

PressDock 是一个跨平台新闻编辑工作空间（News Editorial Workspace），覆盖 **Windows / macOS 桌面端**、**Android 移动端（正式版与离线演示版）**、**独立 Cloudflare Workers + D1 全局配置同步服务**以及**浏览器油猴一键导入脚本**。系统围绕渠道素材管理、CMS 文章管理与三级审核、TipTap 富文本保护模式编辑与手动/AI 语义分页、外部网页采集（内置 WebView / 浏览器 CDP / 油猴本机桥接）、无落盘本地图片处理与子渠道预设门禁、可配置双协议 AI 网关及跨设备加密配置同步构建。

完整架构设计与全栈技术红线请参阅：

- **项目架构与设计文档**：[docs/designs/architecture.md](./docs/designs/architecture.md)
- **技术约束与系统不变量手册**：[docs/designs/technical-constraints.md](./docs/designs/technical-constraints.md)

### 核心技术栈

- **前端**：React 19、TypeScript 6、Vite 8、React Router 7（Hash 路由）、Tailwind CSS 4、shadcn/ui（Radix UI + Base UI Select）、TanStack Table 9、TanStack Query 5、Jotai 3、TipTap 3、Zod 4、DOMPurify、Lucide。
- **原生后端**：Tauri 2、Rust（Edition 2024）、Tokio、SQLx 0.9（bundled SQLite + 14 步迁移）、Reqwest、Hyper、tokio-tungstenite（CDP）、image / oxipng / exoquant / webp / lcms2、aes-gcm、keyring（桌面）与 Android Kotlin `PlatformPlugin`（AndroidKeyStore + SAF）。
- **边缘配置同步**：Cloudflare Workers、Cloudflare D1、Wrangler 4、TypeScript 6、Web Crypto（AES-256-GCM / HMAC-SHA-256）。
- 实际锁定版本以 `package-lock.json` 与 `src-tauri/Cargo.lock` 为准。

## Subdirectories & System Boundaries

- **前端应用 (`src/`)**：[./src/README.md](./src/README.md) - React 19 SPA 源码根、13 个领域特性模块、8 个懒加载页面、共享组件、查询运行时与前端唯一类型化 IPC 边界。
- **Tauri / Rust 原生后端 (`src-tauri/`)**：[./src-tauri/README.md](./src-tauri/README.md) - 61 个类型化 Tauri 命令、SQLx SQLite 持久化与 14 步迁移、CMS 集成与离线 Demo 源、网页采集流水线、无落盘图像处理引擎、AI 双协议网关、全局配置同步运行时、PhotoCraft 独立窗口与 Android 原生插件。
- **Cloudflare 边缘配置同步 (`workers/`)**：[./workers/README.md](./workers/README.md) - 独立部署的 `pressdock-settings-sync` Worker 与 D1 迁移（协议 v2），提供跨设备全局配置初始化、差分合并、密文存储与只读 CMS 鉴权。
- **构建与评测脚本 (`scripts/`)**：[./scripts/README.md](./scripts/README.md) - Tauri / Android 跨平台构建包装、本地工具链配置、本机隔离图片验收服务与 AI 正文整理/分页离线评测脚本。
- **浏览器油猴扩展 (`userscripts/`)**：[./userscripts/README.md](./userscripts/README.md) - 面向 `baijiahao.baidu.com` / `mbd.baidu.com` 的 closed Shadow DOM 浮动导入按钮，匿名向本机 `127.0.0.1:18765` 提交采集 URL。

## Global Invariants

- **严格五层调用链路**（`[src/services/tauri/client.ts:invokeCommand]`、`[src-tauri/src/commands/mod.rs]`）：所有业务数据流必须遵循 `UI -> 业务服务 -> 类型化 IPC -> Rust -> SQLx / 外部网关`，前端页面与组件禁止直接调用 `invoke` 或访问 SQL；除 6 个免会话非认证命令（`get_app_info`、`health_check`、`ai_cancel`、`image_cancel`、`image_release`、`open_photocraft`）与 3 个认证生命周期命令（`cms_login`、`cms_restore_session`、`cms_logout`）外，其余业务命令均强制验证 CMS 会话（`channel_draft_*` 通过 `DraftGate` 与 `draft_user()` 绑定账号，其余关键读写复核后置代际守卫）。
- **原文与草稿不可逆分离**（`[src-tauri/migrations/0001_initial.sql:drafts.source_id]`、`[src-tauri/src/harvest/store.rs:Database::harvest_save_raw]`）：本地 `source_articles` / `drafts` 1:1 分表且 `ON CONFLICT DO NOTHING`；采集原文检查点不可覆盖；CMS 富文本编辑器对不兼容 HTML 自动降级为只读保护模式保全原文，未改动文档原样回传初始字节。
- **零涉密外泄与最小存储原则**（`[src-tauri/src/cms/models.rs:Credential]`、`[src-tauri/src/ai/models.rs:SaveProviderRequest]`、`[src-tauri/src/error.rs:redact]`）：CMS 令牌与 AI 密钥仅驻留原生安全凭据库（桌面 Keyring / AndroidKeyStore），单向流入、永不经 IPC 回传前端或写入 `localStorage`；所有诊断与调试事件经 `redact` 强制脱敏。
- **写操作防重发与演示隔离**（`[src-tauri/src/cms/review.rs:CmsService::review_write]`、`[src-tauri/src/harvest/worker/mod.rs:outcome_status]`、`[src/services/cms/mock.ts:MockCmsAdapter.publishArticle]`）：所有 CMS 写请求与采集提交禁用自动重试，网络不确定异常统一映射 `CMS_WRITE_UNCONFIRMED` / `SubmissionUnknown` 交由人工核对；演示数据必须带 `isDemo` / `[演示]` 标识，旧本地发布接口恒返回 `NOT_CONFIGURED`，绝不模拟真实发布成功。
- **会话代际与并发锁序**（`[src/services/tauri/client.ts:invokeCommand]`、`[src-tauri/src/settings_sync/runtime.rs:SettingsSync]`、`[src-tauri/src/settings_sync/local/secure.rs:LocalStore::credential_guard]`）：跨账号/登出通过前端 `sessionEpoch` 与后端 `generation` 同步作废在途请求与缓存；配置同步严格遵守 `startup -> upload -> ai.operations -> gate` 锁序与 OS 文件锁，7 源引用 GC 防止误删活跃凭据。
- **窗口与能力最小权限边界**（`[src-tauri/build.rs:main]`、`[src-tauri/capabilities/default.json]`、`[src-tauri/capabilities/android.json]`）：61 个命令 ACL 仅绑定 `main` 窗口（Android 裁剪 7 项桌面专属权限）；采集来源 WebView 无业务 IPC 权限；PhotoCraft 窗口仅放行 13 条精确静态白名单路径；油猴桥接仅监听 `127.0.0.1:18765` 且禁 CORS。

## Global Side Effects

- **本地持久化与原生凭据库**：在应用数据目录维护 SQLite 数据库及 WAL 文件、`<db>.settings-sync.lock` 文件锁、`cms-session-disabled` 非涉密禁用标记，并读写操作系统钥匙串（Windows Credential Manager / macOS Keychain）或 AndroidKeyStore / `noBackupFilesDir`。
- **受控外部网络通信**：仅通过 Rust / Worker 与固定新闻后台 `https://newsadmin.nccontrol.com.cn`、用户配置的 AI 提供商接口、来源站（`baijiahao.baidu.com` / `mbd.baidu.com`）、Cloudflare D1 同步 Worker（开发/正式隔离）及会话白名单 HTTPS 图片源通信；本地监听 `127.0.0.1:18765`（桌面油猴桥接）或连接本机浏览器 CDP。
- **浏览器存储与系统交互**：前端 `localStorage` 仅持久化主题、侧边栏展开及表格列偏好；业务缓存仅驻留内存（TanStack Query + Jotai + 代理图片 LRU）。原生层按用户显式触发调用系统浏览器外链、系统另存为 / Android SAF（独占创建不覆盖）及独立 PhotoCraft 窗口。

## System Verification

### 环境要求与启动

- Node.js `>= 24`、npm `>= 11`、稳定版 Rust（含 `rustfmt` / `clippy`）。
- Windows：MSVC C++ 编译工具、Windows SDK、WebView2；macOS：Xcode Command Line Tools；Android：JDK 与 Android SDK/NDK。
- 桌面开发启动：`npm ci && npm run tauri dev`（纯浏览器 `npm run dev` 仅预览登录页，不提供完整工作区）。

### 验证与构建命令

- 前端检查与测试：
  - Run: `npm run lint`
  - Run: `npm test`
  - Run: `npm run build`
  - Run: `npm run format:check`
- 脚本单元测试：
  - Run: `node --test scripts/pagination-eval.test.mjs`
  - Run: `node --test scripts/build-android.test.mjs`
- Rust 原生后端检查与测试（在 `src-tauri/` 下执行）：
  - Run: `cargo fmt --check`
  - Run: `cargo test --locked`
  - Run: `cargo clippy --locked --all-targets -- -D warnings`
- Cloudflare Worker 检查与测试（在 `workers/settings-sync/` 下执行）：
  - Run: `npm run typecheck && npm test && npm run build`
- 跨平台打包：
  - 桌面端：`npm run tauri build`（产物位于 `src-tauri/target/release/bundle/`）
  - Android：`npm run android:build`（正式版）或 `npm run android:build:demo`（离线演示版）
