import { ScrollArea } from "@/components/ui/scroll-area";
import { InfoIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { readPagination } from "./editor-pagination";
import { isAndroid } from "@/lib/platform";

import type { ReactNode } from "react";
import type { usePaginationAssistant } from "./usePaginationAssistant";
export function MobilePaginationAssistant({
  canInsert,
  onInsert,
  onLocate,
  onAfterClose,
  generationControls,
  draftControls,
  mergeControls,
  controller,
}: {
  canInsert: boolean;
  onInsert: () => void;
  onLocate: (position: number) => void;
  onAfterClose: () => void;
  generationControls: ReactNode;
  draftControls: ReactNode;
  controller: ReturnType<typeof usePaginationAssistant>;
  mergeControls: ReactNode;
}) {
  const {
    close,
    previewing,
    pages,
    loading,
    configured,
    error,
    configurationIssue,
    navigate,
    pathname,
    locked,
    busy,
    nested,
    stale,
    doc,
    draft,
    index,
    current,
    setSelected,
    html,
  } = controller;
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogContent
        data-article-dialog={isAndroid() ? "pagination" : undefined}
        id="cms-pagination-assistant"
        // Portal 脱离正文容器后仍需同一排版作用域，避免预览丢失图片尺寸和文字样式。
        className="cms-rich-editor flex max-h-[85dvh] flex-col sm:max-w-4xl"
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          onAfterClose();
        }}
      >
        <DialogHeader className="pr-8">
          <DialogTitle>
            分页助手 {previewing && <Badge variant="secondary">初稿预览</Badge>}
          </DialogTitle>
          <DialogDescription>
            共 {pages.length} 页。调整后仍需保存修改才写入
            CMS；关闭会丢弃尚未应用的初稿。
          </DialogDescription>
        </DialogHeader>
        {/* 滚动容器与内容布局分开，避免窄屏长预览被 flex 压缩后越过自身边框。 */}
        <ScrollArea className="flex-1">
          <div className="flex flex-col gap-3">
            {loading && (
              <p role="status" className="text-sm text-muted-foreground">
                正在读取默认分页配置…
              </p>
            )}
            {!loading && !configured && !error && (
              <Alert>
                <InfoIcon />
                <AlertTitle>需要配置 AI 分页</AlertTitle>
                <AlertDescription>
                  <p>{configurationIssue}</p>
                  <Button
                    type="button"
                    variant="link"
                    size="sm"
                    onClick={() => {
                      close();
                      // 手机经过文章离页确认保留草稿，设置返回同一文章类别。
                      navigate(
                        `/settings?tab=ai-templates&purpose=pagination${isAndroid() ? `&returnTo=${pathname.slice(1)}` : ""}`,
                      );
                    }}
                  >
                    配置默认分页模板
                  </Button>
                </AlertDescription>
              </Alert>
            )}
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={locked || busy || previewing || !canInsert}
                onClick={onInsert}
              >
                在当前段落后分页
              </Button>
              {!isAndroid() && generationControls}
            </div>
            {nested && (
              <Alert>
                <InfoIcon />
                <AlertTitle>存在嵌套分页</AlertTitle>
                <AlertDescription>
                  保留现有正文和分页预览。请先在 HTML
                  源码中调整为顶层分页，再使用分页调整。
                </AlertDescription>
              </Alert>
            )}
            {(error || stale) && (
              <p role="alert" className="text-sm text-destructive">
                {error || "正文已变化，分页初稿已失效，请重新生成。"}
              </p>
            )}
            {previewing && (
              <Alert>
                <InfoIcon />
                <AlertTitle>初稿尚未应用</AlertTitle>
                <AlertDescription>
                  {readPagination(doc).breaks.length
                    ? "应用将替换全部现有分页；"
                    : "应用后更新正文分页；"}
                  可能在完整句末拆分长段，可一次撤销恢复。
                  {draft?.oversized &&
                    "存在不可拆内容，部分页面超过建议字数，请核对。"}
                </AlertDescription>
              </Alert>
            )}
            {!isAndroid() && draftControls}
            <nav
              aria-label="正文页码"
              className="no-scrollbar flex flex-nowrap gap-1.5 overflow-x-auto pb-1"
            >
              {pages.map((page, pageIndex) => (
                <Button
                  type="button"
                  key={pageIndex}
                  variant={pageIndex === index ? "default" : "outline"}
                  size="sm"
                  className="shrink-0 rounded-full px-3 text-xs tabular-nums"
                  aria-current={pageIndex === index ? "page" : undefined}
                  onClick={() => setSelected(pageIndex)}
                >
                  第 {pageIndex + 1} 页 · {page.characters} 字
                </Button>
              ))}
            </nav>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={index === 0}
                onClick={() => setSelected(index - 1)}
              >
                上一页
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={index === pages.length - 1}
                onClick={() => setSelected(index + 1)}
              >
                下一页
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={locked || previewing}
                onClick={() => onLocate(current.from)}
              >
                定位正文
              </Button>
            </div>
            {isAndroid() && (
              <div className="flex flex-wrap gap-2">{mergeControls}</div>
            )}
            <p className="text-sm text-muted-foreground" role="status">
              第 {index + 1} / {pages.length} 页 · {current.characters}{" "}
              字（不含空白）
            </p>
            <div
              className="cms-editor-body cms-page-preview rounded-md border"
              aria-label={`第 ${index + 1} 页预览`}
              onClick={(event) => {
                if ((event.target as Element).closest("a"))
                  event.preventDefault();
              }}
              dangerouslySetInnerHTML={{ __html: html }}
            />
          </div>
        </ScrollArea>
        <DialogFooter>
          {isAndroid()
            ? previewing
              ? draftControls
              : generationControls
            : mergeControls}
          <Button type="button" variant="outline" onClick={close}>
            关闭
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
