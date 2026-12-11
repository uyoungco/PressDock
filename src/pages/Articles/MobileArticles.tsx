import { useState } from "react";
import { RefreshCw, SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ReviewToolbar } from "@/features/cms-articles/ReviewToolbar";
import { Alert, AlertTitle, AlertDescription } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { MaterialImage } from "@/features/channels/MaterialImage";
import { ImagePermissionProvider } from "@/features/channels/ImagePermissionProvider";
import {
  articlePageSizes,
  type ArticleView,
  type CmsArticleQuery,
} from "@/types/cms-article";

import { useMobileArticles } from "./useMobileArticles";
import { MobileArticleFilters } from "./MobileArticleFilters";
import { MobileArticleCard } from "./MobileArticleCard";

export default function MobileArticles({ view }: { view: ArticleView }) {
  const controller = useMobileArticles(view);
  const {
    actions,
    setFilterOpen,
    applied,
    fetching,
    refresh,
    refreshImagePermissions,
    page,
    error,
    viewport,
    rememberScroll,
    loading,
    totalPages,
    submit,
  } = controller;
  const [preview, setPreview] = useState<string | null>(null);
  return (
    <ImagePermissionProvider onRefresh={refreshImagePermissions}>
      <section
        data-mobile-articles
        className="flex min-h-0 min-w-0 flex-1 flex-col gap-2"
      >
        <header
          data-slot="mobile-article-toolbar"
          className="flex shrink-0 items-center gap-2"
        >
          <Button
            variant="outline"
            disabled={actions.busy}
            onClick={() => setFilterOpen(true)}
          >
            <SlidersHorizontal data-icon="inline-start" />
            筛选
          </Button>
          <p className="min-w-0 flex-1 truncate text-sm text-muted-foreground">
            {applied.title || "全部文章"}
          </p>
          <Button
            variant="ghost"
            size="icon"
            aria-label="刷新文章列表"
            disabled={actions.busy || fetching}
            onClick={refresh}
          >
            <RefreshCw data-icon="inline-start" />
          </Button>
        </header>
        <ReviewToolbar
          placement="selection"
          review={actions.review}
          rows={page?.data ?? []}
          disabled={actions.busy || fetching || !!error}
        />
        {actions.savedDraft && (
          <Alert>
            <AlertTitle>
              有未保存的{actions.savedDraft.kind === "edit" ? "文章" : "转素材"}
              草稿
            </AlertTitle>
            <AlertDescription>
              <p>仅在本次运行中保留。</p>
              <div className="flex flex-wrap gap-2">
                <Button disabled={actions.busy} onClick={actions.restoreDraft}>
                  继续编辑
                </Button>
                <Button
                  variant="outline"
                  disabled={actions.busy}
                  onClick={actions.discardDraft}
                >
                  放弃草稿
                </Button>
              </div>
            </AlertDescription>
          </Alert>
        )}
        <ScrollArea
          className="flex-1"
          viewportRef={viewport}
          viewportProps={{
            role: "region",
            "aria-label": "文章列表内容",
            className: "overscroll-contain",
            onScroll: rememberScroll,
          }}
        >
          <div className="flex min-w-0 flex-col gap-3 pb-2">
            {loading && (
              <div aria-label="正在加载文章" className="flex flex-col gap-3">
                <Skeleton className="h-44" />
                <Skeleton className="h-44" />
              </div>
            )}
            {error && (
              <Alert variant="destructive">
                <AlertTitle>文章加载失败</AlertTitle>
                <AlertDescription>
                  <p>{error}</p>
                  <Button variant="outline" onClick={refresh}>
                    重试文章列表
                  </Button>
                </AlertDescription>
              </Alert>
            )}
            {page?.data.map((row) => (
              <MobileArticleCard
                key={row.id}
                row={row}
                view={view}
                busy={actions.busy}
                onEdit={() => void actions.beginEdit(row)}
                onPromote={() => actions.beginPromote(row)}
                onPreview={setPreview}
                onReview={
                  actions.review.allowed
                    ? () => actions.beginReview([row], true)
                    : undefined
                }
                selected={
                  actions.review.allowed
                    ? actions.review.selected.has(row.id)
                    : undefined
                }
                onSelect={() => actions.review.toggle(row.id)}
              />
            ))}
            {page && !page.data.length && (
              <p
                role="status"
                className="p-6 text-center text-muted-foreground"
              >
                暂无符合条件的文章
              </p>
            )}
          </div>
        </ScrollArea>
        <div
          aria-label="文章分页"
          className="flex shrink-0 flex-wrap items-center gap-3 border-t px-4 py-2 text-xs text-muted-foreground"
        >
          <span>
            第 {applied.current} / {totalPages} 页
            {page && ` · 共 ${page.total} 条`}
          </span>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <label htmlFor="article-page-size">每页条数</label>
            <Select<number>
              value={applied.pagesize}
              items={articlePageSizes.map((value) => ({
                value,
                label: String(value),
              }))}
              disabled={actions.busy}
              onValueChange={(value) => {
                if (value !== null)
                  submit({
                    ...applied,
                    current: 1,
                    pagesize: value as CmsArticleQuery["pagesize"],
                  });
              }}
            >
              <SelectTrigger id="article-page-size" size="sm">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {articlePageSizes.map((size) => (
                    <SelectItem key={size} value={size}>
                      {size}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
            <Button
              variant="outline"
              size="sm"
              disabled={actions.busy || loading || applied.current <= 1}
              onClick={() =>
                submit({ ...applied, current: applied.current - 1 })
              }
            >
              上一页
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={
                actions.busy ||
                loading ||
                !!error ||
                !page ||
                applied.current >= totalPages
              }
              onClick={() =>
                submit({ ...applied, current: applied.current + 1 })
              }
            >
              下一页
            </Button>
          </div>
        </div>

        <ReviewToolbar
          placement="dock"
          review={actions.review}
          rows={page?.data ?? []}
          disabled={actions.busy || fetching || !!error}
        />

        <MobileArticleFilters controller={controller} />
        <Dialog
          open={!!preview}
          onOpenChange={(open) => {
            if (!open) setPreview(null);
          }}
        >
          <DialogContent data-article-dialog="image">
            <DialogTitle>文章图片</DialogTitle>
            <DialogDescription>查看原图</DialogDescription>
            <ScrollArea className="flex-1">
              {preview && <MaterialImage url={preview} label="文章图片预览" />}
            </ScrollArea>
            <DialogFooter>
              <Button variant="outline" onClick={() => setPreview(null)}>
                关闭
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
        {actions.dialogs}
      </section>
    </ImagePermissionProvider>
  );
}
