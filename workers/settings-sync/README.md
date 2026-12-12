# PressDock 全局配置 Worker（settings-sync）

## Overview

`workers/settings-sync` 是 PressDock 的全局配置同步 Cloudflare Worker 独立包。所有已登录 PressDock CMS 的用户共用一份全局配置，用户身份仅用于鉴权与审计。Worker 验证固定 CMS 的 `CurrentUser` 接口后访问 Cloudflare D1，客户端不能传入用户身份、SQL、上游地址或加密主密钥。本目录负责包依赖、开发/正式两套 Wrangler 部署配置以及组织数据库迁移与 Worker 源码子模块。

## Subdirectories & Boundaries

- [./migrations/README.md](./migrations/README.md)：Cloudflare D1 数据库 DDL 迁移脚本（`0001_settings.sql`、`0002_body_organization.sql`），定义 6 张核心表、CHECK 约束及协议 v2 升级逻辑。
- [./src/README.md](./src/README.md)：Worker HTTP 入口、固定 CMS 鉴权重试、AES-256-GCM/HMAC-SHA-256 密钥与指纹、协议 v2 校验演算及 D1 主库批量事务存储层。

## Interface

- 包元信息与脚本：`pressdock-settings-sync`（`type: "module"`，`engines.node: ">=24"`），提供 `dev`（`wrangler dev`）、`test`（`node --test test/*.test.ts`）、`typecheck`（`tsc --noEmit`）、`build`（`wrangler deploy --dry-run --outdir dist`）、`deploy:dev`（`wrangler deploy`）与 `deploy:production`（`wrangler deploy --config wrangler.production.jsonc`） `[package.json:scripts]` `[package.json:engines]`。
- Wrangler 环境配置与 D1 绑定 `[wrangler.jsonc:d1_databases]` `[wrangler.production.jsonc:d1_databases]` `[wrangler.production.jsonc:routes]`：

| 环境 | Wrangler 配置               | Worker / D1 名称         | D1 Database ID                         | `SETTINGS_ENVIRONMENT` | 访问地址                                                        |
| ---- | --------------------------- | ------------------------ | -------------------------------------- | ---------------------- | --------------------------------------------------------------- |
| 开发 | `wrangler.jsonc`            | `pressdock-settings-dev` | `84b54ef9-7393-4de9-b5b5-03579e42f050` | `development`          | `https://pressdock-settings-dev.i9543.workers.dev`              |
| 正式 | `wrangler.production.jsonc` | `pressdock-settings`     | `573475ec-5611-444f-a41c-225c9c95bbae` | `production`           | `https://pressdock-settings.uyoung.co`（`custom_domain: true`） |

- HTTP 入口摘要（完整协议、错误码与存储契约见 [./src/README.md](./src/README.md)）：
  - `GET /health`：公开环境及阶段检查，不访问 CMS/D1 `[src/index.ts:createWorker]`。
  - `GET /api/v1/verify`：链路诊断，CMS 鉴权后执行固定 D1 查询 `[src/index.ts:createWorker]`。
  - `GET /api/v1/settings/bootstrap`：返回一致的完整快照及授权原生客户端所需密钥 `[src/index.ts:createWorker]`。
  - `POST /api/v1/settings/initialize`：仅向空库初始化；稳定请求重试返回原回执 `[src/index.ts:createWorker]`。
  - `POST /api/v1/settings/operations`：原子应用字段差量并记录永久幂等回执 `[src/index.ts:createWorker]`。
  - `POST /api/v1/settings/check`：以冻结操作原文查询已提交回执；未知操作返回 404，不写配置 `[src/index.ts:createWorker]`。
- 运行时 Secrets（通过 Wrangler Secrets 注入，不写入仓库）：`SETTINGS_ENCRYPTION_KEYRING` 与 `SETTINGS_HMAC_KEYRING`，格式均为 `{ "current": "v1", "keys": { "v1": "<独立的随机32字节Base64>" } }`；另需非秘密变量 `SETTINGS_ENVIRONMENT` 参与密文 AAD `[wrangler.jsonc:vars]` `[src/crypto.ts:SecretEnv]`。

## Invariants

- 开发与正式环境共用 `src/index.ts`、`compatibility_date: "2026-11-06"` 与 `migrations_dir: "migrations"`，但严格隔离各自的 D1 实例、`SETTINGS_ENVIRONMENT`、主密钥及 HMAC 密钥 `[wrangler.jsonc:d1_databases]` `[wrangler.production.jsonc:d1_databases]`。
- 两套 Wrangler 配置均强制关闭 `send_metrics`、`preview_urls`、`observability.enabled`、`observability.logs.enabled` 与 `observability.logs.invocation_logs`，杜绝平台日志或预览入口泄漏敏感配置与密钥 `[wrangler.jsonc:observability]` `[wrangler.production.jsonc:observability]`。
- 运行与构建要求 Node.js `>=24` 并使用本目录 `package-lock.json` `[package.json:engines]`。
- 协议路径保持 `/api/v1/settings/*`，wire `schemaVersion` 为 `2`；正式库已初始化且升级至 v2，严禁删除重建或再次用本机设置覆盖；密钥轮换时只允许新增版本并保留旧版本，删除或覆盖旧密钥会破坏历史密文或重试校验 `[src/protocol.ts:SCHEMA_VERSION]` `[src/crypto.ts:keyring]`。
- 除 `/health` 外所有入口均要求固定 CMS（`https://newsadmin.nccontrol.com.cn/api/Account/CurrentUser`）的 Bearer 会话，无 CORS 放行、无查询参数、无重定向，响应均为 `no-store`，请求原文最大 2 MiB；AI 密钥不回传普通前端 IPC 且不写日志 `[src/index.ts:createWorker]` `[src/index.ts:CMS_CURRENT_USER_URL]`。

## Side Effects

- `npm run build` 执行 `wrangler deploy --dry-run --outdir dist`，在 `dist` 目录生成预演构建产物 `[package.json:scripts]`。
- `npm run deploy:dev` 与 `npm run deploy:production` 分别向 Cloudflare 账号 `227d58ddf76b97d47968d3443e1aa726` 发布开发/正式 Worker（正式环境绑定自定义域名 `pressdock-settings.uyoung.co`），复用本机 Wrangler OAuth 系统凭据库，不将 token 写入项目 `[wrangler.production.jsonc:routes]` `[package.json:scripts]`。

## 运维与原生验证说明

- 正式自定义域名 `pressdock-settings.uyoung.co` 已通过 Cloudflare 控制台绑定，DNS 与证书由 Cloudflare 管理，并保留 `workers.dev` 作为运维入口。Android 实测其当前网络无法连接原 `workers.dev`，客户端统一使用自定义域名且不写死边缘 IP。原生同步请求携带 `PressDock/<版本>` User-Agent，保留 Cloudflare 原有 WAF 与 TLS 安全规则。
- 本地构建与部署（Node.js 24+）：

```powershell
npm ci
npm test
npm run typecheck
npm run build
npm run deploy:dev
# 正式部署：npm run deploy:production
```

- 原生同步运维工具（在项目根目录复用现有 PressDock CMS 会话，无需额外提供密码或令牌）：

```powershell
. ./scripts/use-local-rust.ps1
cargo run --locked --manifest-path src-tauri/Cargo.toml --example settings_sync_admin -- inspect
cargo run --locked --manifest-path src-tauri/Cargo.toml --example settings_sync_admin -- verify-development
# 首次导入（正式环境已完成，重复执行仅检查本机回执）：
cargo run --locked --manifest-path src-tauri/Cargo.toml --example settings_sync_admin -- initialize
# 隔离本机库仅下载正式配置，不发送 AI 请求：
cargo run --locked --manifest-path src-tauri/Cargo.toml --example settings_sync_admin -- verify-download
# 隔离本机库下载正式配置和密钥，并发起一次真实 AI 连接测试（可能计费）：
cargo run --locked --manifest-path src-tauri/Cargo.toml --example settings_sync_admin -- verify-fresh
```

- 维护命令 `repair-protocol` 须先退出目标客户端并设置 `PRESSDOCK_SETTINGS_SYNC_DB` 为实际安装数据库；它拒绝旧版队列及可运行采集任务，先备份再调用原生手动同步恢复当前 v2 请求并核验云端回读，不改写冻结请求或密钥，不调用 AI 或 CMS 写接口。常规用户直接使用新版客户端的“手动同步”。
- `inspect` 仅输出数量；首次导入会先备份原 SQLite，读取密钥失败则整体中止；请求先持久化为密文并以同一 `operationId` / 原字节重试，确认后删除请求密文及解密密钥并保留回执。其他客户端仅读取云端，不自动导入旧配置。
- 永久校验错误会保留队列头并暂停，避免无限重试或误报成功。客户端“恢复同步”经确认后在原安装内保留配置、待传密文和密钥引用副本并停止当前进程同步，完全退出重启后读取云端而不重放副本，也不撤销已接受的云端修改；不可清空安全凭据库、重置 D1 或把完整旧快照重新上传。

## Verification

在 `workers/settings-sync` 目录下执行：

```bash
npm test
```
