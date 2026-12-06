import { useState } from "react";
import { toast } from "sonner";
import { MoreHorizontal } from "lucide-react";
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
    >
      <div className="mobile-article-summary">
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
            className="mobile-article-title"
            onClick={() => void open(articleUrl(view, row.id))}
          >
            {row.title || "无标题文章"}
          </button>
          <p className="mobile-article-meta">
            #{row.id} · {row.className || "未分类"} ·{" "}
            {row.pages === null ? "分页未设置" : row.pages + " 页"}
          </p>
          <p className="mobile-article-meta">
            {row.writer || "未署名"} ·{" "}
            <time title={row.newsTime || undefined}>
              {row.newsTime?.replace(
                /^(\d{4}-)?(\d{2}-\d{2})[ T](\d{2}:\d{2}).*$/,
                "$2 $3",
              ) || "时间未设置"}
            </time>
          </p>
        </div>
        <MaterialImage
          compact
          url={articleImageUrl(row.titlePic)}
          label={`文章 ${row.id} 主图`}
          onPreview={() => {
            const url = articleImageUrl(row.titlePic);
            if (url) onPreview(url);
          }}
        />
      </div>
      <div className="mobile-article-details">
        {expanded && (
          <div className="flex min-w-0 flex-col gap-3 text-sm break-words">
            <p>{row.smallText || "暂无摘要"}</p>
            <p>
              作者：{row.writer || "—"} · 时间：{row.newsTime || "—"}
            </p>
            <div className="flex flex-wrap gap-3">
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
                <p className="mb-1 text-muted-foreground">
                  {field === "tags" ? "标签" : "NTags"}
                </p>
                <div className="flex flex-wrap gap-1">
                  {row[field].map((tag, i) => (
                    <Badge key={i} variant="secondary">
                      {tag}
                    </Badge>
                  ))}
                  {!row[field].length && "—"}
                </div>
              </div>
            ))}
            <div>
              <p className="text-muted-foreground">推荐信息</p>
              <p>{row.commentRecommand || "—"}</p>
              {row.commentPromote.map((comment, i) => (
                <p key={i}>{comment}</p>
              ))}
            </div>
            <Button
              variant="link"
              className="h-auto justify-start whitespace-normal p-0 text-left break-all"
              disabled={!row.sourceUrl}
              onClick={() => void open(row.sourceUrl!)}
            >
              {row.sourceUrl || "无来源链接"}
            </Button>
          </div>
        )}
      </div>
      <footer className="mobile-article-actions flex items-center gap-1">
        <Button variant="outline" disabled={busy} onClick={onEdit}>
          编辑
        </Button>
        {onReview && (
          <Button variant="outline" disabled={busy} onClick={onReview}>
            审核
          </Button>
        )}
        {view === "quality" && (
          <Button variant="outline" disabled={busy} onClick={onPromote}>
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
      </footer>
    </article>
  );
}
