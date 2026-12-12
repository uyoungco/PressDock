# imaging

## Overview

实现本地图片处理子系统（原图与处理结果均不落盘持久化），包含二进制帧/JSON 延迟载荷编解码、静态 JPG/PNG/WebP 安全解码与 ICC→sRGB 色彩转换、预乘 Alpha Lanczos3 缩放、PNG 无损优化与 256 色调色板量化、JPEG/WebP 体积上限二分质量压缩、按登录代际隔离的内存原图缓存、单并发许可与可早取消任务调度，以及不覆盖原文件的新文件安全导出。

## Interface

- `[mod.rs:MAX_BYTES]` / `[mod.rs:MAX_PIXELS]` / `[mod.rs:MAX_SIDE]` / `[mod.rs:Result]`：输入与尺寸硬上限常量（20 MiB、24_000_000 像素、单边 16_384 像素）与结果类型别名。
- `[mod.rs:encode_frame]` / `[mod.rs:decode_frame]`：二进制帧编解码，格式为 `[4B 大端 meta_len][meta_json][payload]`。
- `[mod.rs:DeferredPayload]` / `[mod.rs:RawImageRequest]` / `[mod.rs:decode_frame_request]` / `[mod.rs:decode_json_meta]` / `[mod.rs:decode_parts_blocking]`：延迟解码请求抽象，支持二进制切片、Android postMessage `{meta, dataBase64}` 对象与降级 JSON 字节数组，并在获取并发许可后执行拷贝与解码。
- `[mod.rs:ImageError]` / `[mod.rs:invalid]` / `[mod.rs:cache_miss]` / `[mod.rs:cancelled]` / `[mod.rs:check]`：结构化图片错误（错误码 `IMAGE_INVALID`、`IMAGE_CACHE_MISS`、`IMAGE_CANCELLED`；另有 `[codec.rs:encode]` 产出的 `IMAGE_TOO_LARGE`）与原子取消检查。
- `[mod.rs:Format]`：格式枚举 `Jpeg | Png | Webp`，提供 `mime`、`extension`、`image_format`。
- `[mod.rs:Size]` / `[mod.rs:Crop]` / `[mod.rs:InspectMeta]` / `[mod.rs:ProcessMeta]` / `[mod.rs:ExportMeta]` / `[mod.rs:InspectionMeta]` / `[mod.rs:OutputMeta]`：参数校验类型与 IPC 元数据 DTO（另有 `#[cfg(any(test, feature = "android-demo"))]` 的 `[mod.rs:Input]`）。
- `[mod.rs:ImageJobs]` / `[mod.rs:JobGuard]` / `[mod.rs:JobCancel]`：任务生命周期管理器，公开 `begin`、`cancel`、`permit`、`run_with_permit` 及内存原图缓存操作 `cache_source`、`get_source`、`release_source`、`clear_sources`。
- `[mod.rs:validate_input_bytes]` / `[mod.rs:inspect_bytes]` / `[mod.rs:process_bytes]` / `[mod.rs:validate_export_bytes]` / `[mod.rs:write_new]`：核心业务流水线函数，覆盖输入校验、检视与预览图生成、裁剪缩放与体积压缩、导出复验与独占新建写盘。
- `[codec.rs:identify]` / `[codec.rs:decode]` / `[codec.rs:resize]` / `[codec.rs:png_bytes]` / `[codec.rs:palette_png]` / `[codec.rs:webp_preview_bytes]` / `[codec.rs:encode]`：私有编解码子模块接口，实现魔数识别、安全解码与 ICC 转换、预乘缩放、PNG/WebP/JPEG 编码及体积收敛。

## Invariants

- `[mod.rs:MAX_BYTES]` / `[mod.rs:MAX_FRAME_META_BYTES]` / `[mod.rs:decode_frame]` / `[mod.rs:decode_json_meta]`：二进制帧元数据长度必须在 `1..=64 KiB` 且载荷不超过 20 MiB；JSON 对象形态仅允许 `meta` 与 `dataBase64` 字段，所有输入元数据结构均启用 `#[serde(deny_unknown_fields)]`。
- `[mod.rs:Size::validate]` / `[codec.rs:decode]`：宽高必须为正整数，单边不超过 `MAX_SIDE`（16_384），总像素不超过 `MAX_PIXELS`（24_000_000）；解码器硬限内存分配上限 `max_alloc = 256 MiB`。
- `[codec.rs:identify]` / `[codec.rs:decode]` / `[codec.rs:jpeg_has_four_components]` / `[mod.rs:validate_input_bytes]`：仅接受静态 JPG、PNG、WebP，显式拒绝 APNG、动画 WebP 与 4 通道 CMYK/YCCK JPEG；非空 `mime_type` 必须与魔数识别结果一致。
- `[codec.rs:decode]`：解码先应用 EXIF 方向，再使用 `lcms2` 以 `Intent::RelativeColorimetric` 将嵌入的 RGB/Gray ICC 配置文件转换至 sRGB；损坏或非 RGB/Gray 的 ICC 直接报错，禁止按 sRGB 误解释。
- `[codec.rs:resize]`：缩放前按 Alpha 预乘 RGB，使用 `Lanczos3` 缩放后再反预乘，防止透明像素隐藏色渗边；目标尺寸与原尺寸一致时直接跳过。
- `[codec.rs:palette_png]` / `[codec.rs:PaletteColorSpace]` / `[codec.rs:encode]`：PNG 先经 `oxipng`（preset 2，超时 5s，仅变小时采用）无损优化；超限时尝试 256 色 KMeans 量化（采样约 65536 像素并修正 `exoquant` 反伽马与 Alpha 权重顺序），须同时满足黑/白双背景质量门限（单通道偏差 `<= 16.0`、Alpha 差 `<= 2`、RMSE `<= 3.0`、通道均值偏差 `<= 0.75`），否则返回 `IMAGE_TOO_LARGE`。
- `[mod.rs:process_bytes]` / `[codec.rs:encode]`：`quality` 须在 `60..=100`，`max_bytes` 若指定须在 `1..=MAX_BYTES`；JPEG 编码前先将 RGBA 合成至白色背景；JPEG/WebP 超限时先试质量 `60`，满足则在 `61..=quality-1` 二分搜索最高可用质量；输出字节须重新解析并校验尺寸与格式一致。
- `[mod.rs:Crop::pixels]`：裁剪坐标须为有限浮点数，满足 `x >= 0`、`y >= 0`、`width > 0`、`height > 0`、`x + width <= 1.000001`、`y + height <= 1.000001`，映射后宽高至少各 1 像素。
- `[mod.rs:SourceCache]` / `[mod.rs:MAX_CACHED_SOURCES]`：已解码原图仅存于进程内存并按登录代际 `generation: u64` 隔离，代际变更即清空，FIFO 最多保留 2 张；未命中且无原始字节时返回 `IMAGE_CACHE_MISS`。
- `[mod.rs:JobRegistry]` / `[mod.rs:MAX_EARLY_CANCELS]` / `[mod.rs:ImageJobs]` / `[mod.rs:JobGuard]`：`job_id` 须为合法 UUID；活跃任务上限 8 个且禁止同 ID 重复登记；提前取消墓碑 FIFO 上限 128 条；重计算经 `Semaphore(1)` 串行化，`permit` 通过 `biased` `tokio::select!` 优先响应取消；`JobGuard::drop` 保证触发取消并移除登记；编解码/拷贝/缩放/量化循环周期性调用 `check(cancel)`。
- `[mod.rs:write_new]` / `[mod.rs:validate_export_bytes]`：导出使用 `OpenOptions::create_new(true)` 绝不覆盖已有文件；写盘、`sync_all` 失败或写后检测到取消立即删除新建文件；导出字节须通过 MIME/格式一致性及完整解码复验。

## Side Effects

- `[mod.rs:write_new]`：执行本地文件系统 I/O——独占创建目标文件、写入全部字节并调用 `sync_all()`；失败或取消时调用 `std::fs::remove_file` 清理未完成文件。
- `[mod.rs:ImageJobs::run_with_permit]` / `[mod.rs:decode_parts_blocking]`：向 `tauri::async_runtime::spawn_blocking` 派发阻塞计算任务，或在多线程 Tokio 运行时中调用 `tokio::task::block_in_place` 执行大载荷拷贝与 Base64 解码。
- `[mod.rs:ImageJobs]` / `[mod.rs:JobGuard::drop]` / `[mod.rs:JobCancel::trigger]`：读写进程内 `Mutex<JobRegistry>` 与 `Mutex<SourceCache>`、获取/释放 `Semaphore(1)` 许可，并通过 `AtomicBool` 与 `tokio::sync::Notify::notify_waiters` 广播取消信号。
- `[mod.rs:SourceCache::put]`：调用 `uuid::Uuid::new_v4()` 生成内存缓存 `source_id`，在内存中缓存或淘汰最多 2 份 `Arc<image::DynamicImage>`。
- `[codec.rs:optimize]`：调用 `oxipng::optimize_from_memory`（含 5 秒内部超时）执行 CPU 密集型内存 PNG 优化。

## Verification

在 `src-tauri` 目录下执行：

```bash
cargo test --locked
```
