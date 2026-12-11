import { useEffect, useRef, useState } from "react";
import { ImageOff } from "lucide-react";
import { cn } from "@/lib/utils";
import { ServiceError } from "@/services/tauri/client";
import {
  useImagePermissionRefresh,
  type RefreshImagePermission,
} from "./image-permission";
import { promoteImages, imageByteSize, type ImageLease } from "./images";

export function MaterialImage({
  url,
  compact = false,
  onPreview,
  onRefreshPermission,
  label = "素材图片",
  density = "default",
}: {
  url: string | null;
  compact?: boolean;
  onPreview?: () => void;
  onRefreshPermission?: RefreshImagePermission;
  label?: string;
  density?: "default" | "table" | "thumbnail";
}) {
  const container = useRef<HTMLDivElement>(null);
  const contextRefresh = useImagePermissionRefresh();
  const refreshPermission = onRefreshPermission ?? contextRefresh;
  const refreshPermissionRef = useRef(refreshPermission);
  refreshPermissionRef.current = refreshPermission;
  const [near, setNear] = useState(false);
  const [retry, setRetry] = useState<{
    url: string;
    count: number;
    refreshPermission: boolean;
  } | null>(null);
  const [result, setResult] = useState<{
    url: string;
    image?: ImageLease;
    error?: string;
    permissionExpired?: boolean;
  } | null>(null);
  useEffect(() => {
    if (!globalThis.IntersectionObserver) {
      setNear(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setNear(true);
          observer.disconnect();
        }
      },
      { rootMargin: "240px" },
    );
    if (container.current) observer.observe(container.current);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    if (!near || !url) return;
    let active = true;
    let lease: ImageLease | undefined;
    const shouldRefresh =
      retry?.url === url &&
      retry.refreshPermission &&
      !!refreshPermissionRef.current;
    setResult(null);
    void (async () => {
      if (shouldRefresh) {
        try {
          await refreshPermissionRef.current?.();
        } catch (error: unknown) {
          if (active)
            setResult({
              url,
              error: error instanceof Error ? error.message : "图片加载失败",
              permissionExpired: true,
            });
          return;
        }
        if (!active) return;
      }
      try {
        const image = await promoteImages.acquire(url);
        if (!active) {
          image.release();
          return;
        }
        lease = image;
        setResult({ url, image });
      } catch (error: unknown) {
        if (active)
          setResult({
            url,
            error: error instanceof Error ? error.message : "图片加载失败",
            permissionExpired:
              error instanceof ServiceError && error.code === "IMAGE_URL",
          });
      }
    })();
    return () => {
      active = false;
      lease?.release();
    };
  }, [url, near, retry]);
  const current = result?.url === url ? result : null;
  const image = current?.image;
  const tableSize = density === "table";
  const thumbnail = density === "thumbnail";
  const frame = thumbnail
    ? "h-10 w-[72px]"
    : tableSize
      ? "h-9 w-20"
      : compact
        ? "h-20 w-32"
        : "h-64 w-full";
  return (
    // 标记图片与元信息，移动列表可压缩缩略图，详情仍保留实际尺寸和体积。
    <div
      ref={container}
      data-slot="material-image"
      className={
        thumbnail
          ? "article-thumbnail"
          : tableSize
            ? "min-w-20"
            : compact
              ? "w-32 shrink-0"
              : "min-w-0"
      }
    >
      {image ? (
        <button
          type="button"
          disabled={!onPreview}
          aria-label={`预览${label}`}
          onClick={onPreview}
          className={`${frame} block overflow-hidden rounded-md border bg-muted/30 disabled:cursor-default`}
        >
          <img
            src={image.src}
            alt={label}
            title={
              thumbnail
                ? `${image.width}×${image.height} · ${imageByteSize(image.byteSize)}`
                : undefined
            }
            className="size-full object-contain"
            onError={() => {
              image.release();
              setResult({ url: url!, error: "图片无法预览，请重试" });
            }}
          />
        </button>
      ) : (
        <div
          className={cn(
            `${frame} flex flex-col items-center justify-center gap-1 rounded-md border bg-muted/30 px-1 text-center text-xs text-muted-foreground`,
            (tableSize || thumbnail) &&
              current?.error &&
              "h-auto min-h-12 py-1",
          )}
        >
          {!tableSize && !thumbnail && <ImageOff className="size-4 shrink-0" />}
          <span title={current?.error}>
            {!url
              ? "暂无图片"
              : current?.error
                ? tableSize || thumbnail
                  ? "加载失败"
                  : current.error
                : tableSize
                  ? "加载中…"
                  : near
                    ? "正在加载图片…"
                    : "等待加载图片"}
          </span>
          {url && current?.error && (
            <button
              type="button"
              className="underline"
              aria-label={`重试${label}`}
              onClick={() =>
                setRetry((previous) => ({
                  url,
                  count: (previous?.url === url ? previous.count : 0) + 1,
                  refreshPermission: Boolean(current.permissionExpired),
                }))
              }
            >
              重试
            </button>
          )}
        </div>
      )}
      <div
        data-slot="material-image-meta"
        hidden={thumbnail}
        aria-hidden={!image}
        className={cn(
          "mt-1 text-xs leading-4 text-muted-foreground",
          tableSize
            ? "whitespace-nowrap tabular-nums"
            : "flex flex-col gap-0.5",
        )}
      >
        {tableSize ? (
          image ? (
            `${image.width}×${image.height} · ${imageByteSize(image.byteSize)}`
          ) : (
            "\u00a0"
          )
        ) : (
          <>
            <p>{image ? imageByteSize(image.byteSize) : "\u00a0"}</p>
            <p>{image ? `${image.width} × ${image.height} px` : "\u00a0"}</p>
          </>
        )}
      </div>
    </div>
  );
}
