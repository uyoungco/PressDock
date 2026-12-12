# src

## Overview

`workers/settings-sync/src` 是 PressDock 全局配置同步 Cloudflare Worker 的核心源码目录，负责 HTTP 路由分发、固定 CMS `CurrentUser` Bearer 鉴权与有限重试、流式限长请求体解析、协议 v2 校验与内存状态演算、AES-256-GCM 密钥加解密 / HMAC-SHA-256 幂等指纹，以及基于 D1 主库会话批量事务的原子持久化与并发控制。

## Interface

- Worker 入口与环境：`CMS_CURRENT_USER_URL`（固定为 `https://newsadmin.nccontrol.com.cn/api/Account/CurrentUser`）、`Env` 接口（绑定 `DB: D1Database` 及可选 `SETTINGS_ENCRYPTION_KEYRING`、`SETTINGS_HMAC_KEYRING`、`SETTINGS_ENVIRONMENT`）、`createWorker(dependencies?)` 与默认导出 `default` `[index.ts:createWorker]` `[index.ts:Env]` `[index.ts:CMS_CURRENT_USER_URL]`。
- HTTP 路由：
  - `GET /health`：免鉴权健康检查，返回 `{ ok: true, service, environment, stage: 3, schemaVersion: 2 }` `[index.ts:createWorker]`。
  - `GET /api/v1/verify`：CMS 鉴权后执行 `SELECT 1 AS connected` 探测 D1 连通性 `[index.ts:createWorker]`。
  - `GET /api/v1/settings/bootstrap`、`POST /api/v1/settings/initialize`、`POST /api/v1/settings/operations`、`POST /api/v1/settings/check`：CMS 鉴权并校验密钥环境变量后委托 `SettingsStore` 处理 `[index.ts:createWorker]`。
- 请求体读取：`readBody(request)` 校验 `Content-Type` 与 `Content-Length`，在 `15000ms` 超时与 `LIMITS.documentBytes` 上限内流式读取请求字节 `[http.ts:readBody]`。
- 加密与指纹：`SecretEnv`、`EncryptedSecret`、`encryptSecret(env, providerId, value, revision)`、`decryptSecret(env, secret)`（AES-256-GCM + AAD）、`fingerprint(env, raw, keyId?)` 与常量时间比较 `sameDigest(a, b)`（HMAC-SHA-256 64 位小写十六进制） `[crypto.ts:encryptSecret]` `[crypto.ts:fingerprint]` `[crypto.ts:sameDigest]` `[crypto.ts:SecretEnv]`。
- 服务错误模型：`ServiceError(code, status, retryable = false)` 及 `serviceError(error)` 异常映射函数 `[service-error.ts:ServiceError]` `[service-error.ts:serviceError]`。
- 协议 v2 类型与纯演算：`SCHEMA_VERSION`（`2`）、`LIMITS`（`documentBytes=2097152`、`configBytes=1048576`、`changes=128`、`providers=64`、`models=1024`、`templates=128`、`imagePresets=2048`）、核心类型 `Json`/`Provider`/`Model`/`Template`/`ImagePreset`/`Config`/`Snapshot`/`Entity`/`Target`/`Change`/`Operation`/`SecretValue`/`Initialize`/`Bootstrap`/`Receipt`/`Code`/`DocumentKind`、异常类 `ProtocolError`，以及导出函数 `entityKey`、`decodeDocument`、`parseWriteEnvelope`、`validateSnapshot`、`validateOperation`、`validateDocument` `[protocol.ts:SCHEMA_VERSION]` `[protocol.ts:LIMITS]` `[protocol.ts:validateOperation]` `[protocol.ts:validateDocument]` `[protocol.ts:ProtocolError]`。
- D1 存储层：`StoreEnv` 与 `SettingsStore` 类（方法 `bootstrap()`、`check(raw)`、`write(raw, kind, actorUserId, envelopeAccepted?)`） `[store.ts:SettingsStore]` `[store.ts:StoreEnv]`。

## Invariants

- 路由与响应安全守卫：所有入口禁止 URL 查询参数（否则返回 `400 QUERY_NOT_ALLOWED`），不支持的 HTTP 方法返回 `405` 并附 `Allow` 头；全部 JSON 响应强制设置 `Cache-Control: no-store`、`Pragma: no-cache`、`X-Content-Type-Options: nosniff` `[index.ts:createWorker]` `[index.ts:json]`。
- CMS 鉴权守卫与有限重试：`Authorization` 须非空、长度 `<= 8192` 且匹配 `/^Bearer [A-Za-z0-9._~+/=-]+$/i`（否则 `401 AUTH_REQUIRED`）；请求使用 `GET` 与 `redirect: 'manual'`，单次超时默认 `8000ms`、响应体上限 `65536` 字节；`401` 或业务码 `A0230` 映射 `401 AUTH_EXPIRED`（不重试），`403` 映射 `403 CMS_FORBIDDEN`（不重试），网络异常/超时/`408`/`429`/`5xx` 最多重试 1 次（总计 2 次）；仅当 `payload.data` 包含正安全整数 `userId`、非空 `nickname` 与非空字符串数组 `role` 时放行 `[index.ts:verifyCms]` `[index.ts:verifyCmsAttempt]`。
- 请求体解码约束：`Content-Type` 主类型必须为 `application/json`（否则 `415 UNSUPPORTED_MEDIA_TYPE`）；流式读取超时 `15000ms` 抛 `408 REQUEST_TIMEOUT`（可重试）；字节超 `LIMITS.documentBytes`（2 MiB）抛 `PAYLOAD_TOO_LARGE`；UTF-8 解码启用 `fatal: true` 与 `ignoreBOM: true`，JSON 最大嵌套深度 `32`，禁止非有限数及孤立 UTF-16 代理项 `[http.ts:readBody]` `[protocol.ts:decodeDocument]`。
- 密钥环与加解密约束：`SETTINGS_ENCRYPTION_KEYRING` 与 `SETTINGS_HMAC_KEYRING` 须为 `{ current, keys }` JSON，`current` 匹配 `/^[a-zA-Z0-9-]{1,64}$/` 且为 `keys` 自有键，密钥 Base64 解码严格为 32 字节；AES-GCM 使用 12 字节随机 IV 与 AAD `JSON.stringify([SETTINGS_ENVIRONMENT, providerId, revision, 1])`；`sameDigest` 固定遍历全部 64 字符按位异或比较；任何密钥解析或加解密失败收敛为 `503 SECRET_UNAVAILABLE`（`retryable: true`） `[crypto.ts:keyring]` `[crypto.ts:sameDigest]`。
- 协议严格结构与业务校验：所有协议对象执行严格键集合匹配；`schemaVersion` 必须为 `2`（否则 `UNSUPPORTED_VERSION` -> `426`）；`operationId`/`deviceId` 为小写 UUID v4，`sequence`/`revision` 为 `>= 1` 安全整数；文本按 Unicode 码点限长且非空（`systemPrompt` 除外），`provider.id` 匹配 `/^[a-z][a-z0-9-]{0,63}$/`，`baseUrl` 仅允许 `https:` 或本地 `http:`（不含凭据/`?`/`#`）；模板 `{{...}}` 变量受 `purpose` 白名单约束且 `pagination` 必填 `paginationOptions`、`bodyOrganization` 必须为 `null`；密钥长度 `<= 8192` 且禁含 `\p{Cc}` 控制字符；`JSON.stringify(config)` 不超 `1 MiB` 且实体引用、`model(providerId, modelId)` 联合唯一与 `defaults` 用途匹配全部成立 `[protocol.ts:keys]` `[protocol.ts:envelope]` `[protocol.ts:validateEntity]` `[protocol.ts:validateConfig]` `[protocol.ts:secret]`。
- 操作演算冲突约束：`changes` 非空且最多 `128` 项，按顺序在克隆快照上应用后整体验证；禁止同批重复修改同一实体字段、禁止 `create`/`delete` 与同实体其他变更共存、禁止重复操作同一 `providerId` 密钥（违者 `DUPLICATE_CHANGE`）；禁止修改白名单外字段或删除单例（`UNKNOWN_FIELD`）；新建命中墓碑抛 `ENTITY_DELETED`；成功演算后 `revision + 1` `[protocol.ts:validateOperation]`。
- 错误状态码映射：`ProtocolError` 映射 `INVALID_DOCUMENT->400`、`UNSUPPORTED_VERSION->426`、`PAYLOAD_TOO_LARGE->413`、`REFERENCE_NOT_FOUND/DUPLICATE_ENTITY/ENTITY_NOT_FOUND/ENTITY_DELETED->409`、其余 `422`（`retryable: false`）；未知错误映射 `500 INTERNAL_ERROR`（`retryable: true`） `[service-error.ts:serviceError]`。
- D1 会话与原子提交保证：`SettingsStore` 使用 `env.DB.withSession("first-primary")` 且单次请求 D1 语句预算上限为 `30`（超限 `503 WRITE_BUSY`）；`existing()` 校验同 `operation_id` 的 `device_id`、`sequence` 及按原 `hmac_key_id` 重算的请求体 HMAC（不符抛 `409 OPERATION_ID_REUSED`）；`check()` 未命中抛 `404 OPERATION_NOT_FOUND`；`write()` 最多进行 2 轮乐观并发重试，校验单调 `sequence`（落后抛 `409 SEQUENCE_STALE`）与初始化状态（`ALREADY_INITIALIZED`/`NOT_INITIALIZED`），在 `session.batch` 首尾包裹 `settings_commit_guard` 守卫行，删除 `provider`/`model`/`template` 写永久墓碑（`imagePreset` 不写墓碑），删除 `provider` 同步清理对应 `settings_secrets`，`setSecret` 按 12 条/批分批 upsert；batch 失败时复查幂等账本，仍失败返回 `503 WRITE_BUSY` `[store.ts:SettingsStore.budget]` `[store.ts:SettingsStore.existing]` `[store.ts:SettingsStore.write]` `[store.ts:SettingsStore.bootstrap]`。

## Side Effects

- 向固定 CMS 端点 `https://newsadmin.nccontrol.com.cn/api/Account/CurrentUser` 发起只读 HTTPS GET 鉴权请求并创建/清理超时定时器 `[index.ts:verifyCmsAttempt]` `[http.ts:readBody]`。
- 通过 `env.DB.withSession("first-primary")` 对 Cloudflare D1 执行读取（`settings_state`、`settings_secrets`、`settings_operations`、`settings_devices`、`settings_deleted_entities` 及 `SELECT 1` 探活）与原子 `batch` 写入（含 `settings_commit_guard` 临时守卫行） `[store.ts:SettingsStore.constructor]` `[store.ts:SettingsStore.write]` `[index.ts:createWorker]`。
- 调用 Web Crypto API（`crypto.subtle.importKey`/`encrypt`/`decrypt`/`sign` 与 `crypto.getRandomValues`）执行密钥运算与随机 nonce 生成 `[crypto.ts:encryptSecret]`。
- 写入前在校验信封后触发可选回调 `envelopeAccepted(operationId)` 并记录 `new Date().toISOString()` 作为 `accepted_at` `[store.ts:SettingsStore.write]`。

## Verification

在 `workers/settings-sync` 目录下执行：

```bash
npm test
```
