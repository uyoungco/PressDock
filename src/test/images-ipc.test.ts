import { beforeEach, describe, expect, it, vi } from "vitest";
import { invoke } from "@tauri-apps/api/core";
import { cmsIpc } from "@/services/tauri/cms";
import { imagesIpc, packBinaryFrame } from "@/services/tauri/images";

let androidMode = false;
vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn(),
  isTauri: () => true,
}));
vi.mock("@/lib/platform", () => ({
  isAndroid: () => androidMode,
}));

describe("imagesIpc 桌面二进制与 Android JSON 双通道", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    androidMode = false;
  });

  it("桌面端发送二进制帧 Uint8Array 并直接解析 ArrayBuffer 响应", async () => {
    const responseFrame = packBinaryFrame(
      {
        width: 800,
        height: 600,
        format: "png",
        byteSize: 4,
        previewMimeType: "image/webp",
        sourceId: "11111111-1111-4111-8111-111111111111",
      },
      new Uint8Array([9, 8, 7]),
    );
    vi.mocked(invoke).mockResolvedValueOnce(responseFrame.buffer);

    const jobId = "22222222-2222-4222-8222-222222222222";
    const result = await imagesIpc.inspect(
      jobId,
      new Uint8Array([1, 2, 3, 4]),
      "image/png",
    );

    const [cmd, payload] = vi.mocked(invoke).mock.calls[0]!;
    expect(cmd).toBe("image_inspect");
    expect(payload).toBeInstanceOf(Uint8Array);
    expect(result.width).toBe(800);
    expect(result.previewMimeType).toBe("image/webp");
    expect(Array.from(result.previewBytes ?? [])).toEqual([9, 8, 7]);
  });

  it("Android 端发送紧凑 JSON（避免 Uint8Array 数组膨胀）并兼容降级字节数组响应", async () => {
    androidMode = true;
    const responseFrame = packBinaryFrame(
      {
        width: 400,
        height: 300,
        format: "jpeg",
        mimeType: "image/jpeg",
        byteSize: 2,
        quality: 85,
        lossy: true,
      },
      new Uint8Array([5, 6]),
    );
    // 模拟 customProtocolIpcBlocked 降级返回 number[]
    vi.mocked(invoke).mockResolvedValueOnce(Array.from(responseFrame));

    const jobId = "33333333-3333-4333-8333-333333333333";
    const output = await imagesIpc.process(
      {
        jobId,
        mimeType: "image/png",
        crop: { x: 0, y: 0, width: 1, height: 1 },
        format: "jpeg",
        quality: 90,
      },
      new Uint8Array([65, 66, 67]),
    );

    const [cmd, payload] = vi.mocked(invoke).mock.calls[0]!;
    expect(cmd).toBe("image_process");
    expect(payload).toEqual({
      meta: {
        jobId,
        mimeType: "image/png",
        crop: { x: 0, y: 0, width: 1, height: 1 },
        format: "jpeg",
        quality: 90,
      },
      dataBase64: "QUJD",
    });
    expect(Array.from(output.dataBytes)).toEqual([5, 6]);
  });

  it("Android 端命中 sourceId 缓存时省略 dataBase64 零负载发送", async () => {
    androidMode = true;
    const responseFrame = packBinaryFrame(
      {
        width: 400,
        height: 300,
        format: "jpeg",
        mimeType: "image/jpeg",
        byteSize: 2,
        quality: 85,
        lossy: true,
      },
      new Uint8Array([5, 6]),
    );
    vi.mocked(invoke).mockResolvedValueOnce(responseFrame.buffer);

    const jobId = "44444444-4444-4444-8444-444444444444";
    const sourceId = "55555555-5555-4555-8555-555555555555";
    await imagesIpc.process({
      jobId,
      sourceId,
      crop: { x: 0, y: 0, width: 1, height: 1 },
      format: "jpeg",
      quality: 90,
    });

    const [, payload] = vi.mocked(invoke).mock.calls[0]!;
    expect(payload).toEqual({
      meta: {
        jobId,
        sourceId,
        crop: { x: 0, y: 0, width: 1, height: 1 },
        format: "jpeg",
        quality: 90,
      },
    });
  });

  it("二进制预览返回空载荷时报错，避免前端渲染空白图片", async () => {
    const emptyPreviewFrame = packBinaryFrame({
      width: 800,
      height: 600,
      format: "png",
      byteSize: 4,
      previewMimeType: "image/webp",
    });
    vi.mocked(invoke).mockResolvedValueOnce(emptyPreviewFrame.buffer);

    const jobId = "66666666-6666-4666-8666-666666666666";
    await expect(
      imagesIpc.inspect(jobId, new Uint8Array([1, 2, 3, 4]), "image/png"),
    ).rejects.toMatchObject({ code: "IPC_ERROR" });
  });

  it("CMS 列表图使用二进制帧传输，拒绝空载荷或长度不匹配", async () => {
    const validFrame = packBinaryFrame(
      { mimeType: "image/png", byteSize: 3 },
      new Uint8Array([1, 2, 3]),
    );
    vi.mocked(invoke).mockResolvedValueOnce(validFrame.buffer);

    const loaded = await cmsIpc.image("https://img.example/a.png");
    expect(invoke).toHaveBeenCalledWith("cms_load_promote_image", {
      url: "https://img.example/a.png",
    });
    expect(loaded.mimeType).toBe("image/png");
    expect(loaded.byteSize).toBe(3);
    expect(Array.from(loaded.bytes)).toEqual([1, 2, 3]);

    const mismatchedFrame = packBinaryFrame(
      { mimeType: "image/png", byteSize: 5 },
      new Uint8Array([1, 2, 3]),
    );
    vi.mocked(invoke).mockResolvedValueOnce(mismatchedFrame.buffer);
    await expect(
      cmsIpc.image("https://img.example/b.png"),
    ).rejects.toMatchObject({ code: "IPC_ERROR" });
  });
});
