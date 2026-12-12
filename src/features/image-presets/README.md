# Image Presets (`src/features/image-presets`)

## Overview

本模块实现按「渠道 + 子渠道」维度管理的素材图片处理预设（覆盖 `titlePic` 与 `titlePic2` 两个字段），包含预设模型与校验契约、受设置同步写锁保护的业务服务、上传前严格一致性门禁，以及适配桌面常规、桌面紧凑与 Android 移动布局的配置管理界面。

## Interface

- `[model.ts:imageFields]`、`[model.ts:MaterialImageField]`、`[model.ts:imageFieldLabels]`：导出素材图片字段枚举元组 `["titlePic", "titlePic2"] as const`、联合类型及展示标签映射。
- `[model.ts:channelImagePresetsSchema]`、`[model.ts:ChannelImagePresets]`：导出子渠道图片预设的 Zod Schema（非空去空白 `channel`/`subChannel` 及复用 `imagePresetSchema` 的 `titlePic`/`titlePic2`）及对应 TypeScript 类型。
- `[model.ts:emptyPresets]`、`[model.ts:hasPreset]`：导出空配置工厂函数 `(channel, subChannel) => ChannelImagePresets` 与有效预设判定函数 `(preset: ImageProcessorPreset) => boolean`。
- `[service.ts:imagePresetsService]`：导出图片预设业务服务对象，包含：
  - `list()`：通过 `imagePresetsIpc.list()` 查询全部已保存子渠道预设。
  - `save(request: ChannelImagePresets, baseline?: ChannelImagePresets)`：经 `guardSettingsWrite` 保护并校验后通过 `imagePresetsIpc.save` 持久化配置。
  - `resolve(channel, subChannel, field)`：从全量列表中按渠道、子渠道与字段精确解析预设，未命中返回 `{}`。
  - `upload(result: ImageProcessorResult, preset: ImageProcessorPreset)`：核验图片处理结果完全符合预设约束后调用 `channelService.upload(result.file)`。
- `[ImagePresetSettings.tsx:ImagePresetSettings]`：导出子渠道图片预设管理组件，支持选择渠道/子渠道、从其他已保存子渠道复制预设、分别编辑或清空 `titlePic`/`titlePic2` 宽高、体积上限与输出格式并保存。

## Invariants

- `[model.ts:channelImagePresetsSchema]`、`[model.ts:hasPreset]`：`channel` 与 `subChannel` 去空白后必非空；仅当 `size`、`maxBytes`、`format` 均为 `undefined` 时视作无有效预设。
- `[service.ts:imagePresetsService.save]`：保存前必须通过 `channelImagePresetsSchema.parse(request)` 校验，并受 `guardSettingsWrite` 设置同步写锁保护，所有读写均经类型化 IPC。
- `[service.ts:imagePresetsService.upload]`：上传前强制执行 `imagePresetSchema.parse(preset)` 与 `imageSizeSchema.parse({ width, height })`，要求 `result.byteSize > 0`、`result.file.size === result.byteSize`、`result.file.type === IMAGE_MIMES[result.format]`，且满足所有已锁定约束（`format`、`maxBytes` 上限、`size` 精确宽高），任一不符即抛出 `Error("处理结果不符合子渠道图片预设，请重新处理")` 阻断上传。
- `[ImagePresetSettings.tsx:fromDraft]`：宽度与高度必须成对填写（单填其一抛错）；`maxKiB` 按 `Math.round(Number(maxKiB) * 1024)` 换算为字节并经 `imagePresetSchema.safeParse` 校验（单边 `1..16384` px、总像素 ≤ 2400 万、体积上限 `> 0` 且 ≤ `20480` KiB）。
- `[ImagePresetSettings.tsx:ImagePresetSettings]`：处于 `loading || saving || !ready || synchronizing` 时禁用表单操作，`savingGate` ref 防止保存重入或保存期间触发复制；仅在某 `(channel, subChannel)` 首次编辑或复制时惰性记录 `baselines.current[key]`，同步 `revision` 变化重载成功后清空 `drafts` 与 `baselines`。
- `[ImagePresetSettings.tsx:ImagePresetSettings]`：`copySources` 仅包含与当前目标不同且至少配置一项有效预设的已保存条目，复制仅覆写表单草稿不自动持久化；渠道/子渠道下拉集合并集包含渠道分组数据与已保存配置，即便渠道分组拉取失败仍可编辑已保存预设；保存后若两字段均清空，该条目从本地 `configs` 列表中移除。

## Side Effects

- `[service.ts:imagePresetsService.list]`、`[service.ts:imagePresetsService.resolve]`：调用 `imagePresetsIpc.list()` 发起 Tauri IPC 读取请求。
- `[service.ts:imagePresetsService.save]`：通过 `guardSettingsWrite` 协调同步锁并通过 `imagePresetsIpc.save` 发起 Tauri IPC 写入请求。
- `[service.ts:imagePresetsService.upload]`：校验通过后调用 `channelService.upload(result.file)` 执行素材上传。
- `[ImagePresetSettings.tsx:ImagePresetSettings]`：在挂载、`retry` 或同步 `revision` 变更时并发调用 `channelService.groups()` 与 `imagePresetsService.list()`（使用局部 `active` 标记防竞态）；通过 `useSettingsDraft("image-presets", dirty, saving || loading)` 上报未保存与忙碌状态（优先同步移动端设置上下文、桌面端回退 `DesktopSettingsContext` 离开拦截，并同步上报全局 `settingsActivity` 参与云同步写锁门禁）；复制或保存成功时调用 `toast.success` 弹出提示，并通过 `mounted` ref 防卸载后更新状态。

## Verification

- `npm test`
- `npm run lint`
- `npm run build`
