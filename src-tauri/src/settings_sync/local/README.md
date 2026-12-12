# settings_sync/local

## Overview

实现全局配置云同步模块的本地存储与安全层（`LocalStore`），负责同步错误与可重试性映射、本地设备状态与出箱（`sync_outbox`）的初始化冻结/入队/读取/拒绝归档、基于 OS 文件锁与 `AiVault` 密钥库及 AES-256-GCM 的凭据准备/载荷加解密/引用计数式垃圾回收，以及云端 `Bootstrap` 快照安装（含待发队列重放）、本地业务配置导出、单事务全量覆盖应用与配置差异生成。

## Interface

- `[mod.rs:SyncError]` / `[mod.rs:SyncError::new]` / `[mod.rs:SyncResult]`：`pub(crate)` 错误类型（`code: &'static str`、`retryable: bool`）与结果别名，统一映射 `sqlx::Error`（`SYNC_STORAGE`，可重试）、`serde_json::Error`（`INVALID_DOCUMENT`，不可重试）、`ProtocolError`、`AiError`（`SYNC_CREDENTIAL_STORE`，可重试）、`HarvestError` 与 `AppError`。
- `[mod.rs:LocalStore]` / `[mod.rs:LocalStore::default]`：`pub(crate)` 本地存储入口，持有 `pub vault: Arc<dyn AiVault>`（默认 `NativeAiVault`），重导出 `outbox::Pending` 与 `snapshot::{diff, export}`。
- `[outbox.rs:Pending]`：`pub(crate)` 待同步队列项结构（`operation_id`、`device_id`、`sequence`、`raw`、`status`、`attempts`、`retry_at`）。
- `[outbox.rs:LocalStore::ensure_device]`：确保 `sync_state` 中存在 `id=1` 的设备记录（UUID `device_id`、`last_allocated_sequence=0`）。
- `[outbox.rs:LocalStore::freeze_initialization]`：分配递增序列号构造 `schema_version=2` 的 `Initialize` 文档，校验并加密写入 `sync_secure_payloads`、`sync_initialization` 与 `sync_state`。
- `[outbox.rs:LocalStore::pending]`：按 `sequence` 升序读取 `sync_outbox`，对未存明文 `wire_body` 的条目按 `wire_body_payload_id` 解密。
- `[outbox.rs:LocalStore::archive_rejected]`：队首为 `failedValidation` 时，将当前配置快照、提供商凭据引用与全部 `sync_outbox` 归档至恢复三表，清空出箱并重置 `active_generation`/`pending_generation` 为 `NULL`。
- `[outbox.rs:LocalStore::enqueue]`：将 `Vec<Change>` 应用到当前配置并可选持久化本地 `harvest::Settings`；正式分支执行凭据准备、载荷加密和 `commit_edit` 入箱，`android-demo` 分支仅应用非密钥变更。
- `[secure.rs:Prepared]` / `[secure.rs:Sealed]`：内部凭据准备结果（含新建引用列表 `created`）与 AEAD 封装密文结构。
- `[secure.rs:LocalStore::credential_guard]`：查询 `PRAGMA database_list` 定位 `main` 数据库并对 `<db_path>.settings-sync.lock` 加独占 OS 文件锁。
- `[secure.rs:LocalStore::load]` / `[secure.rs:LocalStore::clear]` / `[secure.rs:LocalStore::prepare]` / `[secure.rs:LocalStore::discard]`：经阻塞线程池读写/清理 `AiVault`，准备并回读验证新密钥，或在事务回滚时销毁本次新建凭据。
- `[secure.rs:LocalStore::collect]` / `[secure.rs:LocalStore::collect_locked]`：凭据垃圾回收接口，清理 `sync_credential_gc` 中不再被任何表或快照引用的密钥。
- `[secure.rs:LocalStore::seal]` / `[secure.rs:LocalStore::unseal]`：以 AES-256-GCM（AAD 为 `id.as_bytes()`，密钥存于 `AiVault` 的 `sync-payload-{id}`）封装与解封原始请求字节。
- `[snapshot.rs:LocalStore::install]`：校验云端 `Bootstrap` 文档、重放本地 `pending` 操作及密钥变更、准备凭据并在单事务内落地业务表与同步代际表。
- `[snapshot.rs:export]` / `[snapshot.rs:apply_business]` / `[snapshot.rs:diff]`：聚合导出并校验本地 `Config`、单事务覆写业务配置表、委托 `patch::diff` 生成变更集。

## Invariants

- `[outbox.rs:LocalStore::freeze_initialization]`：`Initialize` 文档固定 `schema_version = 2` 且须通过 `validate_document(..., DocumentKind::Initialize, None, &[])`；事务失败时必须调用 `self.clear(&sealed.key_ref)` 避免密钥残留。
- `[outbox.rs:LocalStore::archive_rejected]`：仅当 `sync_outbox` 队首存在且 `status == "failedValidation"` 时允许归档（否则返回 `RECOVERY_NOT_AVAILABLE`）；归档后必须清空 `active_generation` 与 `pending_generation` 为 `NULL`，强制云端切换仅在下次冷启动发生。
- `[outbox.rs:LocalStore::enqueue]`：非演示构建若 `sync_state.active_generation` 为 `NULL` 则返回不可重试 `SYNC_NOT_READY`；原始操作 JSON 不得超过 `MAX_DOCUMENT_BYTES`（超限返回 `PAYLOAD_TOO_LARGE`）；`android-demo` 禁止 `Change::SetSecret`（返回 `DEMO_ONLY`）且业务表凭据引用均置 `None`。
- `[outbox.rs:LocalStore::commit_edit]`：冻结请求字节一律加密存入 `sync_secure_payloads`（`encryption_version=1`）；`sync_outbox.safe_plan_json` 必须对 `Change::SetSecret` 脱敏（仅留 `type` 与 `providerId`，不存明文密钥）；`sync_state.last_allocated_sequence` 严格单调递增；提交失败回滚清理 `discard(&prepared)` 与 `clear(&sealed.key_ref)`。
- `[secure.rs:LocalStore::credential_guard]`：`main` 数据库必须具备非空文件路径（否则返回 `SYNC_STORAGE`），跨进程互斥由 OS 文件锁保障并随进程退出自动释放。
- `[secure.rs:LocalStore::prepare]`：新凭据先登记 `sync_credential_gc` 再写入 `AiVault`，并必须经 `self.load(&reference)` 回读完全匹配后方可通过；任一步失败均回滚清除全部 `prepared.created`；未改密钥的提供商复用原 `credential_ref`。
- `[secure.rs:LocalStore::collect_locked]`：仅当 `credential_ref` 不在 7 个存活引用源中（`ai_providers`、`sync_generation_secrets`、`sync_recovery_credentials`、`sync_secure_payloads`，以及 `harvest_jobs.options` 的 `$.metadataSnapshot.credentialRef`、`$.paginationSnapshot.execution.credentialRef`、`$.organizationSnapshot.execution.credentialRef`）时才回收，且仅在 `self.clear` 返回 `true` 后删除 `sync_credential_gc` 记录。
- `[secure.rs:LocalStore::unseal]`：仅接受 `encryption_version=1` 与 12 字节 `nonce`，并以记录 `id.as_bytes()` 作为 AES-256-GCM AAD 验签。
- `[snapshot.rs:LocalStore::install]`：须通过 `validate_document(..., DocumentKind::Bootstrap, None, &[])` 校验；重放待发操作后清理已删除提供商的密钥并为新增无密钥提供商补齐 `value: None`；事务失败调用 `discard(&prepared)`。
- `[snapshot.rs:export]` / `[snapshot.rs:apply_business]`：导出前经 `config.validate()?` 校验且仅导出至少一项非空的图片预设；应用业务配置时先将 `harvest_settings.model_config_id` 置 `NULL` 避免外键冲突，不触碰任务/素材/草稿表，且 `harvest_settings.options` 仅覆写共享键并保留本地键。

## Side Effects

- `[secure.rs:LocalStore::credential_guard]`：执行 `PRAGMA database_list` 并在阻塞线程池创建/锁定 `<db_path>.settings-sync.lock`。
- `[secure.rs:LocalStore::load]` / `[secure.rs:LocalStore::clear]` / `[secure.rs:LocalStore::prepare]` / `[secure.rs:LocalStore::seal]`：使用 `OsRng` 生成密钥与 Nonce，通过阻塞线程池读写/删除系统密钥库（`AiVault`）并写入 `sync_credential_gc`。
- `[secure.rs:LocalStore::collect]` / `[secure.rs:LocalStore::collect_locked]`：扫描多张 SQLite 表，删除无引用的 `AiVault` 密钥与 `sync_credential_gc` 行。
- `[outbox.rs:LocalStore::ensure_device]` / `[outbox.rs:LocalStore::freeze_initialization]` / `[outbox.rs:LocalStore::pending]` / `[outbox.rs:LocalStore::archive_rejected]` / `[outbox.rs:LocalStore::enqueue]`：持文件锁读写 `sync_state`、`sync_initialization`、`sync_outbox`、`sync_secure_payloads`、恢复归档三表及业务配置表，必要时加解密载荷或清理 `AiVault`。
- `[snapshot.rs:LocalStore::install]` / `[snapshot.rs:export]` / `[snapshot.rs:apply_business]`：读取或单事务全量覆写 `ai_providers`、`ai_models`、`ai_prompt_templates`、`channel_image_presets`、`harvest_settings` 及 `sync_generations`、`sync_generation_secrets`、`sync_state`，并在提交后执行凭据 GC。

## Verification

在 `src-tauri` 目录下执行：

```bash
cargo test --locked
```
