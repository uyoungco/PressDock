# migrations

## Overview

`workers/settings-sync/migrations` 保存 PressDock 全局配置同步 Worker 的 Cloudflare D1（SQLite）数据库迁移脚本，负责建立配置快照、设备单调序号、永久幂等回执账本、加密供应商密钥、已删除实体墓碑及批量提交事务守卫 6 张核心表，并执行协议 v1 到 v2 的原地配置升级（补充正文整理默认开关与内置提示词模板）。

## Interface

- 表 `settings_state`：全局配置单行状态表，列为 `id INTEGER PRIMARY KEY`、`schema_version INTEGER NOT NULL`、`revision INTEGER NOT NULL`、`initialized INTEGER NOT NULL`、`config_json TEXT` `[0001_settings.sql:settings_state]`。
- 表 `settings_devices`：客户端设备单调序号表，列为 `device_id TEXT PRIMARY KEY`、`last_sequence INTEGER NOT NULL`、`updated_revision INTEGER NOT NULL` `[0001_settings.sql:settings_devices]`。
- 表 `settings_operations`：永久操作幂等账本，列为 `operation_id TEXT PRIMARY KEY`、`device_id TEXT NOT NULL`、`sequence INTEGER NOT NULL`、`body_hmac TEXT NOT NULL`、`hmac_key_id TEXT NOT NULL`、`applied_revision INTEGER NOT NULL UNIQUE`、`receipt_json TEXT NOT NULL`、`actor_user_id INTEGER NOT NULL`、`accepted_at TEXT NOT NULL`，并声明组合唯一键 `UNIQUE (device_id, sequence)` `[0001_settings.sql:settings_operations]`。
- 表 `settings_secrets`：AI 供应商加密密钥表，列为 `provider_id TEXT PRIMARY KEY`、`encryption_version INTEGER NOT NULL`、`key_id TEXT NOT NULL`、`nonce BLOB NOT NULL`、`ciphertext BLOB NOT NULL`、`secret_revision INTEGER NOT NULL` `[0001_settings.sql:settings_secrets]`。
- 表 `settings_deleted_entities`：已删除实体永久墓碑表，列为 `entity_key TEXT PRIMARY KEY`、`deleted_revision INTEGER NOT NULL` `[0001_settings.sql:settings_deleted_entities]`。
- 表 `settings_commit_guard`：D1 批量提交事务守卫表，列为 `id INTEGER PRIMARY KEY`、`ok INTEGER NOT NULL` `[0001_settings.sql:settings_commit_guard]`。
- 外键与显式索引：`0001_settings.sql` 与 `0002_body_organization.sql` 均未声明 `FOREIGN KEY` 外键约束或显式 `CREATE INDEX`，仅依赖各表 `PRIMARY KEY` 及 `settings_operations` 的 `applied_revision UNIQUE`、`UNIQUE (device_id, sequence)` 隐式唯一索引 `[0001_settings.sql:settings_state]`。
- 协议 v2 迁移：将 `settings_state.schema_version` 从 `1` 升级为 `2`，在已初始化记录的 `config_json` 中写入 `$.defaults.bodyOrganizationTemplateId`（`NULL`）与 `$.harvest.aiOrganizeBody`（`false`），并在 `$.templates` 追加 `id='builtin-body-organization'` 的内置正文整理提示词模板（`purpose='bodyOrganization'`、`name='正文整理提示词'`、`userPrompt='标题：{{title}}\n内容块：{{blocks}}'`、`modelConfigId=NULL`、`candidateCount=5`、`maxLength=30`、`paginationOptions=NULL`） `[0002_body_organization.sql:settings_state]`。

## Invariants

- `settings_state` 强制单行与初始化互斥约束：`id = 1`、`schema_version >= 1`、`revision BETWEEN 0 AND 9007199254740991`、`initialized IN (0, 1)`；`config_json` 为 `NULL` 或满足 `json_valid(config_json) AND length(CAST(config_json AS BLOB)) <= 1048576`（1 MiB）；表级 `CHECK` 要求 `(initialized = 0 AND revision = 0 AND config_json IS NULL) OR (initialized = 1 AND revision >= 1 AND config_json IS NOT NULL)` `[0001_settings.sql:settings_state]`。
- `settings_devices` 强制 `last_sequence BETWEEN 1 AND 9007199254740991` 且 `updated_revision >= 1` `[0001_settings.sql:settings_devices]`。
- `settings_operations` 强制 `sequence BETWEEN 1 AND 9007199254740991`、`length(body_hmac) = 64`、`applied_revision >= 1` 且全局唯一、`json_valid(receipt_json)`、`(device_id, sequence)` 组合唯一；账本仅保存 HMAC 与回执，不保存请求原文 `[0001_settings.sql:settings_operations]`。
- `settings_secrets` 强制 `encryption_version = 1`、`length(nonce) = 12`、`length(ciphertext) BETWEEN 17 AND 8208`、`secret_revision >= 1` `[0001_settings.sql:settings_secrets]`。
- `settings_deleted_entities` 强制 `json_valid(entity_key)` 且 `deleted_revision >= 1` `[0001_settings.sql:settings_deleted_entities]`。
- `settings_commit_guard` 强制 `id = 1` 且 `ok = 1`：D1 `batch` 首句以条件表达式插入守卫行，若 revision/初始化状态/设备序号不满足预期则写入 `ok = 0` 触发 `CHECK` 约束失败并整体回滚，batch 末尾必须 `DELETE` 该守卫行 `[0001_settings.sql:settings_commit_guard]`。
- `0002_body_organization.sql` 第一步仅针对 `schema_version = 1` 的记录执行，未初始化行（`initialized = 0`）保持 `config_json IS NULL` `[0002_body_organization.sql:settings_state]`。
- `0002_body_organization.sql` 第二步通过 CTE `candidates` 仅在 `initialized = 1 AND schema_version = 2 AND json_array_length(config_json, '$.templates') < 128` 且不存在 `id='builtin-body-organization'` 模板时构造升级文档，并仅在 `length(CAST(upgraded AS BLOB)) <= 1048576` 时回写；不会覆盖同名既有模板，也不改动 `settings_secrets` 与 `settings_operations` `[0002_body_organization.sql:candidates]`。

## Side Effects

- `0001_settings.sql` 在目标 D1 库中创建 6 张核心表并插入未初始化种子行 `(1, 1, 0, 0, NULL)` `[0001_settings.sql:settings_state]`。
- `0002_body_organization.sql` 原地修改 `settings_state` 的 `schema_version` 与 `config_json` 字段 `[0002_body_organization.sql:settings_state]`。

## Verification

在 `workers/settings-sync` 目录下执行：

```bash
npm test
```
