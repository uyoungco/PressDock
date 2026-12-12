import { useState } from "react";
import { toast } from "sonner";
import { ChevronDown, ChevronUp, MoreHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Badge } from "@/components/ui/badge";
import { MaterialImage } from "@/features/channels/MaterialImage";
import {
  articleService,
  articleImageUrl,
  articleUrl,
} from "@/features/cms-articles/service";
import { cn } from "@/lib/utils";
import { type ArticleView, type CmsArticleRow } from "@/types/cms-article";

export function MobileArticleCard({
  onReview,
  selected,
  onSelect,
  row,
  view,
  busy,
  onEdit,
  onPromote,
  onPreview,
}: {
  onReview?: () => void;
  selected?: boolean;
  onSelect?: () => void;
  row: CmsArticleRow;
  view: ArticleView;
  busy: boolean;
  onEdit: () => void;
  onPromote: () => void;
  onPreview: (url: string) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const pictureCount = [row.titlePic, row.titlePic2, row.titlePic3].filter(
    (item) => !!item?.trim(),
  ).length;

  async function open(url: string) {
    try {
      await articleService.openLink(url);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "打开链接失败");
    }
  }

  return (
    <article
      data-slot="mobile-article-item"
      data-review-selected={selected || undefined}
      aria-label={row.title || "无标题文章"}
      className={cn(
        "mobile-article-card overflow-hidden rounded-xl border bg-card transition-colors",
        selected && "border-primary bg-primary/5",
      )}
    >
      <div className="mobile-article-summary p-3">
        {selected !== undefined && (
          <Checkbox
            aria-label={`选择文章 ${row.id}`}
            checked={selected}
            disabled={busy}
            onCheckedChange={onSelect}
          />
        )}
        <div className="min-w-0">
          <button
            type="button"
            className="mobile-article-title"
            onClick={() => void open(articleUrl(view, row.id))}
          >
            {row.title || "无标题文章"}
          </button>
          <p className="mobile-article-meta tabular-nums">
            #{row.id} · {row.className || "未分类"} ·{" "}
            <span
              className={
                row.pages === null
                  ? "text-amber-600 dark:text-amber-400"
                  : undefined
              }
            >
              {row.pages === null ? "分页未设置" : `${row.pages} 页`}
            </span>
          </p>
          <p className="mobile-article-meta tabular-nums">
            {row.writer || "未署名"} ·{" "}
            <time title={row.newsTime || undefined}>
              {row.newsTime?.replace(
                /^(\d{4}-)?(\d{2}-\d{2})[ T](\d{2}:\d{2}).*$/,
                "$2 $3",
              ) || "时间未设置"}
            </time>
          </p>
        </div>
        <div className="relative shrink-0">
          <MaterialImage
            compact
            url={articleImageUrl(row.titlePic)}
            label={`文章 ${row.id} 主图`}
            onPreview={() => {
              const url = articleImageUrl(row.titlePic);
              if (url) onPreview(url);
            }}
          />
          {pictureCount > 1 && (
            <span className="pointer-events-none absolute right-1 bottom-1 rounded bg-black/70 px-1.5 py-0.5 text-[10px] font-medium tabular-nums text-white">
              {pictureCount}图
            </span>
          )}
        </div>
      </div>

      {expanded && (
        <div className="mobile-article-details border-t border-dashed px-3 py-3">
          <div className="flex min-w-0 flex-col gap-3 text-sm break-words">
            <p className="leading-relaxed text-muted-foreground">
              {row.smallText || "暂无摘要"}
            </p>
            <p className="text-xs tabular-nums text-muted-foreground">
              作者：{row.writer || "—"} · 时间：{row.newsTime || "—"}
            </p>
            <div className="grid grid-cols-3 gap-2">
              {[row.titlePic, row.titlePic2, row.titlePic3].map((image, i) => (
                <MaterialImage
                  key={i}
                  compact
                  url={articleImageUrl(image)}
                  label={`文章 ${row.id} 图片 ${i + 1}`}
                  onPreview={() => {
                    const url = articleImageUrl(image);
                    if (url) onPreview(url);
                  }}
                />
              ))}
            </div>
            {(["tags", "nTags"] as const).map((field) => (
              <div key={field}>
                <p className="mb-1 text-xs text-muted-foreground">
                  {field === "tags" ? "标签" : "NTags"}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {row[field].map((tag, i) => (
                    <Badge key={i} variant="secondary">
                      {tag}
                    </Badge>
                  ))}
                  {!row[field].length && (
                    <span className="text-xs text-muted-foreground">—</span>
                  )}
                </div>
              </div>
            ))}
            {(row.commentRecommand || row.commentPromote.length > 0) && (
              <div className="rounded-lg bg-muted/40 p-2.5 text-xs">
                <p className="mb-1 font-medium text-muted-foreground">
                  推荐信息
                </p>
                <p>{row.commentRecommand || "—"}</p>
                {row.commentPromote.map((comment, i) => (
                  <p key={i} className="mt-1">
                    {comment}
                  </p>
                ))}
              </div>
            )}
            <Button
              variant="link"
              className="h-auto min-h-9! justify-start whitespace-normal p-0 text-left text-xs break-all"
              disabled={!row.sourceUrl}
              onClick={() => void open(row.sourceUrl!)}
            >
              {row.sourceUrl || "无来源链接"}
            </Button>
          </div>
        </div>
      )}

      <footer className="mobile-article-actions flex items-center justify-between gap-1.5 border-t bg-muted/20 px-2.5 py-1.5">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="px-2 text-xs text-muted-foreground"
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? "收起详情" : "展开详情"}
          {expanded ? (
            <ChevronUp className="size-3.5" />
          ) : (
            <ChevronDown className="size-3.5" />
          )}
        </Button>
        <div className="flex items-center gap-1.5">
          <Button variant="outline" size="sm" disabled={busy} onClick={onEdit}>
            编辑
          </Button>
          {onReview && (
            <Button size="sm" disabled={busy} onClick={onReview}>
              审核
            </Button>
          )}
          {view === "quality" && (
            <Button
              variant="secondary"
              size="sm"
              disabled={busy}
              onClick={onPromote}
            >
              转渠道素材
            </Button>
          )}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                aria-label={`文章 ${row.id} 更多操作`}
              >
                <MoreHorizontal />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuGroup>
                <DropdownMenuItem onSelect={() => setExpanded(!expanded)}>
                  {expanded ? "收起完整信息" : "查看完整信息"}
                </DropdownMenuItem>
                <DropdownMenuItem
                  disabled={!row.sourceUrl}
                  onSelect={() => row.sourceUrl && void open(row.sourceUrl)}
                >
                  打开来源
                </DropdownMenuItem>
              </DropdownMenuGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </footer>
    </article>
  );
}
