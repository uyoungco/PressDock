# cms

## Overview

`src/services/cms` 定义前端本地文章导入、查询与发布的 `CmsAdapter` 适配器接口，并在模块初始化时依据是否运行于 Tauri 容器在本地仓储（`LocalArticleRepository`）与内存演示适配器（`MockCmsAdapter`）之间自动切换。

## Interface

- `CmsAdapter` 接口：声明 `importArticle(url: string): Promise<Article>`、`getArticles(): Promise<Article[]>`、`publishArticle(id: string): Promise<void>` `[adapter.ts:CmsAdapter]`。
- `articleService` 单例：根据 `isDesktop()` 在模块加载时导出 `LocalArticleRepository` 或 `MockCmsAdapter` 实例 `[index.ts:articleService]`。
- `MockCmsAdapter` 类：实现 `CmsAdapter` 的内存演示适配器，提供 `getArticles()`、`importArticle(input: string)`、`publishArticle(_id: string)` `[mock.ts:MockCmsAdapter]`。

## Invariants

- 适配器实现选择在模块求值时基于 `isDesktop()` 一次性决定：Tauri 运行时绑定 `LocalArticleRepository`，非 Tauri 浏览器环境回退至 `MockCmsAdapter` `[index.ts:articleService]`。
- `MockCmsAdapter` 构造时通过 `z.array(articleSchema).parse(structuredClone(demoData))` 校验并深拷贝演示数据；`getArticles()` 与 `importArticle()` 均返回 `structuredClone` 副本，防止调用方直接污染内部数组 `[mock.ts:MockCmsAdapter]`。
- `MockCmsAdapter.importArticle` 入参强制经 `importUrlSchema.parse(input)` 校验；生成的演示记录固定设置 `status: "imported"`、`isDemo: true`、`source.id: "source-${id}"` 及固定演示标题与正文，不抓取外部网页，并以 `unshift` 插入列表头部 `[mock.ts:MockCmsAdapter.importArticle]`。
- `MockCmsAdapter.publishArticle` 禁止模拟真实发布成功，始终抛出 `ServiceError("NOT_CONFIGURED", "CMS 发布接口尚未接入，未执行发布")` `[mock.ts:MockCmsAdapter.publishArticle]`。

## Side Effects

- 模块加载时执行 `isDesktop()` 运行环境检测并实例化对应适配器 `[index.ts:articleService]`。
- `MockCmsAdapter.importArticle` 调用 `crypto.randomUUID()`、`new Date().toISOString()`，并就地更新实例内存数组 `this.articles` `[mock.ts:MockCmsAdapter.importArticle]`。

## Verification

```bash
npm test
npm run lint
npm run build
```
