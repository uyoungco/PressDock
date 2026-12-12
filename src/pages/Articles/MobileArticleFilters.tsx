import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
  DialogHeader,
  DialogFooter,
} from "@/components/ui/dialog";
import { SearchableSelect } from "@/components/common/SearchableSelect";
import { defaultQuery } from "@/features/cms-articles/service";

import type { useMobileArticles } from "./useMobileArticles";
export function MobileArticleFilters({
  controller,
}: {
  controller: ReturnType<typeof useMobileArticles>;
}) {
  const {
    filterOpen,
    setFilterOpen,
    setFilterContainer,
    submit,
    draft,
    applied,
    actions,
    setDraft,
    filterContainer,
    classesError,
    classes,
    authorVisible,
    view,
    filterError,
    retryClasses,
  } = controller;
  return (
    <Dialog open={filterOpen} onOpenChange={setFilterOpen}>
      <DialogContent
        ref={setFilterContainer}
        data-article-dialog="filter"
        showCloseButton={false}
      >
        <DialogHeader>
          <div className="flex items-center gap-2">
            <Button
              variant="ghost"
              size="icon"
              aria-label="返回文章列表"
              onClick={() => setFilterOpen(false)}
            >
              <ArrowLeft />
            </Button>
            <DialogTitle>筛选文章</DialogTitle>
          </div>
          <DialogDescription>
            搜索后应用条件；返回会保留尚未提交的输入。
          </DialogDescription>
        </DialogHeader>
        <ScrollArea
          className="flex-1"
          viewportProps={{ className: "overscroll-contain px-1" }}
        >
          <form
            id="mobile-article-filter"
            aria-label="文章筛选"
            onSubmit={(event) => {
              event.preventDefault();
              submit({ ...draft, current: 1, pagesize: applied.pagesize });
            }}
          >
            <fieldset disabled={actions.busy}>
              <FieldGroup className="flex flex-col gap-3.5">
                <Field>
                  <FieldLabel htmlFor="article-title">标题</FieldLabel>
                  <Input
                    id="article-title"
                    placeholder="输入标题关键词"
                    value={draft.title}
                    onChange={(event) =>
                      setDraft({ ...draft, title: event.target.value })
                    }
                  />
                </Field>
                <div className="grid grid-cols-2 items-end gap-3">
                  <Field>
                    <FieldLabel htmlFor="article-id">ID</FieldLabel>
                    <Input
                      id="article-id"
                      type="number"
                      min={1}
                      step={1}
                      inputMode="numeric"
                      placeholder="文章 ID"
                      value={draft.id ?? ""}
                      onChange={(event) =>
                        setDraft({
                          ...draft,
                          id: event.target.value
                            ? Number(event.target.value)
                            : null,
                        })
                      }
                    />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="article-class">分类</FieldLabel>
                    <SearchableSelect
                      portalContainer={filterContainer}
                      id="article-class"
                      value={
                        draft.classid === null ? "" : String(draft.classid)
                      }
                      disabled={!!classesError || !classes.length}
                      options={[
                        { value: "", label: "全部分类" },
                        ...classes.map((value) => ({
                          value: String(value.id),
                          label: value.name,
                        })),
                      ]}
                      onValueChange={(value) =>
                        setDraft({
                          ...draft,
                          classid: value ? Number(value) : null,
                        })
                      }
                    />
                  </Field>
                </div>
                <Field>
                  <FieldLabel htmlFor="article-start">开始日期</FieldLabel>
                  <Input
                    id="article-start"
                    type="date"
                    value={draft.start}
                    onChange={(event) =>
                      setDraft({ ...draft, start: event.target.value })
                    }
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="article-end">结束日期</FieldLabel>
                  <Input
                    id="article-end"
                    type="date"
                    value={draft.end}
                    onChange={(event) =>
                      setDraft({ ...draft, end: event.target.value })
                    }
                  />
                </Field>
                {authorVisible && (
                  <Field>
                    <FieldLabel htmlFor="article-author">作者</FieldLabel>
                    <Input
                      id="article-author"
                      placeholder="输入署名作者"
                      value={draft.author}
                      onChange={(event) =>
                        setDraft({ ...draft, author: event.target.value })
                      }
                    />
                  </Field>
                )}
                <div className="flex flex-wrap items-center gap-5 pt-1">
                  {authorVisible && (
                    <label className="flex min-h-11 items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        className="size-4 accent-primary"
                        checked={draft.editor}
                        onChange={(event) =>
                          setDraft({ ...draft, editor: event.target.checked })
                        }
                      />
                      editor
                    </label>
                  )}
                  {view === "quality" && (
                    <label className="flex min-h-11 items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        className="size-4 accent-primary"
                        checked={draft.nubia}
                        onChange={(event) =>
                          setDraft({ ...draft, nubia: event.target.checked })
                        }
                      />
                      努比亚
                    </label>
                  )}
                </div>
              </FieldGroup>
            </fieldset>
            {filterError && (
              <p role="alert" className="mt-2 text-sm text-destructive">
                {filterError}
              </p>
            )}
            {classesError && (
              <div
                role="alert"
                className="mt-2 flex items-center gap-2 text-sm text-destructive"
              >
                分类加载失败：{classesError}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={retryClasses}
                >
                  重试分类
                </Button>
              </div>
            )}
          </form>
        </ScrollArea>
        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => {
              const query = {
                ...defaultQuery(view),
                pagesize: applied.pagesize,
              };
              setDraft(query);
              submit(query);
            }}
          >
            重置
          </Button>
          <Button type="submit" form="mobile-article-filter">
            搜索
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
