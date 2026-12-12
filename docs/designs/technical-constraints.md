# PressDock 技术约束与系统不变量手册

> 本文档汇总 PressDock 全栈开发必须遵守的工程红线与代码级系统不变量。所有约束均对应仓库中已落地的源码检查、数据库约束或权限清单；任何新设计与重构不得弱化或绕过下列条款。

---

## 1. 架构分层与 IPC 边界约束

1. **单向五层调用链路**（`[src/services/tauri/client.ts:invokeCommand]`、`[src-tauri/src/commands/mod.rs]`）
   - 业务数据访问必须严格遵循 `UI -> 业务服务 (src/features/*) -> 类型化 IPC (src/services/tauri/*) -> Rust 命令 (src-tauri/src/commands/*) -> SQLx / 外部网关`。
   - 前端页面、布局与基础 UI 组件禁止直接调用 `@tauri-apps/api/core` 的 `invoke` 或拼接 SQL。
2. **命令鉴权与代际守卫**（`[src-tauri/src/commands/system.rs:get_app_info]`、`[src-tauri/src/cms/client.rs:CmsService::ensure_generation]`、`[src-tauri/src/commands/channel_drafts.rs:channel_draft_save]`）
   - 61 个已注册 `#[tauri::command]` 中，仅 6 个非认证命令（`get_app_info`、`health_check`、`ai_cancel`、`image_cancel`、`image_release`、`open_photocraft`）免 CMS 会话校验，另有 3 个认证生命周期入口命令（`cms_login`、`cms_restore_session`、`cms_logout`）负责建立、恢复与退出会话；其余全部业务命令（含 `list_articles`、`create_demo_article`）均强制验证有效 CMS 会话——其中 `channel_draft_*` 经 `DraftGate` 与 `cms.draft_user()` 绑定账号，其余关键业务读写命令在执行后复核 `cms.ensure_generation(generation)`。
3. **最小权限 ACL 与窗口隔离**（`[src-tauri/build.rs:main]`、`[src-tauri/capabilities/default.json]`、`[src-tauri/capabilities/android.json]`、`[src-tauri/src/commands/harvest.rs:harvest_open_devtools]`、`[src-tauri/src/commands/photocraft.rs:open_photocraft]`）
   - 全部能力权限仅绑定 `main` 窗口；Android 能力集（56 项）较桌面（63 项）裁剪 7 项桌面专属命令。
   - `harvest_open_devtools` 与 `open_photocraft` 强制校验 `window.label() == "main"`；采集来源 WebView 不拥有任何业务 IPC 权限。
   - `tauri.conf.json` 生产 CSP 禁用 `object`/`frame`，`connect-src` 仅放行 `ipc:` / `http://ipc.localhost`。
4. **二进制 IPC 帧与 Android 传输约束**（`[src/services/tauri/images.ts:packBinaryFrame]`、`[src-tauri/src/imaging/mod.rs:decode_frame]`）
   - 二进制帧限定元数据 `<= 64 KiB`、图片载荷 `<= 20 MiB`，接收端严格校验 `byteLength === meta.byteSize`；Android 端自动降级为分块 base64 JSON 传输。
5. **Android 构建开关一致性**（`[src-tauri/build.rs:main]`）
   - Android 编译时 `CARGO_FEATURE_ANDROID_DEMO` 必须与环境变量 `PRESSDOCK_DEMO=="1"` 保持一致，否则在构建期立即报错中止。

---

## 2. 安全、认证与隐私约束

1. **凭据与密钥单向驻留原生层**（`[src-tauri/src/cms/models.rs:Credential]`、`[src-tauri/src/ai/models.rs:SaveProviderRequest]`、`[src/services/tauri/ai.ts:aiIpc.saveProvider]`）
   - CMS 令牌与 AI API 密钥仅保存在 OS 钥匙串（桌面 `keyring`）或 AndroidKeyStore（`noBackupFilesDir` + `reference` AAD），绝不经 IPC 回传前端，也不写入前端状态、`baseline` 快照或执行快照 `ExecutionSnapshot`。
   - 涉密 Rust 结构体禁止派生打印明文的 `Debug` 实现。
2. **禁止业务正文与密钥写入 `localStorage`**（`[src/atoms/theme.ts:themeAtom]`、`[src/hooks/use-column-preferences.ts:useColumnPreferences]`）
   - `localStorage` 仅允许存储 3 类非敏感 UI 偏好：`pressdock.theme`、`pressdock.sidebar`、`pressdock.table.<key>.v1`。
   - 文章正文、草稿、任务记录、令牌与密钥严禁落入 `localStorage`。
3. **诊断与错误强制脱敏**（`[src-tauri/src/error.rs:redact]`、`[src/services/tauri/client.ts:normalizeInvokeError]`）
   - Rust `redact` 强制抹除 10 个敏感字段键、认证头与 Bearer 令牌；前端 `normalizeInvokeError` 不向用户暴露底层 ACL 或未知命令原文；评测脚本不输出业务正文、密钥或远端原始错误文本。
4. **匿名图片代理与白名单**（`[src-tauri/src/cms/images.rs:ImageLoader]`、`[src/features/channels/images.ts:PromoteImageCache]`）
   - 图片加载使用独立匿名 HTTP 客户端（无 CMS 令牌、无 Cookie、最大并发 4、最多 3 次 HTTPS 重定向、上限 20 MiB），仅放行本次会话列表/详情/上传返回并登记的 HTTPS URL；图片服务器的 401 不得触发主会话登出。
5. **本机油猴桥接与外链安全**（`[src-tauri/src/harvest/bridge.rs:route]`、`[userscripts/pressdock-import.user.js:GM_xmlhttpRequest]`、`[src-tauri/src/harvest/mod.rs:source_url]`）
   - 油猴桥接仅监听 `127.0.0.1:18765`，严格校验精确 `Host` 与 `X-PressDock-Client: userscript-v1`，禁 CORS、请求体上限 `16 KiB`；油猴脚本以 `anonymous: true` 仅发送去 hash URL，不读取正文或站点 Cookie。
   - 网页采集来源域严格白名单为无端口、无凭据的 `baijiahao.baidu.com` 与 `mbd.baidu.com`（Android 采集 WebView 导航白名单限 `https` 的 `baidu.com` / `*.baidu.com`）；系统浏览器外链仅放行 `http` / `https`；登录后回跳路径经 `safeReturnPath` 校验同源、无控制字符/反斜杠且在可用路由白名单内。
6. **PhotoCraft 与右键菜单策略**（`[src-tauri/src/photocraft.rs:resource]`、`[src-tauri/src/window_policy.rs:SCRIPT]`）
   - `photocraft://` 协议仅响应 `photocraft` 窗口并严格匹配 13 条静态白名单路径，拒绝路径穿越与任意文件读取。
   - 开发者模式关闭时所有业务窗口在捕获阶段禁用原生右键菜单，仅主窗口顶层编辑器正文保留“插入分页符”自定义菜单例外（来源窗口与 iframe 不享有例外）。

---

## 3. 数据完整性、幂等与防重发约束

1. **原始素材与编辑草稿分离**（`[src-tauri/migrations/0001_initial.sql:drafts.source_id]`、`[src-tauri/src/database/repository.rs:Database::insert_article]`、`[src-tauri/src/harvest/store.rs:Database::harvest_save_raw]`）
   - `source_articles` 与 `drafts` 1:1 分表，重复初始化与写入使用 `ON CONFLICT DO NOTHING`，保存草稿不得覆盖原文。
   - 采集原文检查点一旦保存即不可变复用；删除采集记录仅清理本地无引用记录，绝不删除远端 CMS 文章。
2. **远端写操作禁止自动重试**（`[src-tauri/src/cms/articles.rs:CmsService::article_response]`、`[src-tauri/src/cms/review.rs:CmsService::review_write]`、`[src-tauri/src/harvest/worker/mod.rs:outcome_status]`）
   - CMS 新增/修改/删除/排序/审核与采集提交全部禁用自动重试；请求发出后遇到超时、断连、取消或进程中断，一律标记 `CMS_WRITE_UNCONFIRMED` 或 `Status::SubmissionUnknown`，必须由用户刷新/到 CMS 核对后再决定后续操作。
   - 审核写操作互斥执行，并在提交前做乐观新鲜度核对；单次批量审核限制 `1..=500` 篇且 ID 去重。
3. **采集开发者模式零提交保证**（`[src-tauri/src/harvest/worker/pipeline.rs:process]`、`[src-tauri/src/harvest/store.rs:Database::harvest_submitting]`、`[src-tauri/migrations/0005_harvest_developer.sql:harvest_jobs_source]`）
   - 正常任务与调试任务按 `developerMode` 分区去重；调试任务快照在提交阶段前强制结束为 `DebugCompleted`，并在 SQL 更新守卫层阻断 `developerMode = 1` 进入提交态。
4. **本地图片与预设硬性限制**（`[src-tauri/src/imaging/mod.rs:MAX_BYTES]`、`[src-tauri/src/imaging/codec.rs:decode]`、`[src-tauri/src/imaging/mod.rs:write_new]`、`[src/features/image-presets/service.ts:imagePresetsService.upload]`）
   - 静态图输入与输出强制满足：仅 JPG/PNG/WebP、体积 `<= 20 MiB`、单边 `1..=16384 px`、总像素 `<= 24,000,000`、解码内存 `<= 256 MiB`、质量 `60..=100`；拒绝动画与 CMYK。
   - 导出文件使用 `create_new(true)` + `sync_all`，绝不覆盖已有文件，失败或取消时清理残余临时文件。
   - 子渠道配图上传前强制核验文件尺寸、格式与体积上限与已锁定预设完全一致，不符直接阻断。

---

## 4. 并发隔离、锁序与配置同步约束

1. **跨会话代际一致性**（`[src/services/tauri/client.ts:invokeCommand]`、`[src/lib/query-runtime.ts:retainQueryUser]`、`[src-tauri/src/imaging/mod.rs:SourceCache]`）
   - 前端任何 IPC 返回时若 `sessionEpoch` 变更即抛 `SESSION_CHANGED` 丢弃响应；切换用户时自动清空 TanStack Query 缓存、筛选原子与代理图片缓存；Rust 内存原图缓存按会话 `generation` 隔离且最多保留 2 张。
2. **配置同步锁序与写锁互斥**（`[src-tauri/src/settings_sync/runtime.rs:SettingsSync]`、`[src/features/settings-sync/activity.ts:guardSettingsWrite]`）
   - Rust 同步子系统严格遵循固定锁序 `startup -> upload -> ai.operations -> gate`，避免死锁；前端 `settingsSyncService` 同步期间通过 `guardSettingsWrite` 同步抛出 `SETTINGS_SYNC_BUSY` 阻断全部设置写入。
   - 采集设置变更与任务入队/重试共用前端单串行队列 `harvestSettingsService`（500ms 防抖自动保存，入队前必须先 flush 落盘，且强制保留服务端 `developerMode`）。
3. **同步协议 v2 与 7 源凭据 GC**（`[src-tauri/src/settings_sync/mod.rs:validate_document]`、`[src-tauri/src/settings_sync/local/secure.rs:LocalStore::collect_locked]`、`[workers/settings-sync/src/store.ts:SettingsStore.write]`）
   - 协议强制 `schemaVersion == 2`、文档 `<= 2 MiB`、配置 `<= 1 MiB`、单操作 `1..=128` 变更、禁止删除单例、禁止墓碑复建与回退 `revision`。
   - 本地密文写入先登记 `sync_credential_gc` 再写 `AiVault` 且回读校验一致；凭据回收在 OS 文件锁 `<db>.settings-sync.lock` 下核对全部 7 个活跃引用源，确认无引用且 Vault 删除成功才移除 GC 记录。
   - Cloudflare Worker 绑定 D1 `first-primary` 主库会话，单次提交预算 `<= 30` 条语句、经 `settings_commit_guard` 实现原子回滚，最多 2 轮乐观并发重试；CMS 鉴权 GET 请求 8 秒超时最多重试 1 次（401/A0230/403 不重试）；开发与正式环境 D1 及密钥环严格隔离且关闭全部日志观测。
4. **数据库引用完整性**（`[src-tauri/src/database/ai.rs:Database::ai_delete_config]`、`[src-tauri/migrations/0003_ai_settings.sql]`）
   - 正在被模板或采集配置引用的 AI 提供商/模型删除返回 `AI_IN_USE` 拒绝；每种 `purpose`（`title` / `pagination` / `bodyOrganization`）至多存在一个默认模板。

---

## 5. 富文本编辑器、AI 排版与演示模式约束

1. **富文本保护模式与分页安全**（`[src/features/cms-articles/editor-content.ts:parseCompatible]`、`[src/features/cms-articles/editor-page-break.ts:insertionBoundary]`）
   - 载入 HTML 存在禁用标签或净化后语义往返签名不一致时，强制切入只读保护模式保全原文；粘贴与快捷键在输入法组合、上传或保存期间禁用。
   - 分页符插入与拖拽禁止拆段、禁止产生空页、禁止嵌套分页，自动越过紧随图片的 `img-caption` 保持图文同页；删除/移动分页以 `closeHistory` 隔离撤销步骤。
2. **AI 请求安全与不可改写正文**（`[src-tauri/src/ai/client.rs:AiService::with_vault]`、`[src-tauri/src/ai/organization.rs:parse]`、`[src-tauri/src/harvest/pagination.rs:paginate]`）
   - AI 网关客户端禁用自动重试与 HTTP 重定向，响应体上限 `2 MiB`，最大并发 4；结构化输出任务强制 JSON 且仅接受 `stop`/`completed` 终态，未完成文本绝不落入元数据或正文。
   - AI 正文整理（V2）仅允许返回 `version == 2` 与 `actions` 两键 JSON，AI 语义分页（V9）仅返回块编号与语义绑定；最终 HTML 全部由 Rust 本地 `LocalNode` AST 重建，强验媒体组数量与顺序守恒，绝不采用模型改写的正文文本。
3. **演示数据标识与禁止模拟发布**（`[src-tauri/src/cms/demo.rs:DemoCms]`、`[src/services/cms/mock.ts:MockCmsAdapter.publishArticle]`、`[src/features/publishing/model.ts:demoPublishJobs]`）
   - 所有 Mock / Demo 数据必须显式标记 `isDemo: true`（后端 Demo CMS 标题带 `[演示]` 前缀、图片使用 `pressdock-demo.invalid` 保留域）。
   - 旧本地文章发布接口恒抛 `ServiceError('NOT_CONFIGURED')`，演示发布任务固定为失败态；CMS 文章创建与转素材成功不等同于正式发布。
   - Android Demo 构建硬禁真实 CMS 登录、文章管理页、云端配置同步、AI 密文存取与网页采集。

---

## 6. 仓库工程与变更校验约束

1. **依赖与锁文件**：前端统一使用 `npm`，保留 [package-lock.json](../../package-lock.json) 与 [src-tauri/Cargo.lock](../../src-tauri/Cargo.lock)；未经用户明确要求不推送远程分支。
2. **代码与测试引用的 `docs/` 资产红线**：以下文件被生产代码、编译期测试或开源许可注释直接引用，改动路径前必须同步更新对应代码与测试，不得静默删除：
   - `docs/ai-body-organization/prompts/v6.txt`（生产 `TemplateSettings.tsx?raw` 及 Rust/Worker 测试）
   - `docs/ai-pagination/demo-fixtures.json`（Rust 与 Node 分页测试）
   - `docs/settings-sync/{fixtures-v1.json,fixtures-v2.json,field-map-v2.json,d1-v1.draft.sql,local-v1.draft.sql}`（Rust 与 Worker 同步测试）
   - `docs/third-party/{dice-ui.md,shadcn-LICENSE.md}`（第三方源码许可声明）
3. **提交前必跑检查矩阵**：
   - 前端：`npm run lint && npm test && npm run build && npm run format:check`
   - 脚本：`node --test scripts/pagination-eval.test.mjs && node --test scripts/build-android.test.mjs`
   - Rust（`src-tauri/`）：`cargo fmt --check && cargo test --locked && cargo clippy --locked --all-targets -- -D warnings`
   - Worker（`workers/settings-sync/`）：`npm run typecheck && npm test && npm run build`
