import { invoke, isTauri } from "@tauri-apps/api/core";
import { z } from "zod";

const errorSchema = z.object({ code: z.string(), message: z.string() });
export class ServiceError extends Error {
  constructor(
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "ServiceError";
  }
}
export const isAppRuntime = () => isTauri();
/** @deprecated 兼容旧调用方；此函数检测 Tauri 运行环境，包含 Android。 */
export const isDesktop = isAppRuntime;
let sessionEpoch = 0;
const authExpiredListeners = new Set<() => void>();
const invalidationListeners = new Set<() => void>();
export function invalidateClientRequests() {
  sessionEpoch += 1;
  invalidationListeners.forEach((listener) => listener());
}
export function onClientInvalidated(listener: () => void) {
  invalidationListeners.add(listener);
  return () => {
    invalidationListeners.delete(listener);
  };
}
export function onAuthenticationExpired(listener: () => void) {
  authExpiredListeners.add(listener);
  return () => {
    authExpiredListeners.delete(listener);
  };
}

// 支持携带逐项结果的批次：先保留结果，再进入同一认证失效流程。
export function reportAuthenticationExpired() {
  authExpiredListeners.forEach((listener) => listener());
}

function normalizeInvokeError(error: unknown, epoch: number): never {
  if (epoch !== sessionEpoch)
    throw new ServiceError("SESSION_CHANGED", "登录状态已变化，请重试");
  const parsed = errorSchema.safeParse(error);
  if (parsed.success) {
    if (parsed.data.code === "AUTH_EXPIRED") reportAuthenticationExpired();
    throw new ServiceError(parsed.data.code, parsed.data.message);
  }
  if (error instanceof ServiceError) throw error;
  // Tauri 权限和命令分发错误使用字符串；只识别已知错误形态，不回显原始错误文本。
  if (typeof error === "string") {
    if (
      /not allowed by ACL|not allowed on .*(?:window|webview|URL)|not allowed\. Permissions associated with this command|command not allowed/iu.test(
        error,
      )
    ) {
      throw new ServiceError(
        "IPC_PERMISSION_DENIED",
        "当前应用未开放此操作的调用权限，请更新应用后重试",
      );
    }
    if (
      /\bcommand\b[^\r\n]*(?:not found|does not exist|unknown)|unknown command/iu.test(
        error,
      )
    ) {
      throw new ServiceError(
        "IPC_COMMAND_UNAVAILABLE",
        "当前应用版本不支持此操作，请更新应用后重试",
      );
    }
  }
  throw new ServiceError(
    "IPC_ERROR",
    error instanceof Error ? error.message : "本地服务调用失败，请重试",
  );
}

export async function invokeCommand<T>(
  command: string,
  schema: z.ZodType<T>,
  args?: Record<string, unknown>,
): Promise<T> {
  const epoch = sessionEpoch;
  try {
    const result = await invoke<unknown>(command, args);
    if (epoch !== sessionEpoch)
      throw new ServiceError("SESSION_CHANGED", "登录状态已变化，请重试");
    return schema.parse(result);
  } catch (error: unknown) {
    normalizeInvokeError(error, epoch);
  }
}

export async function invokeBinaryCommand<T>(
  command: string,
  payload: Uint8Array | Record<string, unknown>,
  parse: (buffer: ArrayBuffer) => T,
): Promise<T> {
  const epoch = sessionEpoch;
  try {
    const result = await invoke<unknown>(command, payload);
    if (epoch !== sessionEpoch)
      throw new ServiceError("SESSION_CHANGED", "登录状态已变化，请重试");
    if (result instanceof ArrayBuffer) return parse(result);
    // 兼容 postMessage 降级路径（customProtocolIpcBlocked）下 Tauri 返回的字节数组。
    if (Array.isArray(result)) {
      const bytes = Uint8Array.from(result as number[]);
      return parse(bytes.buffer);
    }
    throw new ServiceError("IPC_ERROR", "本地服务未返回有效的二进制响应");
  } catch (error: unknown) {
    normalizeInvokeError(error, epoch);
  }
}

export async function invokeBinaryJsonCommand<T>(
  command: string,
  payload: Uint8Array | Record<string, unknown>,
  schema: z.ZodType<T>,
): Promise<T> {
  const epoch = sessionEpoch;
  try {
    const result = await invoke<unknown>(command, payload);
    if (epoch !== sessionEpoch)
      throw new ServiceError("SESSION_CHANGED", "登录状态已变化，请重试");
    return schema.parse(result);
  } catch (error: unknown) {
    normalizeInvokeError(error, epoch);
  }
}
