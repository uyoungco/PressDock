import { beforeEach, expect, it, vi } from "vitest";
import { imagesIpc } from "@/services/tauri/images";
import {
  invalidateClientRequests,
  ServiceError,
} from "@/services/tauri/client";
import { imageService } from "@/features/images/service";
import {
  imagePresetSchema,
  type ImageOutput,
  type ImageProcessOptions,
} from "@/features/images/model";

vi.mock("@/services/tauri/images", () => ({
  imagesIpc: {
    inspect: vi.fn(),
    process: vi.fn(),
    cancel: vi.fn().mockResolvedValue(null),
    release: vi.fn().mockResolvedValue(null),
    export: vi.fn(),
  },
}));
const image = new File(["original"], "photo.png", { type: "image/png" });
const options: ImageProcessOptions = {
  crop: { x: 0.25, y: 0, width: 0.5, height: 1 },
  size: { width: 750, height: 750 },
  format: "jpeg",
  maxBytes: 5000,
  quality: 90,
};
function output(): ImageOutput {
  return {
    width: 750,
    height: 750,
    format: "jpeg",
    mimeType: "image/jpeg",
    byteSize: 3,
    dataBytes: new Uint8Array([1, 2, 3]),
    quality: 85,
    lossy: true,
  };
}
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(imagesIpc.process).mockResolvedValue(output());
  vi.mocked(imagesIpc.cancel).mockResolvedValue(null);
  vi.mocked(imagesIpc.release).mockResolvedValue(null);
});

it("使用原始二进制字节和规范化裁剪参数，返回真实 File 与精确元信息", async () => {
  const { result, quality } = await imageService.process(image, options, {
    format: "jpeg",
    size: options.size,
    maxBytes: 5000,
  });
  expect(imagesIpc.process).toHaveBeenCalledWith(
    expect.objectContaining({
      ...options,
      mimeType: "image/png",
    }),
    expect.any(Uint8Array),
  );
  expect(
    Array.from(vi.mocked(imagesIpc.process).mock.calls[0]?.[1] ?? []),
  ).toEqual(Array.from(new TextEncoder().encode("original")));
  expect(result.file.name).toBe("photo-processed.jpg");
  expect(result.file.type).toBe("image/jpeg");
  expect(result.file.size).toBe(3);
  expect(result.byteSize).toBe(3);
  expect(quality).toBe(85);
  expect(image.size).toBe(8);
});

it("预设不匹配和非法预设在调用 IPC 前被拒绝", () => {
  for (const preset of [
    { format: "png" as const },
    { size: { width: 280, height: 124 } },
    { maxBytes: 1 },
  ]) {
    expect(() => imageService.process(image, options, preset)).toThrow("预设");
  }
  expect(
    imagePresetSchema.safeParse({ size: { width: 6000, height: 6000 } })
      .success,
  ).toBe(false);
  expect(imagePresetSchema.safeParse({ maxBytes: 0 }).success).toBe(false);
  expect(imagesIpc.process).not.toHaveBeenCalled();
});

it("拒绝体积、尺寸、格式或字节计数不符的结果", async () => {
  for (const mismatch of [
    { width: 749 },
    { byteSize: 100 },
    { format: "png" as const },
    { mimeType: "image/png" as const },
  ]) {
    vi.mocked(imagesIpc.process).mockResolvedValueOnce({
      ...output(),
      ...mismatch,
    });
    await expect(imageService.process(image, options)).rejects.toThrow(
      "不符合",
    );
  }
  await expect(
    imageService.process(image, { ...options, maxBytes: 2 }),
  ).rejects.toThrow("不符合");
});

it("空文件和过大的源文件不进入原生处理", async () => {
  await expect(imageService.process(new Blob(), options)).rejects.toThrow(
    "20 MiB",
  );
  const huge = new Blob(["x"]);
  Object.defineProperty(huge, "size", { value: 20 * 1024 * 1024 + 1 });
  await expect(imageService.process(huge, options)).rejects.toThrow("20 MiB");
  expect(imagesIpc.process).not.toHaveBeenCalled();
});

it("取消或会话失效时取消原生任务、清理缓存并丢弃延迟结果", async () => {
  for (const invalidate of [false, true]) {
    let release!: (value: ImageOutput) => void;
    let started!: () => void;
    const called = new Promise<void>((resolve) => {
      started = resolve;
    });
    vi.mocked(imagesIpc.process).mockImplementationOnce(() => {
      started();
      return new Promise((resolve) => {
        release = resolve;
      });
    });
    const controller = new AbortController();
    const task = imageService.process(image, options, {}, controller.signal);
    await called;
    if (invalidate) invalidateClientRequests();
    else controller.abort();
    release(output());
    await expect(task).rejects.toMatchObject({ code: "IMAGE_CANCELLED" });
  }
  expect(imagesIpc.cancel).toHaveBeenCalledTimes(2);
  expect(imagesIpc.release).toHaveBeenCalledWith(null);
});

it("导出以二进制字节透传取消结果，失败不伪装为保存成功", async () => {
  const { result } = await imageService.process(image, options);
  vi.mocked(imagesIpc.export).mockResolvedValueOnce({
    saved: false,
    fileName: null,
  });
  expect(await imageService.export(result)).toEqual({
    saved: false,
    fileName: null,
  });
  expect(imagesIpc.export).toHaveBeenCalledWith(
    expect.any(String),
    new Uint8Array([1, 2, 3]),
    "image/jpeg",
    "jpeg",
    "photo-processed.jpg",
  );
  vi.mocked(imagesIpc.export).mockRejectedValueOnce(new Error("文件已存在"));
  await expect(imageService.export(result)).rejects.toThrow("文件已存在");
});

it("inspect 返回 sourceId 时 process 复用原生缓存，release 主动释放，缓存失效自动回退二进制重传", async () => {
  const cachedFile = new File(["original"], "cached.png", {
    type: "image/png",
  });
  const sourceId = "11111111-1111-4111-8111-111111111111";
  vi.mocked(imagesIpc.inspect).mockResolvedValueOnce({
    width: 750,
    height: 750,
    format: "png",
    byteSize: 8,
    previewBytes: new Uint8Array([1, 2, 3]),
    previewMimeType: "image/webp",
    sourceId,
  });
  await imageService.inspect(cachedFile);
  await imageService.process(cachedFile, options);
  expect(imagesIpc.process).toHaveBeenLastCalledWith(
    expect.objectContaining({ sourceId }),
  );
  expect(vi.mocked(imagesIpc.process).mock.calls[0]?.[1]).toBeUndefined();

  const refilledSourceId = "22222222-2222-4222-8222-222222222222";
  vi.mocked(imagesIpc.process)
    .mockRejectedValueOnce(
      new ServiceError("IMAGE_CACHE_MISS", "原图缓存已失效"),
    )
    .mockResolvedValueOnce({ ...output(), sourceId: refilledSourceId });
  await imageService.process(cachedFile, options);
  expect(imagesIpc.process).toHaveBeenLastCalledWith(
    expect.objectContaining({ mimeType: "image/png" }),
    expect.any(Uint8Array),
  );
  const calls = vi.mocked(imagesIpc.process).mock.calls;
  const lastCall = calls[calls.length - 1];
  expect(Array.from(lastCall?.[1] ?? [])).toEqual(
    Array.from(new TextEncoder().encode("original")),
  );

  // 重传返回新 sourceId 后已自动回填缓存，再次调参直接复用缓存无需重传字节。
  await imageService.process(cachedFile, { ...options, quality: 80 });
  const afterRefill = vi.mocked(imagesIpc.process).mock.calls[
    vi.mocked(imagesIpc.process).mock.calls.length - 1
  ];
  expect(afterRefill?.[0]).toEqual(
    expect.objectContaining({ sourceId: refilledSourceId, quality: 80 }),
  );
  expect(afterRefill?.[1]).toBeUndefined();

  imageService.release(cachedFile);
  expect(imagesIpc.release).toHaveBeenCalledWith(refilledSourceId);
  // 再次 release 不会重复发送
  imageService.release(cachedFile);
  expect(imagesIpc.release).toHaveBeenCalledTimes(1);
});

it("在途 inspect 尚未返回 sourceId 时调用 release，迟到响应会立即释放对应缓存", async () => {
  const transient = new File(["transient"], "transient.png", {
    type: "image/png",
  });
  const lateSourceId = "33333333-3333-4333-8333-333333333333";
  let resolveInspect!: (value: {
    width: number;
    height: number;
    format: "png";
    byteSize: number;
    previewBytes: Uint8Array<ArrayBuffer>;
    previewMimeType: "image/webp";
    sourceId: string;
  }) => void;
  let started!: () => void;
  const called = new Promise<void>((resolve) => {
    started = resolve;
  });
  vi.mocked(imagesIpc.inspect).mockImplementationOnce(() => {
    started();
    return new Promise((resolve) => {
      resolveInspect = resolve;
    });
  });

  const task = imageService.inspect(transient);
  await called;
  // 模拟关闭处理器/换图时 inspect 还没返回 sourceId
  imageService.release(transient);
  expect(imagesIpc.release).not.toHaveBeenCalled();

  resolveInspect({
    width: 750,
    height: 750,
    format: "png",
    byteSize: 9,
    previewBytes: new Uint8Array([1, 2, 3]),
    previewMimeType: "image/webp",
    sourceId: lateSourceId,
  });
  await task;

  // 迟到响应带回的 sourceId 立刻被通知释放，不会残留内存
  expect(imagesIpc.release).toHaveBeenCalledWith(lateSourceId);
});
