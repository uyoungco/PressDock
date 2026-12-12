# types

## Overview

`src/types` 定义 PressDock 前端的 Zod 运行时 Schema 与 TypeScript 领域类型，覆盖本地导入文章与草稿分离模型、CMS 审核与内容质量文章全链路契约，以及 CMS 认证会话、推广渠道、推广记录与图片上传载荷校验。

## Interface

- 本地文章模型：`articleStatusSchema`（`"imported" | "draft" | "review" | "published" | "failed"`）、`ArticleStatus`、`sourceArticleSchema`、`SourceArticle`、`articleSchema`、`Article`、`importUrlSchema` `[article.ts:articleSchema]`。
- CMS 文章视图与查询：`articleViews`（`["quality", "review-1", "review-2", "review-3"]`）、`articlePageSizes`（`[10, 20, 30, 50, 100, 200, 500]`）、`articleViewSchema`/`ArticleView`、`cmsArticleQuerySchema`/`CmsArticleQuery`、`cmsArticleRowSchema`/`CmsArticleRow`、`cmsArticleDetailSchema`/`CmsArticleDetail`、`cmsArticlePageSchema`/`CmsArticlePage`、`articleClassesSchema`/`ArticleClass` `[cms-article.ts:cmsArticleQuerySchema]`。
- CMS 文章编辑、推广与审核：`articleUpdateSchema`/`ArticleUpdate`、`articlePromoteSchema`/`ArticlePromoteInput`、`reviewViewSchema`（`"review-1" | "review-2" | "review-3"`）/`ReviewView`、`reviewDecisionSchema`（`"accept" | "reject"`）/`ReviewDecision`、`articleReviewSchema`/`ArticleReviewInput`、`articlesReviewSchema`/`ArticlesReviewInput`、`articleReviewSummarySchema`（子项状态 `"succeeded" | "failed" | "unconfirmed" | "notAttempted"`）/`ArticleReviewSummary` `[cms-article.ts:articleUpdateSchema]` `[cms-article.ts:articlesReviewSchema]`。
- CMS 认证与渠道：`loginInputSchema`/`LoginInput`、`authSessionSchema`/`AuthSession`、`logoutResultSchema`、`channelGroupsSchema`/`ChannelGroup` `[cms.ts:authSessionSchema]`。
- CMS 推广与图片上传：`promoteRecordSchema`（`z.looseObject`）/`PromoteRecord`、`PromoteField`、`promotePageSchema`/`PromotePage`、`pageSizes`（`[10, 20, 30, 50]`）、`promoteQuerySchema`/`PromoteQuery`、`promoteImageMetaSchema`、`promoteImageSchema`/`PromoteImagePayload`、`promoteInputSchema`/`PromoteInput`、`mutationResultSchema`（`{ succeeded: true }`）、`uploadedImageSchema`、`uploadRequestSchema`/`UploadImageRequest` `[cms.ts:promoteRecordSchema]` `[cms.ts:uploadRequestSchema]`。

## Invariants

- 本地文章与原文分离：`sourceArticleSchema.url` 与 `importUrlSchema` 仅允许 `http:`/`https:` URL；`articleSchema` 要求 `title` 去空白非空且 Unicode 码点数 `<= 200`、`content` 长度 `<= 1,000,000`、`isDemo` 为布尔值，并将只读 `source` 与可编辑 `title`/`content` 分离建模 `[article.ts:articleSchema]`。
- CMS 文章查询约束：`cmsArticleQuerySchema` 要求 `current` 为 `1..4_294_967_295` 整数、`pagesize` 属于 `articlePageSizes`、`start`/`end` 为 `""` 或 ISO 日期且两者均非空时 `start <= end` `[cms-article.ts:cmsArticleQuerySchema]`。
- CMS 原始快照与批量审核约束：`cmsArticleRowSchema` 必含原始行 `snapshot: Record<string, unknown>`；`articlePromoteSchema` 强制绑定来源 `article: cmsArticleRowSchema` 与 `input: promoteInputSchema`；`articleUpdateSchema` 要求 `title` 与 `titlePic` 去空白非空；`articlesReviewSchema` 限制每批 `1..500` 篇且 `articles` 内 `id` 不可重复 `[cms-article.ts:articlePromoteSchema]` `[cms-article.ts:articlesReviewSchema]`。
- CMS 认证与推广约束：`authSessionSchema` 要求 `user.userId` 为正整数、`nickname` 非空、`roles` 至少 1 项；`promoteRecordSchema` 采用 `z.looseObject` 保留后端未显式列举的附加字段；`promoteQuerySchema` 限制 `pagesize` 为 `10/20/30/50`，且当 `channel === ""` 时强制 `subchannel === ""`；`promoteInputSchema` 要求 `channel`/`title`/`titlePic` 去空白非空，`publishDate` 为 `""`、ISO 日期或 `null` `[cms.ts:authSessionSchema]` `[cms.ts:promoteRecordSchema]` `[cms.ts:promoteQuerySchema]` `[cms.ts:promoteInputSchema]`。
- 图片上传契约：`mimeType` 必须匹配 `/^image\/[a-z0-9.+-]+$/i`，字节上限固定为 `MAX_PROMOTE_IMAGE_BYTES = 20 * 1024 * 1024`（20 MiB）；`promoteImageSchema.bytes` 为 `1..20 MiB` 的 `Uint8Array`；`uploadRequestSchema.dataBase64` 长度不超过 `4 * Math.ceil(20 MiB / 3)`，`fileName` 长度限制 `1..255` `[cms.ts:uploadRequestSchema]`。

## Side Effects

None `[article.ts:articleSchema]`

## Verification

```bash
npm test
npm run lint
npm run build
```
