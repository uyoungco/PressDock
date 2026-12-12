# ai

## Overview

实现 PressDock 后端完整的 AI 能力子系统，包括：AI 供应商/模型/多用途提示词模板的数据模型与输入校验；跨平台原生安全凭据库抽象（桌面 `keyring` / Android 原生桥接）与不含明文密钥的任务执行快照；支持 `ChatCompletions` 与 `Responses` 双协议的 HTTP 网关客户端、并发任务注册与早取消机制；以及面向新闻编辑流程的三大 AI 业务能力——标题建议、正文整理 V2 编号动作计划解析与文章语义分页（含 V9 确定性动态规划分页引擎）。

## Interface

- `[mod.rs:AiError]`：统一错误结构（`code`、`message`、`pub(crate) diagnostic`），提供 `new`、`diagnosed`、`invalid`（`AI_VALIDATION`）及 `From<sqlx::Error>`（`AI_STORAGE`）。
- `[mod.rs:re-exports]`：对外导出 `AiService`、`models::*`、`PaginationBlock`、`PaginationBlockType`、`PaginationRequest`、`PaginationResult`；crate 内导出 `ExecutionSnapshot`、`BodyPlan`、`OrganizationSnapshot`、`PaginationSnapshot`、`GenerationTask` 及子模块 `credentials`、`organization`、`pagination_plan`。
- `[models.rs:Protocol]` / `[models.rs:Compatibility]` / `[models.rs:AiProviderConfig]` / `[models.rs:SaveProviderRequest]` / `[models.rs:AiModelConfig]` / `[models.rs:PaginationOptions]` / `[models.rs:TemplatePurpose]` / `[models.rs:PromptTemplate]` / `[models.rs:AiSettings]` / `[models.rs:TitleSuggestionRequest]` / `[models.rs:TitleSuggestionResult]` / `[models.rs:text]` / `[models.rs:rules]`：配置、请求/响应 DTO 及校验函数。
- `[credentials.rs:AiVault]` / `[credentials.rs:NativeAiVault]`：`pub(crate)` 安全凭据存取 trait（`load`/`save`/`clear`）与平台实现。
- `[execution.rs:ExecutionSnapshot]` / `[execution.rs:Database::ai_execution_snapshot]`：`pub(crate)` 执行快照（固定 `model`、`provider` 与 `credential_ref`）及从 SQLite 构建快照的方法。
- `[client.rs:GenerationTask]` / `[client.rs:generation_request]` / `[client.rs:AiService]`：生成任务类型、双协议请求构造函数与核心服务（提供 `new`、`cancel`、`run`、`save_provider`、`delete_config`、`list_models`、`generate_text`、`generate_for_task`、`generate_snapshot` 及用于串行化配置变更的 `operations: tokio::sync::Mutex<()>`）。
- `[organization.rs:ORGANIZATION_CONTRACT]` / `[organization.rs:OrganizationSnapshot]` / `[organization.rs:BodySplit]` / `[organization.rs:BodyMove]` / `[organization.rs:BodyPlan]` / `[organization.rs:render_prompts]` / `[organization.rs:validate_variables]` / `[organization.rs:parse]`：正文整理 V2 输出契约、执行快照、提示词渲染与编号动作计划解析。
- `[pagination.rs:PaginationBlockType]` / `[pagination.rs:PaginationBlock]` / `[pagination.rs:PaginationRequest]` / `[pagination.rs:SemanticPagination]` / `[pagination.rs:PaginationResult]` / `[pagination.rs:PaginationSnapshot]` / `[pagination.rs:PaginationPlan]` / `[pagination.rs:AiService::suggest_pagination]` / `[pagination.rs:AiService::paginate_snapshot]`：手动与导入共用的文章语义分页接口。
- `[pagination_plan.rs:whitespace]` / `[pagination_plan.rs:count]` / `[pagination_plan.rs:sentences]` / `[pagination_plan.rs:plan]`：与 JS `/\s/u` 对齐的空白/字数统计、引号感知分句偏移计算与 V9 动态规划分页引擎。
- `[titles.rs:AiService::suggest_titles]` / `[titles.rs:render]` / `[titles.rs:candidates]` / `[titles.rs:validate_variables]`：AI 标题建议入口、防级联替换的单次扫描 `{{var}}` 模板渲染器与候选清洗去重器。

## Invariants

- `[mod.rs:AiError::fmt]` / `[models.rs:SaveProviderRequest]` / `[execution.rs:ExecutionSnapshot]`：自定义 `Debug` 仅输出错误码，严禁泄露响应体、请求体、凭据或带认证的 URL；`SaveProviderRequest` 不派生 `Debug` 且密钥单向写入，永不通过 `AiProviderConfig` 或 `ExecutionSnapshot` 暴露。
- `[models.rs:SaveProviderRequest::validate]` / `[models.rs:Compatibility::validate]` / `[models.rs:AiModelConfig::validate]` / `[models.rs:PaginationOptions::validate]` / `[models.rs:PromptTemplate::validate]`：所有配置与请求 DTO 启用 `deny_unknown_fields`；`base_url` 仅允许 `https`（`localhost`/`127.0.0.1`/`[::1]` 允许 `http`）且禁止认证信息/查询串/片段；`api_key` 非空白、`<= 8192` 字节且无控制字符；`max_output_tokens <= context_window`；分页字数满足 `1 <= min_chars <= target_chars <= max_chars <= 10_000`；`Pagination` 模板须含 `pagination_options`，`BodyOrganization` 禁止含 `pagination_options`。
- `[credentials.rs:NativeAiVault]`：底层凭据库错误统一收敛为 `AI_CREDENTIAL_STORE` 通用提示；桌面删除不存在的凭据（`NoEntry`）幂等成功。
- `[client.rs:AiService::with_vault]` / `[client.rs:AiService::run]` / `[client.rs:AiService::cancel]`：HTTP 客户端禁用自动重试与重定向（连接 10s、请求 120s）；`job_id` 须为合法 UUID，并发上限 4（超限报 `AI_BUSY`），提前取消墓碑保留 60s（总表上限 256），`JobGuard::drop` 保证回收，`biased` `tokio::select!` 优先响应取消返回 `AI_CANCELLED`。
- `[client.rs:AiService::save_provider]` / `[client.rs:AiService::delete_config]`：经 `operations` 互斥锁串行化；`create_only` 禁止覆盖已有提供商；密钥替换采用“先写新凭据 → 落库（失败回滚新凭据）→ 删旧凭据”；删除 `provider`/`model` 前校验 `harvest_model_in_use` 与模板引用。
- `[client.rs:AiService::request]` / `[client.rs:generation_request]` / `[client.rs:AiService::generate_resolved]`：`android-demo` 特性下禁止外网请求（返回 `DEMO_ONLY`）；响应流硬上限 2 MiB；结构化任务强制 JSON 输出与默认 `max_output_tokens`（`Metadata` 8192，`Pagination`/`Organization` 4096），并要求 `finish_reason == "stop"` / `status == "completed"`（截断报 `AI_OUTPUT_LIMIT`，未完成报 `AI_OUTPUT_INCOMPLETE`）；`api.deepseek.com` 的分页/整理任务未设 `reasoning_effort` 时默认关闭推理模式；观察回调仅接收 `redact` 脱敏后的响应 JSON。
- `[organization.rs:parse]` / `[organization.rs:render_prompts]`：严格要求模型仅输出含 `version`（`== 2`）与 `actions` 两键的 JSON 对象，禁止改写或返回正文/HTML；仅允许 `{{title}}`/`{{blocks}}`。
- `[pagination.rs:AiService::paginate_snapshot]` / `[pagination.rs:validate_semantic]` / `[pagination_plan.rs:plan]`：块 ID 须为连续 `B1..=Bn`（上限 10_000 块、JSON 上限 4 MB），全零字数直接返回空计划；`bind_after`/`prefer_after` 须各自严格递增、无重复、无交集（违例报 `AI_PAGINATION_RESPONSE`）；V9 动态规划强制保护图文绑定、`keep_with_next`、标题/来源边界、未闭合引号/括号与首尾最小页长，并禁止产生不含正文/图注的空页。
- `[titles.rs:render]` / `[titles.rs:candidates]` / `[titles.rs:AiService::suggest_titles]`：`render` 单次扫描禁止级联替换；候选仅接受 JSON 字符串数组（兼容代码围栏），经去空白、无控制字符、字数 `<= max_length`、去重与截断，无有效候选返回 `AI_NO_CANDIDATES`。

## Side Effects

- `[credentials.rs:NativeAiVault::load]` / `[credentials.rs:NativeAiVault::save]` / `[credentials.rs:NativeAiVault::clear]`：通过 `keyring`（`com.example.pressdock.ai`）或 Android 原生插件（`loadAiSecret`/`saveAiSecret`/`deleteAiSecret`）读写/删除系统凭据库（经 `spawn_blocking` 执行）。
- `[execution.rs:Database::ai_execution_snapshot]` / `[client.rs:AiService::save_provider]` / `[client.rs:AiService::delete_config]` / `[pagination.rs:AiService::suggest_pagination]` / `[titles.rs:AiService::suggest_titles]`：在 SQLite 中读写 AI 配置与引用状态。
- `[client.rs:AiService::request]` / `[client.rs:AiService::list_models]` / `[client.rs:AiService::generate_resolved]`：通过 `reqwest::Client` 向外部 AI 网关发起 HTTP/HTTPS 调用（`GET /models`、`POST /chat/completions`、`POST /responses`），并对观察回调推送脱敏响应。
- `[client.rs:AiService::run]` / `[client.rs:AiService::cancel]`：读写进程内任务表并通过 `tokio::sync::watch` 广播取消信号。

## Verification

在 `src-tauri` 目录下执行：

```bash
cargo test --locked
```
