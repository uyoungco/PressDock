# database

## Overview

实现 PressDock 后端基于 SQLx + SQLite 的本地持久化层，负责数据库连接池初始化、自动迁移与演示数据播种，以及文章素材/草稿、AI 配置（提供商、模型、提示词模板与凭据引用）和渠道图片预设的校验与事务性 CRUD 仓储操作。

## Interface

- `[mod.rs:Database]`：数据库封装结构体（`Clone`），内部持有 `pub(crate) pool: SqlitePool`，重导出子模块 `ai`、`image_presets`、`models`（`repository` 为私有模块）。
- `[mod.rs:Database::open]`：异步打开或创建指定路径的 SQLite 数据库，执行 `./migrations` 迁移并调用 `seed_demo` 初始化演示数据。
- `[mod.rs:Database::health]`：执行 `SELECT 1` 检查数据库连接健康状态，返回 `Result<bool, AppError>`。
- `[models.rs:SourceArticle]`：原始素材序列化结构（`camelCase`）：`id`、`title`、`url`、`content`、`imported_at`。
- `[models.rs:Article]`：文章聚合序列化结构（`camelCase`）：`id`、`source: SourceArticle`、`title`、`content`、`status`、`created_at`、`updated_at`、`is_demo`。
- `[repository.rs:Database::list_articles]`：关联查询 `drafts` 与 `source_articles`，按 `drafts.updated_at DESC` 返回 `Vec<Article>`。
- `[repository.rs:Database::seed_demo]`：`pub(super)` 方法，加载编译期内嵌的 `src/features/articles/demo-articles.json` 并幂等写入演示文章。
- `[repository.rs:Database::create_demo_article]`：校验 URL 后创建带演示标识（`is_demo: true`、`status: "imported"`）的演示素材与草稿记录。
- `[ai.rs:Database::ai_settings]`：分别查询 `ai_providers`、`ai_models`、`ai_prompt_templates` 并组装返回 `AiSettings`。
- `[ai.rs:Database::ai_credential_ref]`：按提供商 `id` 查询 `ai_providers.credential_ref`，返回 `Option<String>`。
- `[ai.rs:Database::ai_save_provider]`：校验并 upsert `ai_providers` 记录（含 `credential_ref` 与 JSON 化的 `compatibility`）。
- `[ai.rs:Database::ai_save_model]`：校验并在事务内 upsert `ai_models` 记录。
- `[ai.rs:Database::ai_save_template]`：校验并在事务内 upsert `ai_prompt_templates` 记录（含 `purpose` 与可选 JSON `pagination_options`）。
- `[ai.rs:Database::ai_delete_config]`：按 `kind`（`"provider"` / `"model"` / `"template"`）与 `id` 在事务内校验引用关系并删除配置。
- `[image_presets.rs:ImagePreset]`：图片预设配置结构（`camelCase`、`deny_unknown_fields`）：`size: Option<Size>`、`max_bytes: Option<usize>`、`format: Option<Format>`。
- `[image_presets.rs:ChannelImagePresets]`：渠道双图预设结构（`camelCase`、`deny_unknown_fields`）：`channel`、`sub_channel`、`title_pic`、`title_pic2`，提供 `pub(crate) fn validate`。
- `[image_presets.rs:Database::list_channel_image_presets]`：查询 `channel_image_presets` 并按 `(channel, sub_channel)` 聚合 `titlePic` / `titlePic2`，返回 `Vec<ChannelImagePresets>`。
- `[image_presets.rs:Database::save_channel_image_presets]`：校验并在单事务内保存或删除指定渠道的 `titlePic` 与 `titlePic2` 预设。

## Invariants

- `[mod.rs:Database::open]`：SQLite 连接强制开启 `foreign_keys(true)`、`SqliteJournalMode::Wal`、`busy_timeout(5s)`，连接池 `max_connections(4)`。
- `[repository.rs:Database::insert_article]`：`source_articles` 与 `drafts` 均使用 `ON CONFLICT(id) DO NOTHING` 并在同一事务提交，保证重复启动播种不会覆盖既有原始素材或编辑草稿。
- `[repository.rs:Database::create_demo_article]`：仅接受 `http` / `https` 协议、非空主机名且长度不超过 `4096` 字节的 URL；写入记录强制标记 `is_demo = true`，不发起远端抓取。
- `[ai.rs:Database::ai_settings]`：仅识别 `protocol` 为 `chatCompletions`/`responses` 及 `purpose` 为 `title`/`pagination`/`bodyOrganization`，非法枚举或损坏 JSON 返回 `AI_STORAGE` 错误；仅暴露 `has_api_key` 布尔值，不返回原始密钥。
- `[ai.rs:Database::ai_save_provider]`：写入前调用 `r.validate()`，对 `display_name` 做 `trim()`、对 `base_url` 去除末尾 `/`。
- `[ai.rs:Database::ai_save_model]`：写入前调用 `r.validate()`；事务内禁止修改已有模型的 `provider_id`，目标提供商必须存在，且同一 `provider_id` 下 `model_id` 唯一。
- `[ai.rs:Database::ai_save_template]`：写入前调用 `r.validate()`；事务内禁止修改已有模板的 `purpose`，若指定 `model_config_id` 则必须存在于 `ai_models`；`is_default` 为真时先清零同 `purpose` 其余模板的 `is_default`，保证每种用途至多一个默认模板。
- `[ai.rs:Database::ai_delete_config]`：仅接受 `provider`/`model`/`template`；若提供商或其模型仍被 `ai_prompt_templates` 引用，则以错误码 `AI_IN_USE` 拒绝删除。
- `[image_presets.rs:ImagePreset]` 与 `[image_presets.rs:ChannelImagePresets]`：反序列化启用 `deny_unknown_fields`；`channel`/`sub_channel` 去空白后非空；`size` 必须通过 `Size::validate()`，`max_bytes` 若存在须满足 `0 < bytes <= MAX_BYTES`（20480 KiB）。
- `[image_presets.rs:Database::list_channel_image_presets]`：读取时重新反序列化并校验每行配置，且 `field` 仅允许 `titlePic` 或 `titlePic2`。
- `[image_presets.rs:Database::save_channel_image_presets]`：整组预设先校验后开启事务；三项均为 `None` 的空预设执行删除，非空执行 upsert，双字段任一失败整体回滚。

## Side Effects

- `[mod.rs:Database::open]`：在本地文件系统创建或打开 SQLite 数据库及 WAL 文件，执行 `./migrations` SQL 迁移脚本，并幂等写入演示文章。
- `[mod.rs:Database::health]`：执行只读 SQL 查询 `SELECT 1`。
- `[repository.rs:Database::list_articles]`：执行 `drafts` 与 `source_articles` 只读关联查询。
- `[repository.rs:Database::seed_demo]`：编译期通过 `include_str!` 嵌入 `demo-articles.json`，运行期事务写入 `source_articles` 与 `drafts`。
- `[repository.rs:Database::create_demo_article]`：生成 UUID v4 与 UTC 时间戳并在事务内向 `source_articles` 和 `drafts` 插入记录。
- `[ai.rs:Database::ai_settings]` / `[ai.rs:Database::ai_credential_ref]`：读取 `ai_providers`、`ai_models`、`ai_prompt_templates` 表。
- `[ai.rs:Database::ai_save_provider]` / `[ai.rs:Database::ai_save_model]` / `[ai.rs:Database::ai_save_template]` / `[ai.rs:Database::ai_delete_config]`：对 AI 配置表执行事务性 INSERT/UPDATE/DELETE。
- `[image_presets.rs:Database::list_channel_image_presets]` / `[image_presets.rs:Database::save_channel_image_presets]`：读取或事务性增删改 `channel_image_presets` 表。

## Verification

在 `src-tauri` 目录下执行：

```bash
cargo test --locked
```
