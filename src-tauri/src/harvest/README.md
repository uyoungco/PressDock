# harvest

## Overview

实现 PressDock 外部网页文章采集（百家号等百度系来源）全链路子系统：包含来源 URL 白名单与任务模型、本机油猴脚本分发与导入 HTTP 桥接（`127.0.0.1:18765`）、Chrome/Edge CDP 远程调试发现与多标签页附着、桌面 Tauri WebView 与 Android 原生 WebView 双端采集传输适配器、多页正文抓取与验证暂停/恢复、HTML 安全清洗与 AI 元数据生成、受控 AI 语义分页与 V2 编号动作正文整理适配层、SQLite 任务队列与防重复提交持久化，以及后台单活工作器与分段流水线子模块 [./worker/README.md](./worker/README.md)。

## Interface

- `[mod.rs:HarvestError]` / `[mod.rs:source_url]` / `[mod.rs:ensure_mobile_source]` / `[mod.rs:re-exports]`：统一采集错误（`Debug` 仅打印 `code`）、来源 URL 白名单校验、Android 移动端来源校验，并导出 `models::*` 与 `worker::{HarvestService, start}`（见 [./worker/README.md](./worker/README.md)）。
- `[models.rs]`：共享配置与任务模型：`Options`、`SourceMode`、`CdpBrowser`、`Settings`、`Status`（10 态）、`Stage`（6 阶段）、`Job`、`JobList`、`EnqueueRequest`、`Action`、`SourceTab`、`SourceInteraction`、`RawArticle`、`FormattedArticle`、`JobOptions`、`StoredJob`、`OrganizationCheckpoint`、`DebugEvent`。
- `[source.rs:SNAPSHOT]` / `[source.rs:Snapshot]` / `[source.rs:collect]`：静态页面快照脚本、反序列化结构与多页抓取/验证交互主入口。
- `[content.rs:clean_html]` / `[content.rs:with_breaks]` / `[content.rs:escape]` / `[content.rs:plain_text]` / `[content.rs:generate]` / `[content.rs:metadata]`：HTML 清洗、段落换行渲染、60 秒超时 AI 生成封装与分类/标签/摘要元数据生成。
- `[webview.rs]` / `[android_webview.rs]`：桌面与 Android 平台采集 WebView 适配器（条件编译映射为 `mod webview`），统一提供 `open`/`navigate`/`snapshot`/`ensure_open`/`show`/`hide`/`release`（Android 另含 `close`）。
- `[bridge.rs:INSTALL_URL]` / `[bridge.rs:BridgeInfo]` / `[bridge.rs:Bridge]`：本机回环 HTTP/1.1 桥接服务，提供 `GET /pressdock-import.user.js` 与 `POST /api/v1/harvest`。
- `[cdp.rs:Client]` / `[cdp.rs:Browser]` / `[cdp.rs:Active]` / `[cdp.rs:Page]` / `[cdp.rs:select_tab]`：CDP 浏览器连接复用、多候选标签页选择、页面附着与 `Runtime.evaluate` 快照执行。
- `[pagination.rs:LocalNode]` / `[pagination.rs:PreparedHtml]` / `[pagination.rs:prepare]` / `[pagination.rs:paginate]`：安全 HTML AST、分页块切分与帝国 CMS 分页标记重建、60 秒超时自动分页调用。
- `[organization.rs:Sentence]` / `[organization.rs:Block]` / `[organization.rs:Anchor]` / `[organization.rs:Group]` / `[organization.rs:Document]` / `[organization.rs:prepare]` / `[organization.rs:organize]`：复用 `LocalNode` 实现 V2 预计算候选动作与严格确定性正文重组。
- `[store.rs:now]` / `[store.rs:Database::harvest_*]`：SQLite 持久化接口（`harvest_settings`、`harvest_save_settings`、`harvest_set_developer_mode`、`harvest_list`、`harvest_view`、`harvest_job`、`harvest_enqueue`、`harvest_claim`、`harvest_progress`、`harvest_title`、`harvest_warning`、`harvest_submitting`、`harvest_finish`、`harvest_save_partial`、`harvest_save_raw`、`harvest_save_result`、`harvest_save_organized`、`harvest_cancel`、`harvest_action`、`harvest_delete`、`harvest_recover`、`harvest_cleanup`、`harvest_model_in_use`）。

## Invariants

- `[mod.rs:source_url]` / `[mod.rs:ensure_mobile_source]`：来源链接须为 `http`/`https`、主机仅限 `baijiahao.baidu.com` 或 `mbd.baidu.com`、无端口/凭据、长度 `<= 4096` 字节并清除 fragment；Android 仅允许 `SourceMode::Webview`。
- `[bridge.rs:ADDRESS]` / `[bridge.rs:route]` / `[bridge.rs:response]` / `[bridge.rs:MAX_BODY]`：仅监听 `127.0.0.1:18765`（最大 32 并发连接，端口冲突降级禁用而不阻断主应用）；强制校验 `Host == 127.0.0.1:18765`（防 DNS 重绑定），`POST /api/v1/harvest` 强制要求 `x-pressdock-client: userscript-v1` 与 `Content-Type: application/json`；不返回任何 CORS 头，附带 `Cache-Control: no-store` 与 `X-Content-Type-Options: nosniff`；单次请求体流式上限 16 KiB。
- `[source.rs:SNAPSHOT]` / `[source.rs:collect]`：静态脚本不暴露 `invoke`、不注入会话或密钥；最多抓取 30 页（循环/超限报错），合并正文上限 16 MiB，单页等待总上限 30 秒，验证超时转入 `WaitingUser`。
- `[webview.rs]` / `[android_webview.rs]`：桌面采集窗仅允许导航 `about:blank` 或 `baidu.com`/`*.baidu.com`，禁弹窗与 DevTools，数据目录隔离（macOS `data_store_identifier` / 其他 `harvest-webview`），返回体上限 10 MiB；Android 桥接命令超时 6 秒、快照上限 10 MiB、后台态直接返回 `HARVEST_BACKGROUND`。
- `[cdp.rs:websocket_endpoint]` / `[cdp.rs:Client::connect]` / `[cdp.rs:Page::drop]` / `[cdp.rs:select_tab]`：仅接受 `/devtools/browser/` WebSocket 端点且绕过系统代理；单条 WS 消息上限 10 MiB；析构仅 `detachFromTarget` 绝不关闭用户浏览器标签页；选定标签页时复核 `target_id` 与 URL 匹配。
- `[content.rs:render]` / `[content.rs:generate]` / `[content.rs:metadata]`：丢弃 `script`/`style`/`object`/`embed`；采集链路 AI 超时固定 60 秒；纯文本上限 4 MB；元数据各字段独立校验，失败字段保留原值并记录告警。
- `[pagination.rs]` / `[organization.rs]`：输入 HTML 上限 4 MB、块上限 10_000、DOM 嵌套上限 128；仅放行白名单标签（含 `table`/`div` 等拒绝并保留原排版）；输出全部源自本地 `LocalNode` 重建，绝不接受模型改写正文；正文整理强制 V2 契约（`contract_version == 2`）并在末尾校验所有媒体组合恰好输出一次且相对顺序不变。
- `[store.rs:Database::harvest_save_raw]` / `[store.rs:Database::harvest_submitting]` / `[store.rs:Database::harvest_cancel]` / `[store.rs:Database::harvest_recover]`：原始素材 `source_articles` 使用 `ON CONFLICT(id) DO NOTHING` 不可覆盖；提交前 SQL 强守卫 `status='running' AND prepared IS NOT NULL AND developerMode=0`；处于 `stage='submitting'` 的取消或重启恢复一律转 `submissionUnknown` 防止重复投稿；按 `(user_id, normalized_url, developerMode)` 去重；清理仅限终态任务与无引用的 `harvest-source-%` 原文。

## Side Effects

- `[bridge.rs:Bridge::start]` / `[bridge.rs:Bridge::stop]`：绑定/释放本机 `127.0.0.1:18765` TCP 监听，在 `tauri::async_runtime` 派生连接任务并入队采集任务。
- `[cdp.rs]`：读取本地 `DevToolsActivePort`、请求 `/json/version`、建立 CDP WebSocket、创建/激活/附着/分离浏览器标签页并执行快照脚本。
- `[webview.rs]` / `[android_webview.rs]`：创建/显示/隐藏/关闭来源采集窗口或 Android 原生 WebView、维护磁盘数据目录（非 macOS）、执行页面 JS 并导航外部页面。
- `[source.rs:collect]` / `[content.rs:metadata]` / `[pagination.rs:paginate]` / `[organization.rs:organize]`：发起外部网页、CMS 分类与 AI 网关 HTTP 请求，并更新进度、告警与开发者调试事件。
- `[store.rs]`：在 SQLite 中读写与事务更新 `harvest_settings`、`harvest_jobs`、`source_articles`、`drafts` 与 `ai_models` 相关记录。

## Verification

在 `src-tauri` 目录下执行：

```bash
cargo test --locked
```
