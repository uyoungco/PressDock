# constants

## Overview

`src/constants` 集中导出 PressDock 前端的静态应用标识（名称与版本号）及本地文章状态的中文展示文案映射。

## Interface

- `APP_NAME`：应用名称常量，值为 `"PressDock"` `[app.ts:APP_NAME]`。
- `APP_VERSION`：前端应用版本号常量，值为 `"0.1.0"` `[app.ts:APP_VERSION]`。
- `STATUS_LABELS`：只读文章状态展示文案映射 `{ imported: "已导入", draft: "草稿", review: "待发布", published: "已发布（演示）", failed: "失败" }` `[app.ts:STATUS_LABELS]`。

## Invariants

- `STATUS_LABELS` 通过 `as const` 固定键集合与字面量类型，且 `published` 状态文案显式保留 `"（演示）"` 演示标识，避免将模拟发布误导为真实发布成功 `[app.ts:STATUS_LABELS]`。

## Side Effects

None `[app.ts:STATUS_LABELS]`

## Verification

```bash
npm test
npm run lint
npm run build
```
