import { useEffect, useState } from "react";
import { NavLink } from "react-router-dom";
import {
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  Search,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
import { cn } from "@/lib/utils";
import {
  articlePageSizes,
  type ArticleView,
  type CmsArticleQuery,
} from "@/types/cms-article";

import { useMobileArticles } from "./useMobileArticles";
import { MobileArticleFilters } from "./MobileArticleFilters";
import { MobileArticleCard } from "./MobileArticleCard";

const ARTICLE_VIEW_TABS: readonly { view: ArticleView; label: string }[] = [
  { view: "quality", label: "优质文章" },
  { view: "review-1", label: "一级待审" },
  { view: "review-2", label: "二级待审" },
  { view: "review-3", label: "三级待审" },
];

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
  const [quickTitle, setQuickTitle] = useState(applied.title);
  useEffect(() => {
    setQuickTitle(applied.title);
  }, [applied.title]);

  const activeExtraCount = [
    applied.id !== null,
    applied.classid !== null,
    !!applied.start,
    !!applied.end,
    !!applied.author,
    applied.editor,
    applied.nubia,
  ].filter(Boolean).length;

  return (
    <ImagePermissionProvider onRefresh={refreshImagePermissions}>
      <section
        data-mobile-articles
        className="flex min-h-0 min-w-0 flex-1 flex-col bg-background"
      >
        <nav
          aria-label="文章视图切换"
          className="no-scrollbar flex shrink-0 items-center gap-1 overflow-x-auto border-b bg-card px-3"
        >
          {ARTICLE_VIEW_TABS.map((item) => (
            <NavLink
              key={item.view}
              to={`/articles/${item.view}`}
              className={({ isActive }) =>
                cn(
                  "relative flex min-h-11 shrink-0 items-center px-2.5 text-[13.5px] font-medium whitespace-nowrap text-muted-foreground transition-colors",
                  isActive &&
                    "text-primary after:absolute after:inset-x-2.5 after:bottom-0 after:h-0.5 after:rounded-t after:bg-primary",
                )
              }
            >
              {item.label}
            </NavLink>
          ))}
        </nav>

        <header
          data-slot="mobile-article-toolbar"
          className="flex shrink-0 items-center gap-1.5 border-b bg-card px-3 py-2"
        >
          <form
            className="relative flex min-w-0 flex-1 items-center"
            onSubmit={(event) => {
              event.preventDefault();
              submit({
                ...applied,
                title: quickTitle.trim(),
                current: 1,
              });
            }}
          >
            <Search className="pointer-events-none absolute left-3 size-4 text-muted-foreground" />
            <Input
              aria-label="快速搜索文章标题"
              value={quickTitle}
              onChange={(event) => setQuickTitle(event.target.value)}
              placeholder="搜索文章标题…"
              disabled={actions.busy}
              className="h-10 min-h-10! bg-muted/50 pr-9 pl-9 text-sm"
            />
            {quickTitle && (
              <button
                type="button"
                aria-label="清除标题搜索"
                disabled={actions.busy}
                onClick={() => {
                  setQuickTitle("");
                  if (applied.title)
                    submit({ ...applied, title: "", current: 1 });
                }}
                className="absolute right-1.5 inline-flex size-7 min-h-0! min-w-0! items-center justify-center rounded-md text-muted-foreground hover:bg-muted"
              >
                <X className="size-3.5" />
              </button>
            )}
          </form>
          <Button
            variant={activeExtraCount ? "secondary" : "outline"}
            disabled={actions.busy}
            className="shrink-0 px-3"
            onClick={() => setFilterOpen(true)}
          >
            <SlidersHorizontal data-icon="inline-start" />
            筛选{activeExtraCount ? ` ${activeExtraCount}` : ""}
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label="刷新文章列表"
            disabled={actions.busy || fetching}
            onClick={refresh}
          >
            <RefreshCw
              data-icon="inline-start"
              className={cn(fetching && "animate-spin")}
            />
          </Button>
        </header>

        <ReviewToolbar
          placement="selection"
          review={actions.review}
          rows={page?.data ?? []}
          disabled={actions.busy || fetching || !!error}
        />

        {actions.savedDraft && (
          <div className="shrink-0 px-3 pt-2.5">
            <Alert className="border-l-[3px] border-l-primary">
              <AlertTitle>
                有未保存的
                {actions.savedDraft.kind === "edit" ? "文章" : "转素材"}
                草稿
              </AlertTitle>
              <AlertDescription className="mt-1 space-y-2">
                <p>仅在本次运行中保留。</p>
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    disabled={actions.busy}
                    onClick={actions.restoreDraft}
                  >
                    继续编辑
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={actions.busy}
                    onClick={actions.discardDraft}
                  >
                    放弃草稿
                  </Button>
                </div>
              </AlertDescription>
            </Alert>
          </div>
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
          <div className="flex min-w-0 flex-col gap-2.5 p-3">
            {loading && (
              <div aria-label="正在加载文章" className="flex flex-col gap-2.5">
                <Skeleton className="h-40 rounded-xl" />
                <Skeleton className="h-40 rounded-xl" />
              </div>
            )}
            {error && (
              <Alert variant="destructive">
                <AlertTitle>文章加载失败</AlertTitle>
                <AlertDescription className="mt-1 space-y-2">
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
                className="py-10 text-center text-sm text-muted-foreground"
              >
                暂无符合条件的文章
              </p>
            )}
          </div>
        </ScrollArea>

        <div
          aria-label="文章分页"
          className="flex shrink-0 items-center justify-between gap-2 border-t bg-card px-3 py-2 text-xs text-muted-foreground"
        >
          <Button
            variant="outline"
            size="sm"
            disabled={actions.busy || loading || applied.current <= 1}
            onClick={() => submit({ ...applied, current: applied.current - 1 })}
          >
            <ChevronLeft className="size-4" />
            上一页
          </Button>
          <div className="flex min-w-0 items-center gap-1.5">
            <span className="truncate tabular-nums">
              {applied.current}/{totalPages} 页{page && ` · ${page.total}条`}
            </span>
            <label htmlFor="article-page-size" className="sr-only">
              每页条数
            </label>
            <Select<number>
              value={applied.pagesize}
              items={articlePageSizes.map((value) => ({
                value,
                label: `${value}条`,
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
              <SelectTrigger
                id="article-page-size"
                size="sm"
                className="min-h-9! h-9 px-2 text-xs"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {articlePageSizes.map((size) => (
                    <SelectItem key={size} value={size}>
                      {size}条
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </div>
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
            onClick={() => submit({ ...applied, current: applied.current + 1 })}
          >
            下一页
            <ChevronRight className="size-4" />
          </Button>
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
