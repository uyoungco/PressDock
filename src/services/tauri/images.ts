import { z } from "zod";
import { isAndroid } from "@/lib/platform";
import {
  invokeBinaryCommand,
  invokeBinaryJsonCommand,
  invokeCommand,
  ServiceError,
} from "./client";
import {
  imageFormatSchema,
  imageInspectionMetaSchema,
  imageOutputMetaSchema,
  imageProcessMetaSchema,
  MAX_IMAGE_SIZE,
  type ImageInspection,
  type ImageOutput,
  type ImageProcessMeta,
} from "@/features/images/model";

const encoder = new TextEncoder();
const decoder = new TextDecoder();
const MAX_FRAME_META_BYTES = 64 * 1024;

function bytesToBase64(bytes: Uint8Array): string {
  const toBase64 = (
    bytes as unknown as {
      toBase64?: () => string;
    }
  ).toBase64;
  if (typeof toBase64 === "function") return toBase64.call(bytes);
  // 分块转换，避免大数组展开调用 String.fromCharCode 触发栈溢出。
  let binary = "";
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(
      ...bytes.subarray(offset, Math.min(offset + chunkSize, bytes.length)),
    );
  }
  return btoa(binary);
}

export function packBinaryFrame(meta: unknown, bytes?: Uint8Array): Uint8Array {
  const metaBytes = encoder.encode(JSON.stringify(meta));
  if (metaBytes.byteLength === 0 || metaBytes.byteLength > MAX_FRAME_META_BYTES)
    throw new ServiceError("IMAGE_INVALID", "图片请求元数据无效");
  const payloadLength = bytes?.byteLength ?? 0;
  if (payloadLength > MAX_IMAGE_SIZE)
    throw new ServiceError("IMAGE_INVALID", "请选择不超过 20 MiB 的图片");
  const frame = new Uint8Array(4 + metaBytes.byteLength + payloadLength);
  new DataView(frame.buffer).setUint32(0, metaBytes.byteLength, false);
  frame.set(metaBytes, 4);
  if (bytes && payloadLength > 0) frame.set(bytes, 4 + metaBytes.byteLength);
  return frame;
}

// 桌面走 Tauri 自定义协议原生二进制请求体；Android 仅支持 postMessage JSON，
// 直接传 Uint8Array 会被 Tauri 序列化为 4 倍体积的整数数组，故使用紧凑 JSON + Base64。
function buildImageRequestPayload(
  meta: unknown,
  bytes?: Uint8Array,
): Uint8Array | Record<string, unknown> {
  if (!isAndroid()) return packBinaryFrame(meta, bytes);
  const payloadLength = bytes?.byteLength ?? 0;
  if (payloadLength > MAX_IMAGE_SIZE)
    throw new ServiceError("IMAGE_INVALID", "请选择不超过 20 MiB 的图片");
  return payloadLength > 0 && bytes
    ? { meta, dataBase64: bytesToBase64(bytes) }
    : { meta };
}

export function unpackBinaryFrame<T>(
  buffer: ArrayBuffer,
  schema: z.ZodType<T>,
): { meta: T; bytes: Uint8Array<ArrayBuffer> } {
  if (buffer.byteLength < 4)
    throw new ServiceError("IPC_ERROR", "图片响应数据不完整");
  const metaLength = new DataView(buffer).getUint32(0, false);
  if (
    metaLength === 0 ||
    metaLength > MAX_FRAME_META_BYTES ||
    4 + metaLength > buffer.byteLength
  ) {
    throw new ServiceError("IPC_ERROR", "图片响应元数据无效");
  }
  const metaJson = decoder.decode(new Uint8Array(buffer, 4, metaLength));
  const meta = schema.parse(JSON.parse(metaJson));
  const bytes = new Uint8Array(buffer, 4 + metaLength);
  if (bytes.byteLength === 0)
    throw new ServiceError("IPC_ERROR", "图片响应数据为空");
  return { meta, bytes };
}

export const imagesIpc = {
  inspect: (
    jobId: string,
    bytes: Uint8Array,
    mimeType: string,
  ): Promise<ImageInspection> =>
    invokeBinaryCommand(
      "image_inspect",
      buildImageRequestPayload(
        {
          jobId: z.uuid().parse(jobId),
          mimeType: z.string().max(100).parse(mimeType),
        },
        bytes,
      ),
      (buffer) => {
        const { meta, bytes: previewBytes } = unpackBinaryFrame(
          buffer,
          imageInspectionMetaSchema,
        );
        return { ...meta, previewBytes };
      },
    ),
  process: (
    request: ImageProcessMeta,
    bytes?: Uint8Array,
  ): Promise<ImageOutput> => {
    const parsed = imageProcessMetaSchema.parse(request);
    if (!parsed.sourceId && (!bytes || bytes.byteLength === 0))
      throw new ServiceError("IMAGE_INVALID", "缺少待处理的图片数据");
    return invokeBinaryCommand(
      "image_process",
      buildImageRequestPayload(parsed, bytes),
      (buffer) => {
        const { meta, bytes: dataBytes } = unpackBinaryFrame(
          buffer,
          imageOutputMetaSchema,
        );
        if (dataBytes.byteLength !== meta.byteSize)
          throw new ServiceError("IPC_ERROR", "图片响应数据不完整");
        return { ...meta, dataBytes };
      },
    );
  },
  cancel: (jobId: string) =>
    invokeCommand("image_cancel", z.null(), { jobId: z.uuid().parse(jobId) }),
  release: (sourceId: string | null) =>
    invokeCommand("image_release", z.null(), {
      sourceId: sourceId === null ? null : z.uuid().parse(sourceId),
    }),
  export: (
    jobId: string,
    bytes: Uint8Array,
    mimeType: string,
    format: z.infer<typeof imageFormatSchema>,
    fileName: string,
  ) =>
    invokeBinaryJsonCommand(
      "image_export",
      buildImageRequestPayload(
        {
          jobId: z.uuid().parse(jobId),
          mimeType: z.string().max(100).parse(mimeType),
          format: imageFormatSchema.parse(format),
          fileName: z.string().min(1).max(255).parse(fileName),
        },
        bytes,
      ),
      z.object({ saved: z.boolean(), fileName: z.string().nullable() }),
    ),
};
