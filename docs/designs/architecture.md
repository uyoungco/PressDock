# PressDock 项目架构与设计文档

> 本文档基于 `egm-bootstrap` 对全仓库 60 个代码目录的只读源码实证分析生成，反映当前代码库的真实结构、模块依赖、业务数据流与持久化设计。所有技术红线与不变量汇总见 [技术约束与系统不变量手册](./technical-constraints.md)。

---

## 1. 系统定位与部署形态

PressDock 是一套面向新闻采编团队的跨平台工作空间（News Editorial Workspace），由四个协同运行形态组成：

| 运行形态                               | 代码位置                               | 职责边界                                                                                                                                                                                                                                                |
| -------------------------------------- | -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **桌面端应用（Windows / macOS）**      | `src/` + `src-tauri/`                  | 完整采编工作区：CMS 登录与会话恢复、工作台概览、渠道素材增删改与当前页排序、CMS 文章四视图管理与三级审核、TipTap 保护模式编辑与手动/AI 分页、WebView/CDP/油猴素材采集、本地图片无落盘处理与预设、AI 模型/模板管理、云端配置同步及独立 PhotoCraft 窗口。 |
| **Android 移动端（正式版 / Demo 版）** | `src/` + `src-tauri/android/`          | 开放渠道素材（含本机编辑草稿）、四类文章与三审、前台 WebView 素材采集、图片处理与七项系统设置；裁剪桌面专属能力（油猴桥接、CDP、开发者调试窗口、PhotoCraft 独立窗口）；`android-demo` 特性编译为完全离线演示包并禁用真实网络/AI 密文。                  |
| **边缘配置同步服务**                   | `workers/settings-sync/`               | 部署于 Cloudflare Workers + D1 的全局配置同步后端（协议 v2），通过只读转发 CMS `CurrentUser` 鉴权，提供跨设备配置引导读取、初始化、差分操作合并与 AES-256-GCM 密文托管。                                                                                |
| **浏览器油猴扩展**                     | `userscripts/pressdock-import.user.js` | 在 `baijiahao.baidu.com` / `mbd.baidu.com` 顶层页面注入 closed Shadow DOM 浮动按钮，仅匿名发送当前文章 URL 到本机 `http://127.0.0.1:18765/api/v1/harvest`。                                                                                             |

---

## 2. 技术栈全景

实际锁定版本以仓库根目录 [package-lock.json](../../package-lock.json) 与 [src-tauri/Cargo.lock](../../src-tauri/Cargo.lock) 为准。

- **前端 SPA（`package.json`）**：React `19.1`、TypeScript `6.0`、Vite `8.3`、React Router `7.18`（Hash 路由）、Tailwind CSS `4.3`、shadcn/ui（Radix UI + `@base-ui/react` Select）、TanStack Table `9.3`、TanStack Query `5.105`、Jotai `3.0` + `jotai-tanstack-query`、TipTap `3.32`、DOMPurify `3.4`、Zod `4.6`、react-image-crop `11.1`、Sonner、Lucide。
- **原生客户端（`src-tauri/Cargo.toml`）**：Tauri `2`、Rust Edition `2024`、Tokio `1`、SQLx `0.9`（`sqlite-bundled` + 内嵌迁移）、Reqwest `0.13.5`（桌面 `native-tls` + `system-proxy` / Android `rustls` + `rustls-platform-verifier`）、Hyper `1`（本机回环 HTTP 桥接）、`tokio-tungstenite` `0.30`（CDP WebSocket）、`scraper` `0.27`、图像处理链（`image` / `png` / `oxipng` / `exoquant` / `webp` / `lcms2`）、`aes-gcm` `0.10.3`、`keyring` `4.2`（桌面凭据库）、`jni` `0.22`（Android 插件与 JNI）。
- **边缘服务（`workers/settings-sync/package.json`）**：Cloudflare Workers、Wrangler `4.158`、`@cloudflare/workers-types`、TypeScript `6.0`、Node `>= 24` 原生 `node:test`。

---

## 3. 总体分层架构与模块依赖

PressDock 强制执行自上而下的单向五层架构，跨层边界由类型化 IPC 与 Zod / Serde DTO 严格隔离：

```mermaid
flowchart TD
    subgraph ClientUI["前端渲染层 (src/)"]
        App["app/ 路由与 Providers + layouts/ 桌面与移动壳层"]
        Pages["pages/ 8 个懒加载路由页面"]
        Features["features/ 13 个领域业务特性模块"]
        Shared["components/ + hooks/ + atoms/ + lib/ QueryRuntime + types/"]
        Services["services/ (tauri/ 唯一 IPC 边界, cms/, storage/)"]
        App --> Pages
        Pages --> Features
        Pages --> Shared
        Features --> Shared
        Features --> Services
    end

    subgraph TauriCore["原生后端层 (src-tauri/src/)"]
        Commands["commands/ 61 个 #[tauri::command] + ACL / 会话 / 窗口守卫"]
        CMS["cms/ 认证、素材、文章、三审、匿名图加载、DemoCms"]
        Harvest["harvest/ 采集流水线、油猴桥接、CDP、WebView、AST 排版"]
        AI["ai/ 双协议网关、AiVault、标题/正文整理/V9 语义分页"]
        Imaging["imaging/ 无落盘编解码、ICC->sRGB、量化压缩、独占导出"]
        Sync["settings_sync/ v2 差分同步、LocalStore 出箱、7 源 GC"]
        DB["database/ SQLx SQLite 池 + 14 步迁移"]
        Native["android/ PlatformPlugin + photocraft.rs + window_policy.rs"]

        Commands --> CMS
        Commands --> Harvest
        Commands --> AI
        Commands --> Imaging
        Commands --> Sync
        Commands --> DB
        Commands --> Native
        Harvest --> CMS
        Harvest --> AI
        Harvest --> DB
        Sync --> AI
        Sync --> DB
        Sync --> CMS
    end

    subgraph External["外部系统与边缘基础设施"]
        NewsAdmin["新闻后台 CMS (newsadmin.nccontrol.com.cn)"]
        AIProvider["可配置 AI 网关 (Chat Completions / Responses)"]
        SourceSites["采集来源站 (baijiahao / mbd.baidu.com)"]
        Worker["Cloudflare Worker + D1 (workers/settings-sync/)"]
        Userscript["浏览器油猴脚本 (127.0.0.1:18765)"]
        Keystore["OS 钥匙串 / AndroidKeyStore"]
    end

    Services -->|"类型化 JSON / 二进制帧 IPC"| Commands
    Userscript -->|"POST /api/v1/harvest"| Harvest
    CMS -->|"HTTPS (Token 仅留原生层)"| NewsAdmin
    AI -->|"HTTPS/HTTP (密钥来自 Vault)"| AIProvider
    Harvest -->|"WebView / CDP"| SourceSites
    Sync -->|"HTTPS v2 (复用 CMS Token)"| Worker
    Worker -->|"只读 GET CurrentUser 鉴权"| NewsAdmin
    CMS --> Keystore
    AI --> Keystore
    Sync --> Keystore
```

### 核心目录职责总览

```text
PressDock/
├── src/                        # React 19 前端应用
│   ├── app/                    # 根装配、AppProviders、Hash 路由表、Android 返回键适配
│   ├── atoms/                  # 全局轻量 Jotai UI 偏好与状态原子
│   ├── components/{ui,common,layout}/  # 27 个基础 UI 原语、通用组件、导航/顶栏/状态栏
│   ├── constants/              # 应用名、版本与演示状态文案
│   ├── features/               # 13 个领域业务模块（核心业务逻辑所在）
│   ├── hooks/                  # 认证订阅、业务查询、列偏好、DataTable、断点与主题
│   ├── layouts/                # DesktopLayout / MobileLayout 壳层
│   ├── lib/                    # QueryRuntime、平台路由门控、DataTable 固定列与聚焦工具
│   ├── pages/                  # 8 个路由懒加载页面
│   ├── services/{tauri,cms,storage}/   # 前端唯一 IPC 客户端层与本地文章适配器
│   └── types/                  # Zod 领域契约与类型定义
├── src-tauri/                  # Tauri 2 + Rust 原生后端
│   ├── capabilities/           # 桌面（63 权限）与 Android（56 权限）主窗口最小 ACL
│   ├── migrations/             # 0001–0014 SQLite 迁移脚本
│   ├── android/                # Android PlatformPlugin（KeyStore、采集 WebView、SAF）
│   ├── examples/               # settings-sync 运维与开发云端探针 CLI
│   └── src/{ai,cms,commands,database,harvest,imaging,settings_sync,system}/
├── workers/settings-sync/      # Cloudflare Workers + D1 配置同步服务端（v2）
├── scripts/                    # 跨平台构建包装、工具链与离线评测/图片 QA 脚本
├── userscripts/                # 油猴一键导入脚本
└── docs/designs/               # EGM 规范持久设计文档与技术约束手册
```

---

## 4. 核心业务域设计与端到端数据流

### 4.1 认证、会话代际与配置就绪门禁

- **入口链**：`src/app/router.tsx` 嵌套 `SessionBoundary` → `RequireSession` → `ConfigBoundary` → `Workspace`。
- **会话恢复与登录**：`src/features/auth/service.ts` 维护单调 `version` 与单飞 `restoreTask`，经 `cmsIpc` 调用 Rust `cms_restore_session` / `cms_login` / `cms_logout`。访问令牌仅保存在 Rust `CmsService` 内存与原生安全凭据库（桌面 `keyring` / Android `PlatformPlugin` KeyStore），绝不回传前端。
- **跨会话隔离**：登录、登出或收到 `401` / 业务码 `A0230` 时，Rust 递增会话 `generation` 并清空会话，前端递增 `sessionEpoch` 并触发 `onClientInvalidated` / `onAuthenticationExpired`：
  - 主动登出或切换账号：清空 TanStack Query 业务缓存、代理图片缓存、本机 Android 渠道草稿及内存编辑缓冲，并停止后台采集与同步操作。
  - 会话过期（同账号）：暂停业务查询但保留未保存编辑草稿，同账号重新登录后恢复。
- **配置就绪门禁**：认证通过后 `ConfigBoundary` 在冷启动触发一次 `settingsSyncService.start()`（拉取云端配置或走有限缓存回退），未就绪前阻断工作区子路由渲染。

### 4.2 渠道素材管理、排序与图片代理缓存

- **筛选与列表**：`src/pages/Channels` 与 `src/features/channels` 通过 `useBusinessQuery` 缓存按账号、渠道、子渠道、日期和分页隔离的查询结果；离开返回直接复用内存缓存，仅在主动搜索、刷新、增删改或排序保存后失效。
- **当前页排序**：要求渠道、子渠道、日期均已提交且当前页记录数 `>= 2`。排序期间锁定筛选、分页和 CRUD；提交前 Rust 端重新查询当前页核对 ID 集合，防止并发漂移。
- **受控图片代理与 LRU 缓存**：列表与详情图片经 `cms_load_promote_image` 由 Rust 独立匿名 `ImageLoader`（不携带 CMS 令牌与 Cookie，最多 3 次 HTTPS 重定向，上限 20 MiB，仅放行本次会话列表/详情/上传登记过的 HTTPS URL）拉取；前端 `PromoteImageCache` 按最大并发 4 与字节上限（桌面 64 MiB / Android 24 MiB）管理租约与 `ObjectURL` 生命周期。
- **配图预处理与预设门禁**：渠道 `titlePic` / `titlePic2` 绑定子渠道图片预设（`src/features/image-presets`），打开共享 `ImageProcessor` 时锁定已配置字段；上传前由 `imagePresetsService.upload` 二次核验尺寸、格式与体积上限。
- **双端草稿**：Android 渠道表单经 `channelDraftService` 串行写入本机 SQLite `channel_edit_drafts`（精确 9 键、上限 256 KiB），桌面端按账号保留内存编辑缓冲。

### 4.3 CMS 文章管理、三级审核与 TipTap 保护模式编辑

- **四类视图与审核**：支持优质文章与一/二/三级待审核文章。非优质视图且非 `editor` 角色开放单条与批量审核（单次 1..500 篇去重）；Rust `review_write` 写前执行乐观新鲜度核对，网络不确定异常返回 `CMS_WRITE_UNCONFIRMED`，提示人工刷新核对且不自动重试。
- **TipTap 富文本与保护模式**：`src/features/cms-articles/editor-content.ts` 对载入正文先检测禁用标签，再经 DOMPurify 净化与语义往返签名对比；不兼容正文自动进入只读保护模式保全原文（仍可修改元数据）。编辑未改动正文时原样回传原始 HTML 字节，避免无谓改写。
- **配图与正文图片**：三张配图通过 `EditorCoverGrid` 呈现并均经共享 `ImageProcessor` 处理后上传；正文支持工具栏上传与粘贴截图/文件/Base64，复用 CMS 上传接口（JPG/PNG/WebP，`<= 20 MiB`），通过五重当前态守卫防止切文或会话失效后串写。
- **手动分页、大纲预警与 AI 语义分页**：
  - 编辑器内置 `CmsPagination` 节点（输出 `<p>[!--empirenews.page--]</p>`），支持工具栏、快捷键、正文右键菜单与桌面分页线拖拽移动；桌面侧边大纲面板 `EditorOutlinePanel` 实时展示页码分布并对单页 `< 80` 或 `> 420` 字给出预警；自动保护图片与紧随 `img-caption` 同页，禁止空页和嵌套分页。
  - AI 分页助手复用默认 `pagination` 模板与绑定模型：模型只返回语义绑定与边界编号，Rust `pagination_plan.rs` 执行全局页长规划（默认最少 100 / 目标 240 / 最多 400 字），不改写正文文本与媒体结构；先预览、确认后整次应用并支持一次撤销。

### 4.4 素材网页采集流水线、油猴桥接与开发者调试

- **三种触发与两种抓取方式**：
  - 触发：软件内输入 URL、浏览器油猴扩展（`POST http://127.0.0.1:18765/api/v1/harvest`）。
  - 抓取方式：内置持久化 WebView（桌面与 Android 通用）或本机 Chrome/Edge CDP 远程调试（仅桌面，复用登录态与已有标签页，多标签冲突进入 `waitingUser` 弹窗选页）。
- **后台单 Worker 分段检查点流水线**（`src-tauri/src/harvest/worker/pipeline.rs`）：
  1. 网页多页抓取（最多 30 页、单次回调 `<= 10 MiB`、合并 `<= 16 MiB`），原文写入 `source_articles` 与 `harvest_jobs` 检查点且不可覆盖。
  2. 调用 CMS `FormatContent` 格式化。
  3. 按任务入队时固化的配置快照，依次执行启用的 AI 元数据（分类/标签/摘要）、AI 正文内容整理（V2 仅选择本地分段候选、媒体组数量与顺序守恒校验）与 AI 自动分页（V9 AST 重建）。非致命 AI 错误按边界降级保留前序排版。
  4. **开发者模式分流**：若任务快照 `developer_mode = true`，在进入提交阶段前以 `DebugCompleted` 结束，SQL 守卫禁止向 CMS 提交，脱敏日志经 `harvest-debug` 事件输出到主窗口 Console。
  5. **正式提交**：先将状态落库为 `submitting` 再调用 CMS 创建文章；若超时或进程中断，重启恢复为 `submissionUnknown` 要求人工在 CMS 核对，避免重复创建。

### 4.5 无落盘本地静态图片处理引擎

- `src-tauri/src/imaging/` 与 `src/features/images/` 构成纯内存处理管道：前端通过紧凑二进制帧（`64 KiB` 元数据 + `20 MiB` 载荷，Android 自动降级为分块 base64 JSON）发送原图，Rust 内存 `SourceCache` 按会话 `generation` 隔离最多保留 2 张源图以便复用 `sourceId`。
- 处理链严格限制 `<= 20 MiB`、单边 `<= 16384 px`、总像素 `<= 2400 万`、解码内存 `<= 256 MiB`，拒绝动画与 CMYK，经 `lcms2` 将 ICC 转 sRGB，缩放先预乘 Alpha 再 Lanczos3 缩放后反预乘，JPG/WebP 二分搜索质量（最低 60）、PNG 优先无损 `oxipng` 必要时走色差受控 `exoquant` 量化。
- 导出通过系统另存为 / Android SAF，Rust 端强制 `create_new(true)` + `sync_all` 绝不覆盖已有文件。

### 4.6 全局配置云同步（Cloudflare Workers + D1 协议 v2）

- **同步范围**：同步 AI 提供商/模型/模板（含加密 API 密钥）、子渠道图片预设、采集 AI/分页/正文整理配置；主题、侧边栏、表格列偏好、历史保留天数、开发者模式与采集获取方式（WebView/CDP）严格留在本机不上传。
- **本地出箱与安全机制**（`src-tauri/src/settings_sync/`）：
  - 所有配置变更经 `ai.operations` 串行写锁本地落库并同时写入 `sync_outbox`（脱敏计划 `safe_plan_json` + AES-256-GCM 密文载荷 `sync_secure_payloads`）。
  - 后台每 5 秒轮询上传出箱；启动冷读取一次，支持顶部横幅或设置页“手动同步”（先补传待传出箱，再拉取最新云端快照）。
  - 凭据变更经 OS 文件锁 `<db>.settings-sync.lock` + `sync_credential_gc` + 7 源活跃引用扫描回收，杜绝孤儿或误删。
  - 永久校验拒绝时暂停队列并支持人工“恢复同步”：归档待传副本与密文引用，清空 `active_generation` 并在完全重启后切换到云端基线。
- **边缘服务端事务**（`workers/settings-sync/`）：
  - 绑定 D1 `first-primary` 主库会话，通过 `settings_commit_guard` 单行守卫在单个 D1 batch（预算 30 条语句）内原子检查并发 `revision`、去重 `(device_id, sequence)`、更新 `settings_state`、写入操作账本、墓碑与每批 12 条的 AES-256-GCM 密文。

### 4.7 独立离线工具 PhotoCraft 与演示边界

- 桌面端通过 `open_photocraft`（仅限 `main` 窗口调用）拉起或聚焦独立单例窗口，使用自定义协议 `photocraft://` 仅放行 `vendor/photocraft-web-0.23.1` 下的 13 条静态白名单路径，与新闻业务数据完全隔离。
- 本地旧稿件（`source_articles` / `drafts`）与发布管理页保留演示边界，所有演示记录带 `isDemo: true`，`publishArticle` 恒抛 `NOT_CONFIGURED`，不将 CMS 文章创建等同于正式发布。

---

## 5. 数据持久化与存储分布

| 存储介质                          | 位置 / 标识                                                         | 存放内容                                                                                                                                                                                           | 关键约束                                                                                                                                                         |
| --------------------------------- | ------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **本地 SQLite（SQLx 14 步迁移）** | 应用数据目录（WAL 模式）                                            | `source_articles`、`drafts`、`channel_image_presets`、`channel_edit_drafts`、`ai_providers`、`ai_models`、`ai_prompt_templates`、`harvest_settings`、`harvest_jobs`、`sync_*`（11 张同步与恢复表） | `foreign_keys = ON`、`busy_timeout = 5s`、`max_connections = 4`；草稿与原文分表；AI 模板按 `purpose` 唯一默认；`sync_secure_payloads` 强制 12B nonce AEAD 密文。 |
| **Cloudflare D1（2 步迁移）**     | 开发 / 正式独立库                                                   | `settings_state`（单行 `id=1`）、`settings_devices`、`settings_operations`、`settings_secrets`、`settings_deleted_entities`、`settings_commit_guard`                                               | `schema_version = 2`；配置 JSON `<= 1 MiB`；每批提交经 `settings_commit_guard` 原子校验；禁用观测日志与 preview URL。                                            |
| **原生安全凭据库**                | Windows Credential Manager / macOS Keychain / AndroidKeyStore       | CMS 会话令牌、AI 提供商 API 密钥、同步本地加密主密钥                                                                                                                                               | 仅 Rust 原生层或 Android `PlatformPlugin` 访问；Android 密文以 `reference` 作为 AES-GCM AAD 存于 `noBackupFilesDir`。                                            |
| **进程内存缓存**                  | 前端 TanStack Query + Jotai + `PromoteImageCache`；Rust `ImageJobs` | 列表查询结果、筛选条件、桌面未保存表单缓冲、代理图片 Blob（64/24 MiB LRU）、最多 2 张原图字节                                                                                                      | 随 `sessionEpoch` / `generation` 切换自动清空；窗口聚焦与网络恢复不自动拉取列表。                                                                                |
| **浏览器 `localStorage`**         | WebView 本地域                                                      | `pressdock.theme`、`pressdock.sidebar`、`pressdock.table.<key>.v1`                                                                                                                                 | **严禁**写入业务正文、任务数据、令牌或 API 密钥。                                                                                                                |

---

## 6. 全仓库 EGM 目录契约索引（Peanuts & Hay）

仓库所有 60 个有效代码目录均已生成经源码实证的 EGM `README.md` 契约，可按需下钻查阅具体公开符号、不变量与副作用：

| 分区                      | 顶层入口契约                                                                                                                                     | 涵盖子模块                                                                                                                                                                                                  |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **根蓝图**                | [README.md](../../README.md)                                                                                                                     | 系统总览、跨子系统边界、全局不变量与全端校验命令                                                                                                                                                            |
| **前端根与基础设施**      | [src/README.md](../../src/README.md)                                                                                                             | `app`、`atoms`、`constants`、`hooks`、`layouts`、`lib`、`types`、[services](../../src/services/README.md)（`cms`/`storage`/`tauri`）                                                                        |
| **前端组件与页面**        | [src/components/README.md](../../src/components/README.md)、[src/pages/README.md](../../src/pages/README.md)                                     | `components/{common,layout,ui}`、`pages/{Articles,Channels,Dashboard,Images,Import,Login,Publish,Settings}`                                                                                                 |
| **前端 13 个特性模块**    | [src/features/README.md](../../src/features/README.md)                                                                                           | `ai`、`articles`、`auth`、`channels`、`cms-articles`、`dashboard`、`image-presets`、`images`、`import`、`photocraft`、`publishing`、`settings`、`settings-sync`                                             |
| **Tauri / Rust 原生后端** | [src-tauri/README.md](../../src-tauri/README.md)                                                                                                 | [src-tauri/src](../../src-tauri/src/README.md)（`ai`/`cms`/`commands`/`database`/`harvest`/`harvest/worker`/`imaging`/`settings_sync`/`settings_sync/local`/`system`）、`migrations`、`android`、`examples` |
| **边缘服务与外围脚本**    | [workers/README.md](../../workers/README.md)、[scripts/README.md](../../scripts/README.md)、[userscripts/README.md](../../userscripts/README.md) | `workers/settings-sync/{migrations,src}`、构建/评测脚本、油猴一键导入脚本                                                                                                                                   |
