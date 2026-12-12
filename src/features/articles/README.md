# articles

## Overview

提供本地文章列表的状态汇总纯函数，以及演示模式下使用的静态文章数据集（涵盖原始素材与草稿分离结构）。

## Interface

- `[model.ts:summarizeArticles]` — `summarizeArticles(articles: Article[], now = new Date()) -> { today: number; editing: number; review: number; published: number }`，按更新日期与文章生命周期状态汇总数量。
- `[demo-articles.json:demo-1..demo-4]` — 包含 4 条演示 `Article` 记录的静态 JSON 数组，包含 `source` 原始素材字段与顶层编辑草稿字段。

## Invariants

- `[model.ts:summarizeArticles]` — `today` 通过 `new Date(a.updatedAt).toDateString() === now.toDateString()` 按本地日期字符串判定；`editing` 合并统计 `imported` 与 `draft` 状态；`review` 与 `published` 分别精确匹配对应状态。
- `[demo-articles.json:isDemo]` — 全部 4 条演示文章均显式标记 `isDemo: true`，覆盖 `draft`、`review`、`imported`、`published` 四种状态，且原始素材（`source`）与草稿（`title`/`content`）字段分离存储，避免草稿覆盖原文。

## Side Effects

- `[model.ts:summarizeArticles]` — 无外部 I/O 副作用；仅在调用方省略 `now` 参数时默认执行 `new Date()` 读取系统当前时间。

## Verification

- `npm test`
- `npm run lint`
- `npm run build`
