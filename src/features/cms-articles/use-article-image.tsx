import { useEffect, useRef, useState, type ClipboardEvent } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useIsMobile } from "@/hooks/use-mobile";
import { ImageProcessor, type ImageProcessorResult } from "@/features/images";
import { MAX_IMAGE_SIZE } from "@/features/images/model";
import { isAndroid } from "@/lib/platform";
import { focusOverlayContent } from "@/lib/overlay-focus";
import { cn } from "@/lib/utils";
import { onClientInvalidated } from "@/services/tauri/client";
import type { ArticleUpdate } from "@/types/cms-article";
import { articleService } from "./service";

type ArticleImageField = "titlePic" | "titlePic2" | "titlePic3";
const labels: Record<ArticleImageField, string> = {
  titlePic: "主图",
  titlePic2: "第二张图",
  titlePic3: "第三张图",
};
type Work = {
  id: number;
  articleId: number;
  file: File;
  field: ArticleImageField;
  uploading: boolean;
  error: string | null;
};

export function useArticleImage({
  input,
  busy,
  onChange,
  onWorking,
  onError,
}: {
  input: ArticleUpdate;
  busy: boolean;
  onChange: (value: ArticleUpdate) => void;
  onWorking: (value: boolean) => void;
  onError: (message: string) => void;
}) {
  const mobile = useIsMobile();
  const android = isAndroid();
  const compact = !android && !mobile;
  const [work, setWork] = useState<Work | null>(null);
  const active = useRef<Work | null>(null);
  const generation = useRef(0);
  const mounted = useRef(true);
  const validSession = useRef(true);
  const focusTarget = useRef<HTMLElement | null>(null);
  const latest = useRef({ input, busy, onChange, onWorking, onError });
  latest.current = { input, busy, onChange, onWorking, onError };

  useEffect(() => {
    mounted.current = true;
    setWork(null);
    return () => {
      mounted.current = false;
      generation.current += 1;
      if (active.current) {
        active.current = null;
        latest.current.onWorking(false);
      }
    };
  }, [input.id]);
  useEffect(
    () =>
      onClientInvalidated(() => {
        validSession.current = false;
        generation.current += 1;
        const wasWorking = active.current !== null;
        active.current = null;
        setWork(null);
        if (wasWorking) latest.current.onWorking(false);
      }),
    [],
  );
  const isCurrent = (current: Work) =>
    mounted.current &&
    validSession.current &&
    generation.current === current.id &&
    active.current?.id === current.id &&
    latest.current.input.id === current.articleId;

  function close() {
    generation.current += 1;
    const wasWorking = active.current !== null;
    active.current = null;
    setWork(null);
    if (wasWorking) latest.current.onWorking(false);
  }
  function start(file: File | undefined, field: ArticleImageField) {
    if (
      !file ||
      active.current ||
      latest.current.busy ||
      !mounted.current ||
      !validSession.current
    )
      return;
    if (
      !file.size ||
      file.size > MAX_IMAGE_SIZE ||
      (file.type &&
        !["image/jpeg", "image/png", "image/webp"].includes(file.type))
    ) {
      latest.current.onError(
        "请选择不超过 20 MiB 的静态 JPG、PNG 或 WebP 图片",
      );
      return;
    }
    const current: Work = {
      id: ++generation.current,
      articleId: latest.current.input.id,
      file,
      field,
      uploading: false,
      error: null,
    };
    focusTarget.current = document.getElementById(`cms-${field}`);
    active.current = current;
    setWork(current);
    latest.current.onWorking(true);
  }
  function paste(
    event: ClipboardEvent<HTMLInputElement>,
    field: ArticleImageField,
  ) {
    if (document.activeElement !== event.currentTarget) return;
    const item = Array.from(event.clipboardData.items).find(
      (entry) => entry.kind === "file" && entry.type.startsWith("image/"),
    );
    const file = item
      ? item.getAsFile()
      : Array.from(event.clipboardData.files).find((entry) =>
          entry.type.startsWith("image/"),
        );
    if (!file) return;
    event.preventDefault();
    start(file, field);
  }
  async function confirm(result: ImageProcessorResult) {
    const current = active.current;
    if (!current || current.uploading || !isCurrent(current)) return;
    active.current = { ...current, uploading: true, error: null };
    setWork(active.current);
    try {
      const uploaded = await articleService.upload(result.file);
      if (!isCurrent(current)) return;
      latest.current.onChange({
        ...latest.current.input,
        [current.field]: uploaded.url,
      });
      close();
    } catch (reason) {
      if (!isCurrent(current)) return;
      active.current = {
        ...current,
        uploading: false,
        error:
          reason instanceof Error ? reason.message : "图片上传失败，请重试",
      };
      setWork(active.current);
    }
  }

  const content = work && (
    <>
      <div className={cn("relative", (android || compact) && "min-h-0 flex-1")}>
        <div
          data-slot="article-image-editor"
          inert={work.uploading}
          className={cn((android || compact) && "h-full min-h-0")}
        >
          <ImageProcessor
            image={work.file}
            onConfirm={(result) => void confirm(result)}
            onCancel={close}
            presentation={compact ? "dialog" : "default"}
            confirmationHint="确认后上传，保存文章后关联"
            errorMessage={compact ? (work.error ?? undefined) : undefined}
          />
        </div>
        {work.uploading && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-background/90">
            <p role="status">正在上传处理后的图片…</p>
            <Button variant="outline" onClick={close}>
              取消回填
            </Button>
          </div>
        )}
      </div>
      {work.error && !compact && (
        <p
          role="alert"
          className="max-h-[25dvh] shrink-0 overflow-y-auto text-sm break-words text-destructive"
        >
          {work.error}
        </p>
      )}
    </>
  );
  const heading = (
    <>
      <DialogTitle>处理{work ? labels[work.field] : "文章配图"}</DialogTitle>
      <DialogDescription>确认结果后上传，保存文章后才关联。</DialogDescription>
    </>
  );
  const current = work?.articleId === input.id ? work : null;
  return {
    working: current !== null,
    uploading: current?.uploading ?? false,
    start,
    paste,
    dialog: (
      <Dialog
        open={!!current}
        onOpenChange={(open) => {
          if (!open) close();
        }}
      >
        <DialogContent
          data-article-dialog={android ? "image-processing" : undefined}
          className={cn(
            "flex max-h-[95dvh] flex-col overflow-hidden sm:max-w-6xl",
            compact && "article-image-processing-dialog",
          )}
          onOpenAutoFocus={focusOverlayContent}
          onInteractOutside={(event) => event.preventDefault()}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            if (!focusTarget.current?.isConnected) return;
            const target = android
              ? focusTarget.current.closest<HTMLElement>(
                  '[data-article-dialog="edit"]',
                )
              : focusTarget.current;
            target?.focus({ preventScroll: true });
          }}
        >
          {compact ? (
            <div className="article-image-processing-dialog-heading">
              {heading}
            </div>
          ) : (
            heading
          )}
          {android || compact ? (
            <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-2">
              {content}
            </div>
          ) : (
            <ScrollArea
              className="-mx-1 flex-1"
              viewportProps={{ className: "px-1 py-1" }}
            >
              {content}
            </ScrollArea>
          )}
        </DialogContent>
      </Dialog>
    ),
  };
}
