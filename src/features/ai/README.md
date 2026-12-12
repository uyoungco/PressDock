# AI (`src/features/ai`)

## Overview

本模块提供 PressDock 的 AI 配置管理与业务能力，涵盖模型提供商与模型目录管理、提示词模板管理（标题优化、文章分页、正文整理）、AI 标题优化弹窗以及语义分页边界校验。内部遵循「契约定义 → 业务服务（类型化 IPC）→ 状态 Hook → 多端自适应 UI」的分层结构，统一适配桌面标准、桌面紧凑弹窗与 Android 移动端编辑流程。

## Interface

- `[contracts.ts:providerSchema]`、`[contracts.ts:saveProviderSchema]`、`[contracts.ts:modelSchema]`、`[contracts.ts:templateSchema]`、`[contracts.ts:settingsSchema]`、`[contracts.ts:suggestionRequestSchema]`、`[contracts.ts:suggestionResultSchema]`、`[contracts.ts:paginationRequestSchema]`、`[contracts.ts:semanticPaginationSchema]`、`[contracts.ts:paginationResultSchema]`：Zod 校验契约与默认值（含 `protocolSchema`、`compatibilitySchema`、`defaultCompatibility`、`countSchema`、`lengthSchema`、`paginationOptionsSchema`、`defaultPaginationOptions`、`paginationBlockSchema`、`emptySettings`）。
- `[contracts.ts:templateVariables]`、`[contracts.ts:paginationVariables]`、`[contracts.ts:validateVariables]`：提示词模板变量白名单与按用途校验函数。
- `[contracts.ts:AiSettings]`：导出全套 AI 配置与请求/响应类型（`AiProviderConfig`、`SaveProviderRequest`、`AiModelConfig`、`PromptTemplate`、`AiSettings`、`TitleSuggestionRequest`、`TitleSuggestionResult`、`PaginationBlock`、`PaginationOptions`、`SemanticPagination`、`PaginationRequest`）。
- `[service.ts:aiService]`：AI 业务服务对象，提供 `paginate`、`load`、`saveProvider`、`saveModel`、`saveTemplate`、`remove`、`clearSecret`、`listModels`、`testModel`、`suggest`。
- `[pagination.ts:validateSemanticPagination]`、`[pagination.ts:validatePaginationBoundaries]`、`[pagination.ts:trackQuote]`：语义分页结果校验、分页点位置严格递增校验与开闭引号栈跟踪函数。
- `[fields.tsx:AiField]`、`[fields.tsx:AiChoice]`：通用受控表单字段与弹窗内安全挂载的下拉选择控件。
- `[use-settings.ts:aiErrorMessage]`、`[use-settings.ts:useAiSettings]`：错误消息格式化函数与 AI 设置加载、同步重载、防重入写入执行 Hook（返回 `{ settings, loading, busy, synchronizing, error, refresh, run }`）。
- `[useModelSettingsDrafts.ts:useModelSettingsDrafts]`：协调桌面端、紧凑端与移动端提供商/模型草稿缓存、基线快照与增删改流程的 Hook。
- `[ModelSettings.tsx:ModelSettings]`、`[ProviderForm.tsx:ProviderForm]`、`[ModelCatalog.tsx:ModelCatalog]`、`[ModelForm.tsx:ModelForm]`：AI 提供商与模型管理主视图、提供商表单（`id="settings-provider-form"`）、已保存提供商的模型目录卡片及模型配置表单（`id="settings-model-form"`）。
- `[TemplateSettings.tsx:TemplateSettings]`：三类用途（`title` / `pagination` / `bodyOrganization`）提示词模板的浏览、新建、复制、变量插入、保存与删除管理视图。
- `[TitleOptimizer.tsx:TitleOptimizer]`：AI 标题优化入口按钮与内部弹窗，接收 `{ title, content, disabled?, onAdopt, titleInputId }`，按快照生成候选标题并支持单向采用。

## Invariants

- `[contracts.ts:saveProviderSchema]`：提供商 `id` 须匹配 `/^[a-z][a-z0-9-]{0,63}$/`；`baseUrl` ≤ 2048 字符，须为合法 HTTPS URL（仅 `localhost`/`127.0.0.1`/`[::1]` 允许 HTTP）且不含认证信息、查询参数或片段；非空 `apiKey` 去空白后非空、UTF-8 ≤ 8192 字节且不含 Unicode 控制字符 `\p{Cc}`。
- `[contracts.ts:modelSchema]`：`contextWindow` 与 `maxOutputTokens` 为 `1..4294967295` 整数或 `null`，两者均非空时须满足 `maxOutputTokens <= contextWindow`；`reasoningEffort` 仅允许 `"low" | "medium" | "high" | null`。
- `[contracts.ts:validateVariables]`、`[contracts.ts:templateSchema]`：`title` 模板仅允许 `templateVariables`（`title`/`content`/`count`/`max_length`/`requirements`），其余用途仅允许 `paginationVariables`（`title`/`blocks`），禁止未知变量与未闭合 `{{`；`pagination` 模板必填 `paginationOptions`（`1 <= minChars <= targetChars <= maxChars <= 10000`），`bodyOrganization` 模板禁止 `paginationOptions`，`userPrompt` 去空白不可为空。
- `[contracts.ts:paginationRequestSchema]`、`[pagination.ts:validateSemanticPagination]`、`[pagination.ts:validatePaginationBoundaries]`：标题建议要求标题或正文至少一项非空且正文 ≤ 4 MB；分页请求要求 1–10000 个块（ID 匹配 `/^B[1-9]\d*$/`）且序列化 ≤ 4 MB；语义分页 `bind_after` 与 `prefer_after` 须各自严格递增且互不冲突，分页边界须严格递增且不得落在最后一块，前端不维护第二套页长算法。
- `[service.ts:aiService]`：可取消任务使用独立 UUID `jobId`，中止后统一抛出 `ServiceError("AI_CANCELLED", "AI 请求已取消")`；`paginate` 与 `suggest` 校验返回的 `jobId`/`templateId`/`modelConfigId` 一致性，`suggest` 额外校验候选标题 Unicode 码点长度不超过 `maxLength`；所有配置写入与删除均须经 `guardSettingsWrite` 同步写锁保护。
- `[use-settings.ts:useAiSettings]`、`[useModelSettingsDrafts.ts:useModelSettingsDrafts]`：`run` 受本地互斥锁与 `settingsActivity.synchronizing` 双重门控，失败保留表单草稿；条目级草稿首次编辑时记录基线并在保存时透传，`saveProvider` 携带 `createOnly: !existing` 且密钥仅存内存；远端同步触发 `onReload` 时清空本地草稿与基线并重对齐选中项。
- `[ModelSettings.tsx:ModelSettings]`、`[ProviderForm.tsx:ProviderForm]`、`[ModelCatalog.tsx:ModelCatalog]`、`[ModelForm.tsx:ModelForm]`：仅存在已持久化 `savedProvider` 时才允许管理模型目录；已存在提供商禁止修改 `id`；`maxTokensField` 与 `systemRole` 仅在 `protocol === "chatCompletions"` 时显示；移动端或紧凑模式下表单隐藏内置提交栏，由 `SettingsEditorDialog` 或 `MobileEditor` 代理提交；删除弹窗在 `busy` 期间禁止关闭。
- `[TemplateSettings.tsx:TemplateSettings]`、`[TemplateSettings.tsx:blank]`：保存前必经 `templateSchema.parse` 并透传基线；复制模板必生成新 UUID、名称追加“（副本）”且强制 `isDefault = false`；新建 `bodyOrganization` 模板自动注入 `docs/ai-body-organization/prompts/v6.txt?raw` 系统提示词；移动端/紧凑模式未保存草稿以独立列表项呈现，删除弹窗在 `busy` 时不可关闭。
- `[TitleOptimizer.tsx:TitleOptimizer]`、`[TitleOptimizer.tsx:TitleDialog]`：点击时冻结 `{ title, content }` 快照，外部标题/正文变化或 `disabled` 置真时立即中止在途请求并禁止生成与采用；生成前校验 `countSchema`/`lengthSchema` 及模型绑定，以 `AbortController` + 自增 `sequence` 保证仅最新有效响应落盘；桌面端在默认模板已绑定模型时自动首次生成，Android 端需手动点击生成；采用候选仅回调 `onAdopt` 而不自动保存。

## Side Effects

- `[service.ts:active]`、`[service.ts:operation]`：模块级维护 `active: Map<string, AbortController>` 并订阅 `onClientInvalidated`，客户端失效时批量中止在途 AI 请求；请求中止时异步调用 `aiIpc.cancel(id)`，所有后端调用均经 `aiIpc` 发起 Tauri IPC。
- `[pagination.ts:trackQuote]`：原地 `push`/`pop` 修改调用方传入的引号栈数组 `stack`。
- `[fields.tsx:AiChoice]`：展开下拉菜单时查询最近 `[data-slot="dialog-content"]` 祖先节点并更新 `portalContainer`。
- `[use-settings.ts:useAiSettings]`：订阅 `useSettingsActivity` 同步 revision，在 `active`/`revision` 变化时拉取 `aiService.load()`，卸载时中止请求，操作成功后通过 `sonner` 弹出 `toast.success`。
- `[useModelSettingsDrafts.ts:useModelSettingsDrafts]`、`[TemplateSettings.tsx:TemplateSettings]`：通过 `useSettingsDraft` 向全局设置框架同步未保存脏标记与忙状态，触发移动端导航回调（`openEditor`/`closeEditor`/`selectProvider`/`changePurpose`），调用 `crypto.randomUUID()` 生成新实体 ID，并执行提供商/模型/模板的 IPC 持久化与删除。
- `[ModelSettings.tsx:ModelSettings]`、`[ModelCatalog.tsx:ModelCatalog]`：触发 `aiService.clearSecret`、`aiService.listModels`、`aiService.testModel` 异步 IPC 请求，并在 Android 平台为删除确认弹窗设置 `data-import-dialog="model-delete"`。
- `[TemplateSettings.tsx:insert]`：插入变量后通过 `requestAnimationFrame` 聚焦目标 `<textarea>` 并调用 `setSelectionRange` 定位光标；Android 删除弹窗设置 `data-import-dialog="template-delete"`。
- `[TitleOptimizer.tsx:TitleOptimizer]`、`[TitleOptimizer.tsx:TitleDialog]`：挂载时加载 `aiService.load()`，生成时调用 `aiService.suggest(payload, signal)` 并管理 `AbortController`；未配置时通过 `useNavigate()` 跳转设置页；开关弹窗时通过 `focusOverlayContent`、`requestAnimationFrame`、`document.getElementById(titleInputId)` 管理焦点，采用时触发外部 `onAdopt` 回调。

## Verification

- `npm test`
- `npm run lint`
- `npm run build`
