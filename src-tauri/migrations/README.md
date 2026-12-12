# migrations

## Overview

包含 14 个按序号执行的 SQLite/SQLx 数据库迁移脚本（`0001`–`0014`），在 `Database::open` 启动时自动执行，完整定义 PressDock 的本地持久化 Schema：原始素材与编辑草稿分离表、栏目头图预设与栏目编辑草稿表、AI 供应商/模型/多用途提示词模板表、网页采集设置与任务队列表，以及全局配置云同步与失败恢复表。

## Interface

- `[0001_initial.sql:source_articles]`：表 `(id TEXT PK, title TEXT NOT NULL, url TEXT NOT NULL, content TEXT NOT NULL, imported_at TEXT NOT NULL, is_demo INTEGER NOT NULL DEFAULT 0 CHECK(is_demo IN (0,1)))`。
- `[0001_initial.sql:drafts]` 与 `[0001_initial.sql:drafts_updated_at]`：表 `(id TEXT PK, source_id TEXT NOT NULL UNIQUE REFERENCES source_articles(id), title TEXT NOT NULL CHECK(length(trim(title)) BETWEEN 1 AND 200), content TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN ('imported','draft','review','published','failed')), created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`；索引 `drafts_updated_at ON drafts(updated_at DESC)`。
- `[0002_channel_image_presets.sql:channel_image_presets]`：表 `(channel TEXT NOT NULL, sub_channel TEXT NOT NULL, field TEXT NOT NULL CHECK(field IN ('titlePic','titlePic2')), preset TEXT NOT NULL CHECK(json_valid(preset)), PRIMARY KEY(channel, sub_channel, field))`。
- `[0003_ai_settings.sql:ai_providers]`：表 `(id TEXT PK, display_name TEXT NOT NULL, base_url TEXT NOT NULL, protocol TEXT NOT NULL CHECK(protocol IN ('chatCompletions','responses')), credential_ref TEXT, compatibility TEXT NOT NULL DEFAULT '{"maxTokensField":"max_completion_tokens","systemRole":"system","sendStore":true}' CHECK(json_valid(compatibility)))`。
- `[0003_ai_settings.sql:ai_models]`：表 `(id TEXT PK, provider_id TEXT NOT NULL REFERENCES ai_providers(id) ON DELETE CASCADE, model_id TEXT NOT NULL, display_name TEXT NOT NULL, context_window INTEGER CHECK(context_window > 0), max_output_tokens INTEGER CHECK(max_output_tokens > 0), reasoning_effort TEXT CHECK(reasoning_effort IN ('low','medium','high')), UNIQUE(provider_id, model_id))`。
- `[0003_ai_settings.sql:ai_prompt_templates]` / `[0006_ai_pagination.sql:ai_prompt_templates]` / `[0013_body_organization.sql:ai_prompt_templates]`：表 `(id TEXT PK, name TEXT NOT NULL, system_prompt TEXT NOT NULL, user_prompt TEXT NOT NULL, model_config_id TEXT REFERENCES ai_models(id) ON DELETE RESTRICT, candidate_count INTEGER NOT NULL CHECK(candidate_count BETWEEN 1 AND 10), max_length INTEGER NOT NULL CHECK(max_length BETWEEN 1 AND 200), is_default INTEGER NOT NULL CHECK(is_default IN (0,1)), purpose TEXT NOT NULL DEFAULT 'title' CHECK(purpose IN ('title','pagination','bodyOrganization')), pagination_options TEXT CHECK(pagination_options IS NULL OR json_valid(pagination_options)))`；唯一部分索引 `ai_one_default_template ON ai_prompt_templates(purpose) WHERE is_default=1`。
- `[0004_harvest.sql:harvest_settings]`：单例表 `(id INTEGER PK CHECK(id=1), options TEXT NOT NULL CHECK(json_valid(options)), model_config_id TEXT REFERENCES ai_models(id) ON DELETE RESTRICT, retention_days INTEGER CHECK(retention_days > 0))`。
- `[0004_harvest.sql:harvest_jobs]` / `[0005_harvest_developer.sql:harvest_jobs]` / `[0013_body_organization.sql:harvest_jobs.organized]`：表包含 `id`、`user_id`、`url`、`normalized_url`、`final_url`、`title`、`writer`、`collection_date`、`timezone`、`status`（10 态含 `debugCompleted`）、`stage`（6 阶段）、`options`、`source_id REFERENCES source_articles(id)`、`partial_raw`、`formatted`、`organized`、`prepared`、`warnings`、`error`、`attempts`、`created_at`、`updated_at`、`finished_at`、`submitted_at`、`cms_article_id`；索引 `harvest_jobs_day(user_id,collection_date,created_at DESC)`、`harvest_jobs_queue(user_id,status,created_at)` 及唯一表达式索引 `harvest_jobs_source(user_id,normalized_url,COALESCE(json_extract(options,'$.developerMode'),0))`。
- `[0008_channel_edit_drafts.sql:channel_edit_drafts]`：表 `(user_id INTEGER PK NOT NULL CHECK(user_id > 0), payload TEXT NOT NULL, updated_at TEXT NOT NULL)`。
- `[0010_settings_sync.sql:sync_generations]` / `[0010_settings_sync.sql:sync_generation_secrets]` / `[0010_settings_sync.sql:sync_state]`：代际快照表 `(id, cloud_revision >= 1, config_json, secrets_ready)`、级联凭据表 `(generation_id, provider_id, credential_ref)` 与单例状态表 `(id=1, device_id, last_allocated_sequence, active_generation, pending_generation, last_observed_revision)`。
- `[0010_settings_sync.sql:sync_secure_payloads]` / `[0010_settings_sync.sql:sync_outbox]` / `[0010_settings_sync.sql:sync_outbox_secret_refs]` / `[0010_settings_sync.sql:sync_outbox_order]` / `[0010_settings_sync.sql:sync_credential_gc]` / `[0010_settings_sync.sql:sync_initialization]`：加密载荷表、出箱表（索引 `sync_outbox_order(device_id, sequence)`）、出箱密文关联表、凭据垃圾回收表与按环境（`development`/`production`）冻结初始化表。
- `[0012_settings_sync_recovery.sql:sync_recovery_batches]` / `[0012_settings_sync_recovery.sql:sync_recovery_credentials]` / `[0012_settings_sync_recovery.sql:sync_recovery_operations]`：本地拒绝操作归档恢复三表。
- `[0011_harvest_execution_snapshots.sql:migration_ai_execution_snapshots]`：迁移期临时视图（回填后已删除），用于为历史 `harvest_jobs` 补齐 `metadataSnapshot` 与 `paginationSnapshot.execution`。

## Invariants

- `[0001_initial.sql:drafts.source_id]`：原始素材与编辑草稿通过 `UNIQUE REFERENCES source_articles(id)` 强关联分离，`is_demo` 限定为 `0/1`，草稿标题去空白长度在 `1..200`。
- `[0002_channel_image_presets.sql:channel_image_presets]`：`channel`/`sub_channel` 去空白非空，`field` 限于 `titlePic`/`titlePic2`，`preset` 满足 `json_valid()`。
- `[0003_ai_settings.sql:ai_models]` / `[0006_ai_pagination.sql:ai_one_default_template]` / `[0013_body_organization.sql:ai_prompt_templates]`：同供应商 `model_id` 唯一；`model_config_id` 采用 `ON DELETE RESTRICT` 防止误删在用模型；每种 `purpose`（`title`/`pagination`/`bodyOrganization`）至多一个默认模板。
- `[0004_harvest.sql:harvest_settings]` / `[0005_harvest_developer.sql:harvest_jobs]`：`harvest_settings` 为 `id = 1` 单例；`harvest_jobs` 所有 JSON 列强制 `json_valid()`，`harvest_jobs_source` 唯一索引按 `developerMode` 分区，允许调试任务与正常任务共存。
- `[0007_harvest_ai_pagination.sql:harvest_settings/harvest_jobs]`：禁止历史免费本地分页配置静默升级为付费 AI 分页，迁移显式移除 `autoOrganize`/`autoPaginate` 并将 `aiAutoPaginate` 置为 `false`。
- `[0010_settings_sync.sql:sync_state]` / `[0010_settings_sync.sql:sync_secure_payloads]` / `[0010_settings_sync.sql:sync_outbox]` / `[0010_settings_sync.sql:sync_initialization]`：`sync_state` 单例 `id = 1`；序列号限于 JS 安全整数范围；AEAD 密文强制 `encryption_version = 1`、`length(nonce) = 12`、`length(ciphertext) > 16`；`sync_outbox` 与 `sync_recovery_operations` 的 `wire_body` 与 `wire_body_payload_id` 严格二选一互斥，`sync_initialization` 的 `wire_body_payload_id` 与 `receipt_json` 严格二选一互斥。
- `[0011_harvest_execution_snapshots.sql:migration_ai_execution_snapshots]`：回填执行快照仅写入 `credentialRef` 与布尔 `hasApiKey`，禁止明文密钥落入 `harvest_jobs.options`。
- `[0014_sync_protocol_v2.sql:sync_outbox]`：不篡改冻结的 v1 请求体或操作 ID，仅将 `schema_version = 1` 的待发记录标为 `failedValidation`（`UNSUPPORTED_VERSION`）并清空 `retry_at`。

## Side Effects

- `[0001_initial.sql:CREATE TABLE/INDEX]` / `[0002_channel_image_presets.sql:CREATE TABLE]` / `[0008_channel_edit_drafts.sql:CREATE TABLE]` / `[0010_settings_sync.sql:CREATE TABLE/INDEX]` / `[0012_settings_sync_recovery.sql:CREATE TABLE]`：在本地 SQLite 库创建表结构与索引。
- `[0003_ai_settings.sql:INSERT]` / `[0004_harvest.sql:INSERT]` / `[0006_ai_pagination.sql:INSERT]` / `[0013_body_organization.sql:INSERT]`：写入内置默认标题模板 `builtin-news-title`、默认 `harvest_settings` 单例行、内置默认分页模板 `builtin-news-pagination` 与内置默认正文整理模板 `builtin-body-organization`。
- `[0005_harvest_developer.sql:TABLE REBUILD]` / `[0013_body_organization.sql:REBUILD/ALTER]`：通过建新表、全量复制、删旧表、重命名并重建索引的方式升级 `harvest_jobs` 与 `ai_prompt_templates` 的 `CHECK` 约束，并为 `harvest_jobs` 新增 `organized` 列。
- `[0007_harvest_ai_pagination.sql:UPDATE]` / `[0009_title_prompt.sql:UPDATE]` / `[0011_harvest_execution_snapshots.sql:VIEW/UPDATE/DROP]` / `[0014_sync_protocol_v2.sql:UPDATE]`：批量迁改历史 JSON 配置、更新内置标题提示词、回填历史采集任务 AI 执行快照（并删除临时视图）及将 v1 出箱记录标记为不兼容。

## Verification

在 `src-tauri` 目录下执行：

```bash
cargo test --locked
```
