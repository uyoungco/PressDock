# settings_sync

## Overview

实现 PressDock 全局配置云同步协议 v2、本地差分补丁引擎、原生同步运行时状态机与运维管理工具链。模块包含线协议文档模型与严格校验器（`mod.rs`）、字段级白名单补丁与差分计算器（`patch.rs`）、面向业务命令的串行化编辑入队层（`edits.rs`）、HTTP 同步与后台出箱上传运行时（`runtime.rs`）、管理员初始化/巡检/协议修复/端到端验收工具（`admin*.rs`），以及负责加密出箱、凭据 GC 与事务性快照落地的本地存储子模块 [./local/README.md](./local/README.md)。

## Interface

- `[mod.rs:MAX_DOCUMENT_BYTES]` / `[mod.rs:MAX_CONFIG_BYTES]`：协议硬上限常量（单文档 2 MiB、配置体 1 MiB）。
- `[mod.rs:Snapshot]` / `[mod.rs:Config]` / `[mod.rs:Provider]` / `[mod.rs:Template]` / `[mod.rs:ImagePreset]` / `[mod.rs:Defaults]` / `[mod.rs:HarvestRules]` / `[mod.rs:Operation]` / `[mod.rs:Change]` / `[mod.rs:SecretValue]` / `[mod.rs:Initialize]` / `[mod.rs:Bootstrap]` / `[mod.rs:Receipt]`：协议 v2 快照与操作线协议类型（`camelCase` + `deny_unknown_fields`）。
- `[mod.rs:ProtocolError]` / `[mod.rs:DocumentKind]` / `[mod.rs:validate_document]`：统一错误码与原始 JSON 字节流校验入口（`Operation` 会模拟应用并返回新快照 JSON）。
- `[mod.rs:admin]` / `[mod.rs:local]` / `[mod.rs:runtime]`：对外导出 `pub mod admin`，crate 内导出 `local`（见 [./local/README.md](./local/README.md)）与 `runtime`。
- `[runtime.rs:ORIGIN]` / `[runtime.rs:SyncStatus]` / `[runtime.rs:SettingsSync]` / `[runtime.rs:start_background]`：生产同步接口地址（`https://pressdock-settings.uyoung.co/api/v1/settings`）、状态 DTO、核心同步服务（`new`/`development`/`status`/`start`/`manual`/`resolve_rejected`/`changed`/`upload_one`/`request`）及后台上传循环。
- `[patch.rs:operation_from_value]` / `[patch.rs:parse_operation]` / `[patch.rs:Operation::apply]` / `[patch.rs:diff]`：v2 操作解码、应用（`revision + 1`）与前后 `Config` 差异生成器（通过 `[patch.rs:patch_fields!]` 宏声明 6 类实体白名单字段）。
- `[edits.rs:SettingsSync]`：业务写入入队接口：`provider`、`clear_provider_secret`、`model`、`template`、`remove`、`images`、`harvest`。
- `[admin.rs:run]` / `[admin_edits.rs:run]` / `[admin_protocol_repair.rs:run]` / `[admin_verify.rs:run]`：管理员 CLI 分发入口（`repair-protocol`/`inspect`/`verify-fresh`/`verify-development`/`verify-download`/`initialize`）及配套探针与协议修复流程。

## Invariants

- `[mod.rs:Operation]` / `[mod.rs:SecretValue]` / `[mod.rs:Initialize]` / `[mod.rs:Bootstrap]` / `[mod.rs:ProtocolError]`：涉密结构不派生 `Debug`，错误仅暴露固定 `code`，严禁输出明文密钥、请求体、响应体或令牌。
- `[mod.rs:validate_document]` / `[mod.rs:Config::validate]` / `[mod.rs:secrets]`：文档 `<= 2 MiB`、嵌套深度 `<= 32`、`schemaVersion == 2`（否则 `UNSUPPORTED_VERSION`）、显式 null 键集合完全匹配；`revision`/`sequence` 在 JS 安全整数范围内；`operationId`/`deviceId` 为小写 RFC4122 UUID v4；`Config <= 1 MiB`，实体上限为 `providers <= 64`、`models <= 1024`、`templates <= 128`、`image_presets <= 2048`；外键与 `secrets` 必须与 `providers` 一一对应。
- `[patch.rs:Target::set]` / `[patch.rs:touch]` / `[patch.rs:Operation::apply]`：严格与 Worker 校验顺序对齐（字段白名单 → 重复检查 → 存在检查 → 值解码）；单次 `Operation` 限 `1..=128` 条变更，同字段不可重复修改，`Create`/`Delete` 与同目标其他变更互斥，禁止删除 `Defaults`/`Harvest` 单例，禁止复用 `deleted_keys`，禁止 JSON 数组形式字段值。
- `[edits.rs:SettingsSync]`：所有写入口经 `self.gate.lock()` 串行；禁止修改已有模型的 `provider_id` 或已有模板的 `purpose`；删除前检查 `harvest_model_in_use`，删提供商级联删模型、删模板清默认槽位；`harvest` 回写时始终合并最新共享字段防止旧表单覆盖。
- `[runtime.rs:SettingsSync]`：HTTP 客户端禁用自动重试与重定向（连接 10s、总超时 25s），流式限流 `<= 2 MiB`，错误码白名单映射；严格遵守锁序 `startup -> upload -> ai.operations -> gate` 并校验 `cms.settings_generation_guard`；拒绝 `revision < last_observed_revision` 的回退快照（`STALE_SNAPSHOT`）；安装前逐条 `/check` 对账待发回执防止重复重放；出箱失败指数退避 `min(2^(attempts+1).min(8), 300)` 秒；`protocolMismatch` 须先成功安装 v2 快照后才可恢复 v2 队项；`android-demo` 固定 `phase: "demo"`。
- `[admin.rs:initialize]` / `[admin_edits.rs:run]` / `[admin_protocol_repair.rs:run]` / `[admin_verify.rs:run]`：初始化幂等防覆盖且上传后回读云端核对一致；开发验收探针仅允许 `demo-model` 演示库且结束后完整还原，校验本机偏好绝不上传；协议修复要求显式 `PRESSDOCK_SETTINGS_SYNC_DB`、迁移版本 `>= 14` 且无活跃采集任务；临时探针目录删除前校验 `canonicalize()` 路径与 `probe-` 前缀并清理临时原生凭据。

## Side Effects

- `[runtime.rs:SettingsSync::request]` / `[runtime.rs:start_background]`：向云端 Worker 发起 HTTPS `GET /bootstrap`、`POST /check`、`POST /operations` 请求；后台常驻协程监听 `wake` 或每 5 秒轮询上传；向 `stderr` 打印脱敏错误码。
- `[edits.rs:SettingsSync]` / `[runtime.rs:SettingsSync]`：委托 `LocalStore`（[./local/README.md](./local/README.md)）读写 SQLite 同步/业务表、加 OS 文件锁与读写/清理系统密钥库。
- `[admin.rs]` / `[admin_edits.rs]` / `[admin_protocol_repair.rs]` / `[admin_verify.rs]`：读写环境变量、`VACUUM INTO` 本地备份数据库、创建/删除临时探针目录、读写开发云端与系统钥匙串（`verify-fresh` 可发起 1 次 AI 测试请求），并向 stdout/stderr 输出脱敏 JSON。

## Verification

在 `src-tauri` 目录下执行：

```bash
cargo test --locked
```
