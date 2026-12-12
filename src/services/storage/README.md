# storage

## Overview

`src/services/storage` 提供 Tauri 运行环境下的本地文章仓储实现 `LocalArticleRepository`，负责将 `CmsAdapter` 业务方法映射到类型化 Tauri IPC 命令并校验入参与返回载荷。

## Interface

- `LocalArticleRepository` 类：实现 `CmsAdapter`，提供 `getArticles(): Promise<Article[]>`、`importArticle(input: string): Promise<Article>` 与 `publishArticle(_id: string): Promise<void>` `[articles.ts:LocalArticleRepository]`。

## Invariants

- `getArticles()` 返回值强制经 `z.array(articleSchema)` 校验 `[articles.ts:LocalArticleRepository.getArticles]`。
- `importArticle(input)` 在发送 IPC 前通过 `importUrlSchema.parse(input)` 校验 URL，并对返回结果执行 `articleSchema` 校验 `[articles.ts:LocalArticleRepository.importArticle]`。
- `publishArticle(_id)` 始终抛出 `ServiceError("NOT_CONFIGURED", "CMS 发布接口尚未接入，未执行发布")`，不得伪造真实发布成功 `[articles.ts:LocalArticleRepository.publishArticle]`。

## Side Effects

- `getArticles()` 通过 `invokeCommand` 调用 Tauri 命令 `"list_articles"` `[articles.ts:LocalArticleRepository.getArticles]`。
- `importArticle(input)` 通过 `invokeCommand` 调用 Tauri 命令 `"create_demo_article"`（参数 `{ url }`） `[articles.ts:LocalArticleRepository.importArticle]`。

## Verification

```bash
npm test
npm run lint
npm run build
```
