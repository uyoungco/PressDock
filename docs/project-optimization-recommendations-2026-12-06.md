# PressDock 项目优化与修复建议

- **分析日期**：2026-12-06
- **分析范围**：前端（React 19 / TypeScript 6 / Vite 8）、Rust 后端（Tauri 2 / Tokio / SQLx 0.9）、Cloudflare Workers（`workers/settings-sync`）、构建与 CI 配置、仓库工程治理
- **代码规模基线**：前端 `src/`（不含测试）约 28,222 行；Rust 后端 `src-tauri/src/` 约 24,237 行

---

## 1. 总体评价

PressDock 当前具备非常扎实的工程基础：

- **分层纪律清晰**：前端到 Rust 的 `UI → features/service → services/tauri → Rust → SQLx` 调用边界执行严格，组件未直接调用 `invoke`，且几乎无 `as any` 或 `eslint-disable` 绕过。
- **安全边界严谨**：敏感凭据落入系统凭据库（Keychain / Credential Manager），业务正文与密钥不写入 `localStorage`，图片加载使用独立隔离的 HTTP 客户端，SQLite 已启用 `WAL`、`foreign_keys` 和 `busy_timeout`。
- **测试覆盖较完善**：前端 Vitest、Rust `cargo test`、Node 脚本测试及 Workers 测试均有配套用例。

本次梳理聚焦在**首屏性能与包体积、运行健壮性、架构可维护性、工程化与 CI 闭环**四个维度的可落地改进项。

---

## 2. 优先级总览

| 编号   | 优先级 | 类别          | 优化项                                                                       | 关键文件                                                                                        | 预期收益                                                   |
| ------ | ------ | ------------- | ---------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| OPT-01 | P0     | 性能 / 打包   | 拆分 `previewHtml`，修复文章页 Tiptap 懒加载失效                             | `src/features/cms-articles/ReviewDialogs.tsx`、`editor-content.ts`                              | 文章页首屏 JS 减少约 350–400 KB                            |
| OPT-02 | P0     | 健壮性        | 修复文章分类选择非空断言（`!`）潜在崩溃                                      | `src/features/cms-articles/EditorSheet.tsx`                                                     | 消除分类刷新/缺失时的运行时异常                            |
| OPT-03 | P0     | 健壮性        | 为 `CmsService.image_urls` 白名单增加容量上限                                | `src-tauri/src/cms/client.rs`                                                                   | 防止长时间办公会话内存无界增长                             |
| OPT-04 | P0     | 工程一致性    | 补齐 `package.json` 缺失的 `image:qa` 脚本                                   | `package.json`、`README.md`                                                                     | 修复 README 验收命令无法运行问题                           |
| OPT-05 | P1     | 性能 / IPC    | 图片处理与预览链路去 Base64 化 + 原图会话缓存 + WebP 预览                    | `src/features/images/service.ts`、`src-tauri/src/imaging/mod.rs`、`src-tauri/src/cms/images.rs` | 消除 20 MiB 图片 Base64 33% 膨胀与重复解码卡顿             |
| OPT-06 | P1     | 性能 / 启动   | 合并冷启动 `block_on`，异步化非阻塞清理任务                                  | `src-tauri/src/lib.rs`                                                                          | 缩短桌面端冷启动首屏白屏耗时                               |
| OPT-07 | P1     | 健壮性 / 并发 | 消除异步函数同步 I/O、完善取消响应与无 panic 锁处理                          | `src-tauri/src/imaging/mod.rs`、`settings_sync/local.rs`、`harvest/cdp.rs`                      | 降低 `panic = "abort"` 闪退风险并提升并发响应              |
| OPT-08 | P1     | 打包 / 分发   | 桌面/移动端视图与设置页 Tab 按需懒加载                                       | `src/pages/Articles/index.tsx`、`Channels/index.tsx`、`Settings/index.tsx`                      | 减少桌面/移动端跨端代码互相拖累                            |
| OPT-09 | P1     | 构建 / 体积   | PhotoCraft 16 MB 静态资源由 `include_bytes!` 迁至外部资源分发                | `src-tauri/src/photocraft.rs`、`src-tauri/tauri.conf.json`                                      | 缩小主二进制体积并显著加快 Release LTO 链接                |
| OPT-10 | P1     | 分发前置      | 替换示例应用标识符 `com.example.pressdock`                                   | `src-tauri/tauri.conf.json`                                                                     | 规避后续签名、Keychain 标识与升级路径迁移风险              |
| OPT-11 | P2     | 可维护性      | 拆分前端巨型组件（`RichTextEditor` / `ModelSettings` / `ImageProcessor` 等） | `src/features/cms-articles/RichTextEditor.tsx` 等                                               | 降低单文件认知负担，提升复用与可测性                       |
| OPT-12 | P2     | 架构一致性    | 强化 `settings_sync` 强类型校验并沉淀双端共享测试向量                        | `src-tauri/src/settings_sync/mod.rs`、`workers/settings-sync/src/protocol.ts`                   | 消除 10+ 处 `Value` `.unwrap()`，防止 Rust/Worker 协议漂移 |
| OPT-13 | P2     | 工程化 / CI   | 恢复并补全 CI 流水线与 ESLint 覆盖范围                                       | `.github/workflows/ci.yml`、`eslint.config.js`                                                  | 恢复自动化质量门禁，覆盖 `scripts/` 与 `workers/`          |
| OPT-14 | P2     | 可维护性      | 拆分超大 Rust 模块（`harvest/worker.rs`、`settings_sync/local.rs`）          | `src-tauri/src/harvest/worker.rs`、`settings_sync/local.rs`                                     | 职责解耦，便于单元测试与维护                               |
| OPT-15 | P3     | 仓库治理      | 治理 Git 仓库二进制膨胀（`artifacts/` 34 MB、`vendor/` 16 MB）               | `artifacts/`、`vendor/`                                                                         | 控制 Git 对象库与 clone 体积持续增长                       |
| OPT-16 | P3     | 技术债 / 文档 | 评估统一 Radix/Base UI 原语库，精简 53 KB `README.md`                        | `package.json`、`README.md`                                                                     | 降低前端依赖体积与新人上手门槛                             |

---

## 3. 详细修复与优化方案

### 3.1 性能与包体积优化

#### OPT-01：拆分 `previewHtml`，修复文章页懒加载失效

- **现状与问题**：
  - `src/features/cms-articles/EditorSheet.tsx`（第 34 行）已使用 `lazy(() => import("./RichTextEditor"))` 延迟加载富文本编辑器。
  - 但 `src/features/cms-articles/ReviewDialogs.tsx`（第 25 行）静态导入了 `import { previewHtml } from "./editor-content"`，而 `src/features/cms-articles/editor-content.ts`（第 1–8 行）在顶层导入了全套 `@tiptap/core`、`@tiptap/starter-kit`、`@tiptap/extension-image`、`@tiptap/extension-text-align`、`@tiptap/extensions`、`@tiptap/pm/model`、`dompurify` 和 `editor-page-break.ts`。
  - 这导致文章列表页在未打开编辑器的情况下就同步加载完整编辑器依赖，构建产物 `dist/assets/Articles-*.js` 膨胀至 **482 KB**（`RichTextEditor-*.js` 自身仅 62 KB）。
- **修复方案**：
  1. 新建 `src/features/cms-articles/preview-html.ts`，仅保留不依赖 Tiptap Schema 的纯 `DOMPurify` 预览净化函数 `previewHtml`。
  2. 将 `ReviewDialogs.tsx` 改为从 `./preview-html` 导入 `previewHtml`；`editor-content.ts` 保留重导出以兼容现有引用。
  3. 同步评估将 `ReviewDialogs`、`EditorSheet`、`MaterialForm` 在非打开状态下按需 `lazy()` 加载。
- **验收标准**：
  - 运行 `npm run build` 后，检查 `dist/assets/Articles-*.js` 不再包含 `prosemirror` / `tiptap`，主 chunk 体积显著下降；
  - `npm test` 中文章列表、审核预览与编辑器相关测试全部通过。

#### OPT-05：图片处理与预览链路去 Base64 化 + 原图会话缓存 + WebP 预览

- **现状与问题**：
  - `src/features/images/service.ts`（第 80–154 行）与 `src-tauri/src/imaging/mod.rs`（第 80–351 行）在 `inspect`、`process`、`export` 三步均将最高 20 MiB 图片经 `FileReader.readAsDataURL` 编成 ~27 MiB Base64 放入 JSON 走 IPC。
  - 用户调整裁剪框、尺寸或质量再次点击“处理预览”时，每次都会重新传输并从头解码完整原图。
  - `src-tauri/src/imaging/mod.rs`（第 287 行）中 `inspect` 强制将 1600px 预览图编码为无损 PNG（体积常达数 MB），前端 `blobFromBase64` 又通过 `atob` + `Uint8Array.from` 逐字符拷贝，阻塞主线程。
  - `src-tauri/src/cms/images.rs`（第 129 行）列表图片加载同样经 Base64 JSON 返回。
- **修复方案**：
  1. 利用 Tauri 2 原生二进制 IPC（`tauri::ipc::Response` 返回二进制字节，请求端走 `ArrayBuffer` / 自定义 header 携带轻量元数据），消除 Base64 膨胀与主线程 `atob` 开销。
  2. 在 Rust `ImageJobs` 中引入短期内存图片会话缓存（按 `sessionId` 保存原图校验后的字节或已解码 `DynamicImage`，限定最大条目数如 2–3 张，并在关闭处理器、更换图片或退出登录时主动释放），调参重算直接复用缓存。
  3. 将 `inspect` 的预览输出编码从 PNG 切换为 WebP（支持透明通道、体积更小、编码更快）。
- **验收标准**：
  - 20 MiB 源图连续调整参数重跑处理时，不再重复上传或解码原图；
  - 保持现有安全边界不变（图片原图与处理结果不落盘、不写 `localStorage`，登录状态变化立即取消并清理缓存）；
  - Rust `imaging::tests` 与前端 `image-processing-service.test.ts`、`image-processor.test.tsx` 全部通过。

#### OPT-06：优化桌面端冷启动阻塞链

- **现状与问题**：
  - `src-tauri/src/lib.rs`（第 30–62 行）在 `.setup()` 构建主窗口前连续执行了 5 次独立的 `tauri::async_runtime::block_on`，其中 `database.harvest_cleanup()`（历史任务与孤立原文清理）和 `harvest::bridge::Bridge::start(...)`（本机油猴桥接监听）均在主窗口创建前同步阻塞。
- **修复方案**：
  1. 将主窗口创建前强依赖的初始化（目录创建、数据库打开、`harvest_recover`、读取 `developer_mode`）合并为单次异步块执行。
  2. 将 `harvest_cleanup()` 调整到主窗口创建之后的后台任务中异步执行（通过事件或状态查询暴露 `cleanup_warning`），避免历史数据量大时拖慢启动首屏。
- **验收标准**：
  - 主窗口创建前不再等待历史清理完成；
  - 仍严格保持“先 `harvest_recover()` 恢复不确定状态，再启动 worker 与清理”的执行先后顺序。

#### OPT-08：桌面 / 移动端视图与设置页 Tab 按需懒加载

- **现状与问题**：
  - `src/pages/Articles/index.tsx`（第 3 行）静态导入 `MobileArticles`（740 行）；
  - `src/pages/Channels/index.tsx`（第 4 行）静态导入 `MobileChannelView`（505 行）；
  - `src/pages/Settings/index.tsx`（第 3、19–22 行）静态导入 `MobileSettings` 及全部 7 个设置模块（含 1,051 行的 `ModelSettings`、653 行的 `TemplateSettings`、613 行的 `HarvestSettings`、578 行的 `ImagePresetSettings`）。
- **修复方案**：
  - 对跨平台视图（`MobileArticles`、`MobileChannelView`、`MobileSettings`）及设置页非首屏 Tab 改用 `React.lazy` + `Suspense` 按需加载（同时保持未保存 Tab 切换时的状态保留策略，挂载后继续保持存活即可）。
- **验收标准**：
  - 桌面端首次进入“文章管理 / 渠道素材 / 系统设置”时不加载移动端专用视图代码；
  - 设置页切换 Tab 保留未保存表单的行为测试（`settings-desktop.test.tsx`）保持通过。

#### OPT-09：PhotoCraft 静态资源从 `include_bytes!` 迁至外部资源分发

- **现状与问题**：
  - `src-tauri/src/photocraft.rs`（第 79–119 行）通过 `include_bytes!` 将 `vendor/photocraft-web-0.23.1/`（约 16 MB）直接嵌入可执行文件数据段。在 `Cargo.toml` 启用 `lto = true`、`codegen-units = 1` 的情况下，显著拉长 Release 编译/链接时间并增大主二进制体量。
- **修复方案**：
  - 通过 `src-tauri/tauri.conf.json` 的 `bundle.resources` 将 `vendor/photocraft-web-0.23.1` 随安装包分发；
  - 在 `photocraft::resource` 中沿用现有的严格路径白名单映射，从 `app.path().resource_dir()` 按需读取文件（禁止路径拼接遍历），保留原有 `webview_label == "photocraft"`、CSP 与只读方法校验。
- **验收标准**：
  - 桌面开发模式与安装包构建均能正常打开 PhotoCraft 并加载 WASM；
  - 保持无法通过自定义协议读取任意磁盘文件的安全约束。

---

### 3.2 健壮性与潜在缺陷修复

#### OPT-02：修复文章分类选择非空断言风险

- **现状与问题**：
  - `src/features/cms-articles/EditorSheet.tsx`（第 188–195 行）：
    ```ts
    onValueChange={(value) =>
      onChange({
        ...input,
        classId: Number(value),
        className: classes.find((item) => item.id === Number(value))!.name,
      })
    }
    ```
  - 当 `classes` 异步刷新或 `value` 不在列表中时，非空断言 `!` 会导致运行时 `TypeError`。
- **修复方案**：
  - 改为安全查找：
    ```ts
    onValueChange={(value) => {
      const id = Number(value);
      const matched = classes.find((item) => item.id === id);
      if (!matched) return;
      onChange({ ...input, classId: matched.id, className: matched.name });
    }}
    ```
- **验收标准**：消除非空断言，并补充异常边界单测。

#### OPT-03：为 `CmsService.image_urls` 白名单增加容量上限

- **现状与问题**：
  - `src-tauri/src/cms/client.rs`（第 61 行）中 `SessionState.image_urls: HashSet<String>` 在每次列表、详情查询和上传时不断 `insert`，仅在退出登录或换号时清空。文章列表支持最高 500 条/页（最多 1,500 个 URL），长时间运行会持续占用内存。
- **修复方案**：
  - 封装一个轻量的有界白名单结构（如 `HashSet<String>` + `VecDeque<String>` 实现 FIFO/LRU，容量上限设为 10,000），超出上限时淘汰最早 URL。
- **验收标准**：
  - 既有测试 `image_urls_are_scoped_to_list_results_and_session_generation` 保持通过；
  - 新增上限淘汰单元测试，验证超出上限后集合长度稳定且新 URL 正常命中。

#### OPT-07：消除异步同步阻塞、优化任务取消与无 panic 锁处理

- **现状与问题**：
  1. **排队取消延迟**：`src-tauri/src/imaging/mod.rs`（第 258 行）任务在 `self.permit().await` 等待信号量期间未监听取消标记，用户取消排队中的任务后需等待前一个任务完成才会退出。
  2. **异步上下文同步文件 I/O**：`src-tauri/src/settings_sync/local.rs`（第 88–102 行）的 `async fn credential_guard` 中直接调用同步 `std::fs::File::options()` 创建锁文件，可能阻塞 Tokio worker 线程。
  3. **生产路径 `.expect()` 风险**：`src-tauri/Cargo.toml`（第 74 行）release 配置了 `panic = "abort"`，而 `src-tauri/src/harvest/cdp.rs`（第 189–724 行）存在 10+ 处 `.lock().expect("CDP ...")` 及若干 `.as_ref().expect(...)`。
- **修复方案**：
  1. `ImageJobs` 增加 `Notify`（或 `watch::channel`），在 `ImageJobs::run` 等待 `permit` 时通过 `tokio::select!` 监听取消信号并立即返回 `cancelled()`。
  2. 将 `credential_guard` 中的文件创建/删除操作移入 `tokio::task::spawn_blocking` 或改用 `tokio::fs::OpenOptions`。
  3. 为 `harvest/cdp.rs` 的 `Mutex` 访问提供统一的 lock helper（使用 `.unwrap_or_else(|e| e.into_inner())`），并将 `Option::expect` 改为 `ok_or_else(...)` 返回受控业务错误。
- **验收标准**：`cargo test --locked` 与 `cargo clippy --locked --all-targets -- -D warnings` 全通过，且新增“排队期间立即取消”的异步测试用例。

#### OPT-10：尽早替换示例应用标识符

- **现状与问题**：
  - `src-tauri/tauri.conf.json`（第 5 行）当前配置为 `"identifier": "com.example.pressdock"`。该值会影响应用数据目录（macOS/Linux）、系统凭据库服务标识、Android 包名以及未来代码签名和自动更新配置。
- **修复方案**：
  - 在正式大范围分发前确定团队正式反向域名标识符（如 `com.<org>.pressdock`），并在发布说明中规划好本地 SQLite 数据目录与系统凭据的平滑迁移策略。

---

### 3.3 架构与可维护性优化

#### OPT-11：拆分前端巨型组件（God Components）

- **现状与问题**：当前核心交互逻辑高度集中在少数 600–1,480 行单文件中，状态耦合度高：
  - `src/features/cms-articles/RichTextEditor.tsx`（**1,483 行**，10 个 `useState`、8 个 `useRef`）
  - `src/features/ai/ModelSettings.tsx`（**1,051 行**，混杂桌面紧凑态与移动端两套草稿状态机）
  - `src/features/images/ImageProcessor.tsx`（**936 行**，**17 个 `useState`**）
  - `src/features/cms-articles/PaginationAssistant.tsx`（757 行）
  - `src/pages/Import/index.tsx`（740 行）
  - `src/pages/Articles/MobileArticles.tsx`（740 行）
- **修复方案**：
  - **`RichTextEditor`**：按职责拆分为 `EditorToolbar.tsx`、`EditorLinkDialog.tsx`、`EditorSourceDialog.tsx`、`useEditorImageUpload.ts`，主组件聚焦编辑器实例编排。
  - **`ImageProcessor`**：使用 `useReducer` 将裁剪、缩放、预设锁定、处理预览与导出状态收敛为显式状态机，避免 17 个 `useState` 出现中间态不一致。
  - **`ModelSettings`**：抽离 `useModelSettingsDrafts.ts` 统一桌面/移动草稿读写，拆分 `ProviderForm.tsx`、`ModelForm.tsx` 与 `ModelCatalogDialog.tsx`。
  - 其余 700 行级页面按“控制器 hook + 展示子组件”渐进拆解，遵循单一职责原则。
- **验收标准**：重构过程纯内部结构整理，不改变外部 Props 契约与业务行为，原有 Vitest 用例零回归。

#### OPT-12：强化 `settings_sync` 强类型与双端共享契约测试

- **现状与问题**：
  - `src-tauri/src/settings_sync/mod.rs`（798 行）与 `workers/settings-sync/src/protocol.ts` 分别在 Rust 和 TypeScript 中手工维护同一套动态字段校验与 diff/patch 规则。
  - Rust 侧直接通过字符串键操作 `serde_json::Value`，包含十余处依赖前置检查才安全的 `.unwrap()`（第 398–688 行），重构时极易引入隐性 panic 或双端规则漂移。
- **修复方案**：
  1. 在 Rust 侧定义强类型同步 DTO 与 `ChangeOp` 枚举，反序列化即完成基础结构校验，消除动态 `Value` 字符串下标和 `.unwrap()`。
  2. 参考分页模块的 `src/test/fixtures/pagination-shared.json`，建立一份跨 Rust 与 Worker 的共享协议测试向量（覆盖合法 patch、引用完整性错误、字段白名单拒绝、revision 递增、协议版本不匹配等），两端测试共同加载回放。
- **验收标准**：Rust `settings_sync` 模块无非测试 `.unwrap()`；共享测试向量在 `cargo test --locked` 与 `workers/settings-sync` 的 `npm test` 中全部通过。

#### OPT-14：拆分超大 Rust 核心模块

- **现状与问题**：
  - `src-tauri/src/harvest/worker.rs`（912 行）混合了队列调度、上下文追踪、单任务执行管线与状态机转换；
  - `src-tauri/src/settings_sync/local.rs`（822 行）混合了本地状态读写、文件锁凭据保护、加密载荷与补传队列管理。
- **修复方案**：
  - 将 `harvest/worker.rs` 拆分为 `worker/mod.rs`（服务与调度循环）、`worker/context.rs`（进度与调试事件追踪）、`worker/pipeline.rs`（采集→格式化→AI 整理/元数据/分页→CMS 提交管线）。
  - 将 `settings_sync/local.rs` 拆分为快照存取、锁与安全载荷、补传队列（outbox）三个子模块。

---

### 3.4 工程化、CI 与仓库治理

#### OPT-04：补齐 `package.json` 缺失的 `image:qa` 脚本

- **现状与问题**：
  - `README.md`（第 188 行）记录使用 `npm run image:qa` 进行隔离图片处理验收，且 `scripts/image-qa.mjs` 已存在于仓库中，但 `package.json` 的 `scripts` 中未定义该命令。
- **修复方案**：
  - 在 `package.json` 的 `scripts` 中补充 `"image:qa": "node scripts/image-qa.mjs"`，或若该脚本已废弃则同步更新 `README.md`。

#### OPT-13：恢复并补全 CI 流水线与 Lint 覆盖

- **现状与问题**：
  - `.github/workflows/ci.yml`（第 11 行）当前通过 `if: ${{ false }}` 禁用了全部 CI 任务；
  - 即使启用，CI 也遗漏了 `README.md` 中要求的脚本测试和 Worker 检查：
    - `node --test scripts/pagination-eval.test.mjs`
    - `node --test scripts/build-android.test.mjs`
    - `workers/settings-sync` 目录下的 `npm ci && npm run typecheck && npm test`
  - `eslint.config.js`（第 9 行）仅校验 `src/**/*.{ts,tsx}`，未覆盖 `scripts/` 与 `workers/`。
- **修复方案**：
  - 将轻量检查（`lint`、`format:check`、前端/脚本/Worker 测试、`cargo fmt/clippy/test`）拆分为独立 `check` job，按 PR/push 触发；将耗时的多平台打包 `tauri build` 保留为 `workflow_dispatch` 或 tag 触发，兼顾成本与质量门禁。
  - 在 `eslint.config.js` 中按需补充对 `scripts/**/*.mjs` 和 `workers/settings-sync/src/**/*.ts` 的检查配置。

#### OPT-15：治理 Git 仓库二进制膨胀

- **现状与问题**：
  - 当前 Git 直接追踪了 511 个 `artifacts/`（34 MB，主要为历史 QA 截图）和 `vendor/photocraft-web-0.23.1/`（16 MB）文件，合计 **50 MB**，且每次 UI 验收都会继续增大仓库体积。
- **修复方案**：
  - 约定后续 QA 截图与录屏不直接提交至主仓库（改为挂在 PR/Release 附件或外部文档库，仓库仅保留文本验收记录）；
  - `vendor/photocraft-web-*` 改为由构建脚本按固定版本号与 SHA256 校验自动拉取到本地缓存目录（或迁移至 Git LFS）。

#### OPT-16：UI 原语库统一评估与 `README.md` 瘦身

- **现状与问题**：
  - `package.json` 同时依赖 `radix-ui`（^1.8.1）和 `@base-ui/react`（^1.9.0），构建产物同时打包了两套 headless UI 基础层（`model-*.js` 102 KB 包含 Base UI，同时 `index-*.js` / `button-*.js` / `scroll-area-*.js` 包含 Radix），增加体积与键盘/浮层交互维护差异。
  - `README.md` 长度已达 **53 KB**，混杂了大量逐次迭代的功能细节与历史验收链接。
- **修复方案**：
  - 中长期按组件逐步评估统一到单一 headless UI 库（项目 `.agents/skills/migrate-radix-to-base` 已有迁移指南）；
  - 将 `README.md` 精简为“项目简介、技术栈、快速启动、核心目录、检查与构建命令、专题文档索引”，细粒度功能说明下沉到 `docs/` 对应文档。

---

## 4. 建议实施路线图

### 第一阶段：快速止血与立竿见影的优化（约 0.5–1 人日）

- **OPT-01**：抽离 `previewHtml` 恢复 `Articles` 懒加载
- **OPT-02**：修复 `EditorSheet.tsx` 分类选择非空断言
- **OPT-03**：为 `CmsService.image_urls` 增加有界容量控制
- **OPT-04**：补齐 `package.json` 的 `image:qa` 脚本

### 第二阶段：核心体验与后端稳健性升级（约 2–3 人日）

- **OPT-05**：图片处理与预览切换 Tauri 二进制 IPC + 会话缓存 + WebP 预览
- **OPT-06**：优化桌面冷启动 `setup()` 阻塞链
- **OPT-07**：修复异步阻塞 I/O、排队立即取消与 `harvest/cdp.rs` 锁健壮性
- **OPT-08**：跨平台视图与设置页 Tab 按需懒加载
- **OPT-09**：PhotoCraft 资源改为外部 bundle 分发

### 第三阶段：架构治理与长期可维护性（按迭代排期）

- **OPT-10**：确定正式应用标识符及迁移预案
- **OPT-11 & OPT-14**：分批拆分前后端超大文件
- **OPT-12**：`settings_sync` 强类型改造与跨端共享测试向量
- **OPT-13 / OPT-15 / OPT-16**：恢复并补全 CI 门禁、治理二进制提交与精简文档
