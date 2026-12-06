import { imagesIpc } from "@/services/tauri/images";
import { onClientInvalidated, ServiceError } from "@/services/tauri/client";
import {
  IMAGE_MIMES,
  MAX_IMAGE_SIZE,
  imageFileName,
  imagePresetSchema,
  type ImageProcessOptions,
  type ImageProcessorPreset,
  type ImageProcessorResult,
} from "./model";

const active = new Map<string, AbortController>();
let cachedSources = new WeakMap<Blob, string>();
let imageTokens = new WeakMap<Blob, number>();
const aborted = () => new ServiceError("IMAGE_CANCELLED", "图片处理已取消");
function imageToken(image: Blob): number {
  return imageTokens.get(image) ?? 0;
}
function retainOrReleaseSource(
  image: Blob,
  startToken: number,
  signal: AbortSignal,
  sourceId: string | undefined,
) {
  if (!sourceId) return;
  // 若请求在途期间已被取消、换图或卸载释放，立即通知 Rust 回收刚写入的缓存。
  if (signal.aborted || imageToken(image) !== startToken) {
    void imagesIpc.release?.(sourceId).catch(() => undefined);
    return;
  }
  cachedSources.set(image, sourceId);
}
onClientInvalidated(() => {
  cachedSources = new WeakMap<Blob, string>();
  imageTokens = new WeakMap<Blob, number>();
  for (const controller of active.values()) controller.abort();
  void imagesIpc.release?.(null).catch(() => undefined);
});

async function readBytes(
  image: Blob,
  signal: AbortSignal,
): Promise<Uint8Array> {
  if (!image.size || image.size > MAX_IMAGE_SIZE)
    throw new Error("请选择不超过 20 MiB 的静态 JPG、PNG 或 WebP 图片");
  if (signal.aborted) throw aborted();
  const buffer = await image.arrayBuffer();
  if (signal.aborted) throw aborted();
  return new Uint8Array(buffer);
}

async function operation<T>(
  signal: AbortSignal | undefined,
  run: (id: string, signal: AbortSignal) => Promise<T>,
): Promise<T> {
  const id = crypto.randomUUID();
  const controller = new AbortController();
  const stop = () => controller.abort();
  const cancelNative = () => {
    void imagesIpc.cancel(id).catch(() => undefined);
  };
  signal?.addEventListener("abort", stop, { once: true });
  controller.signal.addEventListener("abort", cancelNative, { once: true });
  active.set(id, controller);
  try {
    if (signal?.aborted) controller.abort();
    if (controller.signal.aborted) throw aborted();
    const result = await run(id, controller.signal);
    if (controller.signal.aborted) throw aborted();
    return result;
  } finally {
    active.delete(id);
    signal?.removeEventListener("abort", stop);
    controller.signal.removeEventListener("abort", cancelNative);
  }
}

function optionsWithPreset(
  options: ImageProcessOptions,
  preset: ImageProcessorPreset,
) {
  const locked = imagePresetSchema.parse(preset);
  if (
    (locked.format && options.format !== locked.format) ||
    (locked.maxBytes !== undefined && options.maxBytes !== locked.maxBytes) ||
    (locked.size &&
      (options.size?.width !== locked.size.width ||
        options.size?.height !== locked.size.height))
  ) {
    throw new Error("处理参数与预设不一致，请重置后重试");
  }
  return options;
}

export const imageService = {
  inspect: (image: Blob, signal?: AbortSignal) => {
    const startToken = imageToken(image);
    return operation(signal, async (id, current) => {
      const bytes = await readBytes(image, current);
      const inspection = await imagesIpc.inspect(id, bytes, image.type);
      retainOrReleaseSource(image, startToken, current, inspection.sourceId);
      return inspection;
    });
  },
  release: (image?: Blob | null) => {
    if (!image) {
      cachedSources = new WeakMap<Blob, string>();
      imageTokens = new WeakMap<Blob, number>();
      void imagesIpc.release?.(null).catch(() => undefined);
      return;
    }
    imageTokens.set(image, imageToken(image) + 1);
    const sourceId = cachedSources.get(image);
    if (!sourceId) return;
    cachedSources.delete(image);
    void imagesIpc.release?.(sourceId).catch(() => undefined);
  },
  process: (
    image: Blob,
    options: ImageProcessOptions,
    preset: ImageProcessorPreset = {},
    signal?: AbortSignal,
  ) => {
    optionsWithPreset(options, preset);
    const startToken = imageToken(image);
    return operation(signal, async (id, current) => {
      const sourceId = cachedSources.get(image);
      let output;
      if (sourceId) {
        try {
          output = await imagesIpc.process({
            ...options,
            jobId: id,
            sourceId,
          });
        } catch (reason) {
          if (
            reason instanceof ServiceError &&
            reason.code === "IMAGE_CACHE_MISS"
          ) {
            cachedSources.delete(image);
            const bytes = await readBytes(image, current);
            output = await imagesIpc.process(
              { ...options, jobId: id, mimeType: image.type },
              bytes,
            );
          } else {
            throw reason;
          }
        }
      } else {
        const bytes = await readBytes(image, current);
        output = await imagesIpc.process(
          { ...options, jobId: id, mimeType: image.type },
          bytes,
        );
      }
      // 缓存失效重传解码后，Rust 会返回新 sourceId；在此回填供后续调参复用。
      retainOrReleaseSource(image, startToken, current, output.sourceId);
      const blob = new Blob([output.dataBytes], { type: output.mimeType });
      if (
        output.mimeType !== IMAGE_MIMES[options.format] ||
        output.format !== options.format ||
        blob.size !== output.byteSize ||
        (options.maxBytes !== undefined && blob.size > options.maxBytes) ||
        (options.size &&
          (output.width !== options.size.width ||
            output.height !== options.size.height))
      ) {
        throw new Error("处理结果不符合尺寸、格式或体积要求");
      }
      const result: ImageProcessorResult = {
        file: new File([blob], imageFileName(image, output.format), {
          type: output.mimeType,
        }),
        width: output.width,
        height: output.height,
        format: output.format,
        byteSize: blob.size,
      };
      return { result, quality: output.quality, lossy: output.lossy };
    });
  },
  export: (result: ImageProcessorResult, signal?: AbortSignal) =>
    operation(signal, async (id, current) => {
      const bytes = await readBytes(result.file, current);
      return imagesIpc.export(
        id,
        bytes,
        result.file.type,
        result.format,
        result.file.name,
      );
    }),
};
