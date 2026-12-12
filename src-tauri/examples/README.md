# examples

## Overview

提供 3 个面向全局配置云同步（`settings-sync`）的独立 Cargo 示例 CLI 工具：`settings_sync_admin` 是库内管理入口的薄包装；`settings_sync_probe` 是只读探活工具，用于校验本地系统钥匙串中已保存的真实 CMS 会话以及开发 Worker `/api/v1/verify` 的鉴权与 D1 连通性；`settings_sync_cloud_probe` 是面向固定开发 Worker 的实网联调探针，仅在演示配置下校验初始化幂等、覆盖保护、20 轮并发合并与延迟重试、非法引用原子拒绝、密钥替换/清除与未鉴权拒绝。

## Interface

- `[settings_sync_admin.rs:main]`：异步 CLI 入口（`#[tokio::main]`），接收第 1 个命令行参数（`inspect` 或 `initialize`）并委托 `pressdock_lib::settings_sync::admin::run(&action)`。
- `[settings_sync_cloud_probe.rs:ORIGIN]`：固定开发 Worker 设置接口基址常量 `https://pressdock-settings-dev.i9543.workers.dev/api/v1/settings`。
- `[settings_sync_cloud_probe.rs:main]`：异步 CLI 入口，依次验证开发 Worker 的初始化幂等、并发合并、旧操作重放、非法引用原子拒绝、密钥替换/清除与未鉴权拒绝（内部辅助 `[settings_sync_cloud_probe.rs:call]`、`op`、`set`、`accepted`）。
- `[settings_sync_probe.rs:CMS_CURRENT_USER]` / `[settings_sync_probe.rs:WORKER_ORIGIN]`：真实 CMS 校验接口（`https://newsadmin.nccontrol.com.cn/api/Account/CurrentUser`）与固定开发 Worker 域名常量。
- `[settings_sync_probe.rs:Credential]`：钥匙串凭据反序列化结构（`camelCase`：`access_token`、`token_type`）。
- `[settings_sync_probe.rs:main]`：异步只读探活入口，支持可选参数 `--cms-only`；默认依次执行直连 CMS 校验及 Worker 有效/缺失/篡改令牌三项检查（内部辅助 `[settings_sync_probe.rs:worker_check]`、`tamper_token`）。

## Invariants

- `[settings_sync_admin.rs:main]`：必须提供第 1 个命令行参数，否则直接报错退出。
- `[settings_sync_cloud_probe.rs:ORIGIN]` / `[settings_sync_cloud_probe.rs:main]`：目标端点硬编码为开发 Worker，不接受生产环境切换；仅在 bootstrap 返回 `409 NOT_INITIALIZED` 或 `200` 且首个提供商 `id == "demo-provider"` 时允许写入，否则拒绝改动开发库；所有写入数据均带演示标识（`fixtures-v1.json`、`demo-provider`、`demo-model`、`DEMO-ONLY-*`）。
- `[settings_sync_cloud_probe.rs:call]`：禁用 `reqwest` 自动重试与重定向（`retry::never()`、`Policy::none()`），仅在 HTTP `503` 且 `error.code == "WRITE_BUSY"` 时应用层重试最多 4 次，连接超时 10s、请求超时 35s。
- `[settings_sync_cloud_probe.rs:main]`：同 `operationId` 连续 3 次 `initialize` 必须返回完全一致收据，换 `operationId`/`deviceId` 再初始化须返回 `409 ALREADY_INITIALIZED`；20 轮并发写须无丢失合并且旧操作重放不得覆盖新值；删除在用 `demo-model` 须返回 `409` 且快照保持原子不变；无令牌访问须返回 `401`。
- `[settings_sync_probe.rs:main]` / `[settings_sync_probe.rs:worker_check]`：只读探活且凭据仅从 keyring 读取、不打印不落盘；强制校验 `token_type == "Bearer"`、`access_token` 非空且全 ASCII 无 `\r`/`\n`；禁用自动重试与重定向（连接超时 10s、请求超时 25s）；CMS 校验要求 HTTP 200、`data.userId > 0`、`data.role` 为非空数组；Worker 错误码经白名单过滤，200 响应须同时满足 `cms.verified == true` 与 `database.connected == true`。

## Side Effects

- `[settings_sync_admin.rs:main]`：读取命令行参数并执行 `pressdock_lib::settings_sync::admin::run`。
- `[settings_sync_cloud_probe.rs:main]` / `[settings_sync_cloud_probe.rs:call]`：读取系统钥匙串（`com.example.pressdock.cms` / `newsadmin.nccontrol.com.cn`），编译期内嵌 `../../docs/settings-sync/fixtures-v1.json`，向开发 Worker 发起多轮 HTTPS 读写请求修改演示数据，并向 stdout 打印验收 JSON。
- `[settings_sync_probe.rs:main]` / `[settings_sync_probe.rs:worker_check]`：读取系统钥匙串与命令行参数，向真实 CMS 与开发 Worker `/api/v1/verify` 发起只读 HTTPS GET 请求，并向 stdout 打印脱敏状态与耗时 JSON。

## Verification

在 `src-tauri` 目录下执行：

```bash
cargo test --locked
```
