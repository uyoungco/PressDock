# cms

## Overview

实现 PressDock 后端的新闻后台（CMS）业务与集成层：涵盖原生认证会话与安全凭据持久化、会话代际（`generation`）防竞态护栏、运营推荐位频道与素材 CRUD/排序/图片上传、独立匿名隔离的图片加载器 `ImageLoader`、后台文章分页/分类/详情/编辑/转推广、带并发互斥与乐观新鲜度校验的单篇/批量三审流程、采集子系统专用的排版格式化与文章提交边界，以及 `android-demo` 特性下的本机离线 SQLite 演示数据源 `DemoCms`。

## Interface

- `[mod.rs:CmsService]` / `[mod.rs:CmsError]` / `[mod.rs:re-exports]`：导出 `CmsService`、`CmsError` 与 `[models.rs:*]` 全部公共 DTO；`android-demo` 特性下导出 `demo` 模块。
- `[models.rs]`：定义跨 IPC 与内部数据模型，包括认证 DTO（`LoginRequest`、`CmsUser`、`AuthSession`、`LogoutResult` 与仅 `pub(super)` 可见的 `Credential`）、推荐素材 DTO（`PromoteImage`、`PromoteImageMeta`、`ChannelGroup`、`PromoteRecord`、`PromoteInput`、`MutationResult`、`UploadImage`、`UploadedImage`、`PromoteQuery`、`PromotePage`）、文章 DTO（`ArticleView`、`ArticleQuery`、`CmsArticleRow`、`CmsArticlePage`、`CmsArticleDetail`、`ArticleClass`、`ArticleUpdate`、`ArticlePromoteInput`）以及审核 DTO（`ReviewView`、`ReviewDecision`、`ArticleReviewInput`、`ArticlesReviewInput`、`ReviewStatus`、`ArticleReviewResult`、`ArticleReviewSummary`）。
- `[credentials.rs:CredentialVault]` / `[credentials.rs:NativeVault]`：模块内凭据库抽象（`load`/`save`/`clear`）及其桌面端 `keyring` / Android 平台桥接实现。
- `[client.rs:CmsService]`：构造（`new`/`with_vault`）、认证生命周期（`login`/`restore_session`/`logout`/`logout_with_cleanup`）、代际守卫（`authorize`/`draft_user`/`ensure_generation`/`run_if_generation`/`run_async_if_generation`/`settings_authorization`/`settings_generation_guard`）与推荐只读查询（`list_channels`/`list_data`/`load_image`）。
- `[articles.rs:CmsService]`：面向采集子系统的 `pub(crate)` 接口：`harvest_identity`、`harvest_format`、`harvest_classes`、`harvest_submit`。
- `[article_management.rs:CmsService]`：后台文章接口：`list_cms_articles`、`list_article_classes`、`get_cms_article`、`update_cms_article`、`add_article_to_promote`。
- `[review.rs:CmsService]`：三审接口：`review_article`（单篇）与 `review_articles`（批量 1–500 篇）。
- `[write.rs:CmsService]` / `[write.rs:external_url]` / `[write.rs:validate_input]` / `[write.rs:pascal]`：推荐素材写入与校验接口（`get_data`/`create_data`/`update_data`/`delete_data`/`save_order`/`upload_image`/`external_link` 及统一写收敛 `finish_request`）。
- `[images.rs:ImageLoader]`：独立匿名图片下载器（`new`/`accepts`/`load`）。
- `[demo.rs:DemoCms]` / `[demo.rs:USER_ID]`：本机离线 SQLite 演示 CMS（`demo_meta`/`demo_promote`/`demo_images`），提供 `login`/`restore`/`logout`/`authorize`/`run_if_generation`/`run_async_if_generation`/`channels`/`list`/`get`/`create`/`update`/`remove`/`order`/`image`/`upload`。

## Invariants

- `[models.rs:Credential]` / `[client.rs:CmsError::fmt]` / `[credentials.rs:CredentialVault]`：访问令牌仅停留于 `cms` 模块内部，绝不通过 `AuthSession` 返回前端；`CmsError` 的 `Debug` 仅输出 `code`；底层凭据库错误统一抹去为 `()`；写凭据前先建 `cms-session-disabled` 标记写完再删，登出时写标记或删凭据任一成功即视作禁用旧会话。
- `[models.rs]`：全部 IPC 输入 DTO 启用 `#[serde(deny_unknown_fields)]`；审核视图仅在原生层映射为状态码 `0`/`1`/`2`，不接受任意外部状态码。
- `[client.rs:CmsService::with_vault]` / `[client.rs:CmsService::auth_operations]` / `[client.rs:SessionState]`：HTTP 客户端禁用自动重试与重定向（连接 10s、请求 30s）；登录/恢复/登出/过期清理经 `auth_operations` 互斥锁串行并递增 `generation`、清空 `image_urls`；异步写入与缓存提交均校验 `generation`。
- `[client.rs:CmsService::valid_credential]` / `[client.rs:CmsService::send]` / `[client.rs:CmsService::list_data]`：凭据须满足 `token_type == "Bearer"`、令牌非空无 `\r`/`\n`；`CurrentUser` 须满足 `user_id > 0`、`nickname` 与 `roles` 非空；HTTP 401 或业务码 `A0230` 统一判定 `AUTH_EXPIRED` 并清理本地会话；推荐查询强制 `current >= 1`、`pagesize ∈ [10,20,30,50]`、`channel` 空时禁止 `subchannel`。
- `[client.rs:MAX_ALLOWED_IMAGE_URLS]` / `[images.rs:ImageLoader]`：每会话图片白名单上限 10,000 条，`load_image` 仅放行已登记且通过 `ImageLoader::accepts` 的 HTTPS URL；`ImageLoader` 使用独立匿名客户端（无 CMS 令牌/Cookie、`Semaphore(4)` 限流、手动最多 3 跳且逐跳复验、上限 20 MiB），401 仅报 `IMAGE_LOAD` 而不触发 CMS 登出。
- `[articles.rs:CmsService::article_response]` / `[article_management.rs:CmsService::article_write]` / `[write.rs:CmsService::finish_request]`：写接口仅在 `msg == "succ"` 时确认成功；请求发出后的网络中断、5xx、超 16 MiB 或非 `succ` 统一返回 `CMS_WRITE_UNCONFIRMED`，禁止盲目重试或伪报成功；诊断信息剥离 URL 并对 `access_token` 脱敏。
- `[review.rs:CmsService::review_article]` / `[review.rs:CmsService::review_articles]` / `[review.rs:CmsService::review_identity]`：演示构建返回 `DEMO_ONLY`，`editor` 角色返回 `CMS_FORBIDDEN`；经 `review_operations.try_lock()` 全局互斥（并发报 `REVIEW_BUSY`）；写前强制重读做乐观新鲜度比对（失配报 `REVIEW_STALE`）；批量审核仅提交白名单列表字段且遇认证/权限/代际/未确认写错误立即熔断剩余条目为 `NotAttempted`。
- `[write.rs:external_url]` / `[write.rs:CmsService::save_order]` / `[write.rs:CmsService::upload_image]`：外链仅允许无凭据、无控制字符的 `http`/`https` URL；排序要求完整筛选条件、`ids.len() >= 2` 且重拉页 ID 集合全等（否则 `CMS_PAGE_CHANGED`）；图片上传限制解码后 `1..=20 MiB`、`image/*` MIME 与无控制字符文件名。
- `[demo.rs:DemoCms]`：仅接受 `demo`/`demo` 登录；素材标题强制带 `[演示]` 前缀；图片 URL 固定 `https://pressdock-demo.invalid/images/` 前缀；`logout` 始终返回 `remote_succeeded: false`，零外部网络与真实凭据访问。

## Side Effects

- `[credentials.rs:NativeVault]` / `[client.rs:CmsService::vault_load]`：在阻塞线程读写/删除 `cms-session-disabled` 标记文件及 OS 钥匙串（`com.example.pressdock.cms`）或 Android 原生加密存储。
- `[client.rs:CmsService]` / `[articles.rs:CmsService]` / `[article_management.rs:CmsService]` / `[review.rs:CmsService]` / `[write.rs:CmsService]`：向 CMS 后端（默认 `https://newsadmin.nccontrol.com.cn`）发起认证、查询、编辑、审核、推广与文件上传 HTTP 请求，维护内存 `SessionState` 与 `image_urls` 白名单；触发 `AUTH_EXPIRED` 时自动清理内存会话与本地凭据库。
- `[images.rs:ImageLoader::load]`：占用 `Semaphore(4)` 许可并通过独立匿名 HTTP 客户端下载远端 HTTPS 图片。
- `[demo.rs:DemoCms]`：在本地 SQLite 中建表、播种 2 张内存生成的 PNG 与 80 条预置演示素材，并执行纯本机 CRUD 与排序。

## Verification

在 `src-tauri` 目录下执行：

```bash
cargo test --locked
```
