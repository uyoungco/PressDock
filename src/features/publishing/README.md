# publishing

## Overview

定义前端发布任务的领域模型类型，以及演示态发布任务的只读占位数据。

## Interface

- `[model.ts:PublishJob]` — 发布任务接口：`{ id: string; articleId: string; status: "queued" | "running" | "failed" | "completed"; error?: string; isDemo: boolean }`。
- `[model.ts:demoPublishJobs]` — 演示用 `PublishJob[]` 常量（当前包含 `demo-job-1`，关联 `articleId: "demo-2"`）。

## Invariants

- `[model.ts:demoPublishJobs]` — 演示发布任务必须显式标记 `isDemo: true`，状态固定为 `"failed"`，并在 `error` 字段中明确提示 CMS 发布接口尚未接入、未执行发布，不得模拟真实发布成功。

## Side Effects

- None

## Verification

- `npm test`
- `npm run lint`
- `npm run build`
