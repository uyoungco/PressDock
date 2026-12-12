import { BookOpenIcon, SeparatorHorizontalIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { cn } from "@/lib/utils";

export type EditorOutlinePage = {
  from: number;
  to: number;
  characters: number;
  excerpt: string;
  images: number;
};

export type EditorWorkspaceSnapshot = {
  pages: EditorOutlinePage[];
  totalCharacters: number;
  canInsertBreak: boolean;
  protectedMode: boolean;
  locatePage: (position: number) => void;
  insertPageBreak: () => void;
  openPagination: () => void;
};

export function EditorOutlinePanel({
  workspace,
  activePage,
  locked,
  onSelectPage,
}: {
  workspace: EditorWorkspaceSnapshot | null;
  activePage: number;
  locked: boolean;
  onSelectPage: (index: number, position: number) => void;
}) {
  const pages = workspace?.pages ?? [];
  const totalCharacters = workspace?.totalCharacters ?? 0;
  const averageCharacters = pages.length
    ? Math.round(totalCharacters / pages.length)
    : 0;
  const disabled = locked || !workspace || workspace.protectedMode;

  return (
    <div className="article-outline-panel">
      <ScrollArea
        className="min-h-0 flex-1"
        viewportProps={{
          "aria-label": "分页大纲",
          tabIndex: 0,
          className: "overscroll-contain",
        }}
      >
        <div className="article-outline-body">
          <div className="article-outline-stats">
            <div className="article-outline-stat">
              <span className="article-outline-stat-label">总页数</span>
              <strong className="article-outline-stat-value">
                {pages.length}
              </strong>
            </div>
            <div className="article-outline-stat">
              <span className="article-outline-stat-label">总字数</span>
              <strong className="article-outline-stat-value">
                {totalCharacters}
              </strong>
            </div>
            <div className="article-outline-stat">
              <span className="article-outline-stat-label">均页字数</span>
              <strong className="article-outline-stat-value">
                {averageCharacters}
              </strong>
            </div>
          </div>

          <div className="article-section-head">
            <span className="article-section-title">逐页结构（点击定位）</span>
            <span className="article-section-meta">建议 100–400 字/页</span>
          </div>

          {workspace?.protectedMode ? (
            <p className="article-outline-empty">
              正文处于保护模式，分页大纲与分页调整暂不可用。
            </p>
          ) : pages.length ? (
            <div className="article-outline-list" role="list">
              {pages.map((page, index) => {
                const outOfRange =
                  page.characters < 80 || page.characters > 420;
                return (
                  <button
                    key={`${page.from}-${index}`}
                    type="button"
                    role="listitem"
                    className={cn(
                      "article-outline-item",
                      index === activePage && "is-active",
                    )}
                    disabled={disabled}
                    onClick={() => onSelectPage(index, page.from)}
                  >
                    <span className="article-outline-item-head">
                      <span className="article-outline-page-no">
                        第 {String(index + 1).padStart(2, "0")} 页
                      </span>
                      <span className="article-outline-chars">
                        <span
                          className={cn(
                            "article-outline-dot",
                            outOfRange && "is-warn",
                          )}
                          aria-hidden="true"
                        />
                        {page.characters} 字
                        {page.images > 0 ? ` · ${page.images} 图` : ""}
                      </span>
                    </span>
                    <span className="article-outline-excerpt">
                      {page.excerpt}
                    </span>
                  </button>
                );
              })}
            </div>
          ) : (
            <p className="article-outline-empty">正在读取正文分页结构…</p>
          )}
        </div>
      </ScrollArea>

      <div className="article-outline-footer">
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="w-full"
          disabled={disabled || !workspace?.canInsertBreak}
          onClick={() => workspace?.insertPageBreak()}
        >
          <SeparatorHorizontalIcon data-icon="inline-start" />
          在当前段落后插入分页
        </Button>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          className="article-outline-assistant-btn w-full"
          disabled={disabled}
          onClick={() => workspace?.openPagination()}
        >
          <BookOpenIcon data-icon="inline-start" />
          打开分页助手
        </Button>
      </div>
    </div>
  );
}
