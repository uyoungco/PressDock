import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpToLine,
  ChevronLeft,
  ChevronRight,
  Eye,
  MoreHorizontal,
  Plus,
  RefreshCw,
  SlidersHorizontal,
  Trash2,
  X,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
} from "@/components/ui/dropdown-menu";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import {
  Sheet,
  SheetContent,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import { MaterialImage } from "./MaterialImage";
import { pageSizes } from "@/types/cms";
import type { useChannelController } from "./use-channel-controller";

function relativeDate(offsetDays: number) {
  const date = new Date();
  date.setDate(date.getDate() + offsetDays);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function MobileChannelView({
  controller: c,
}: {
  controller: ReturnType<typeof useChannelController>;
}) {
  const [filterOpen, setFilterOpen] = useState(false);
  const [selection, setSelection] = useState<"channel" | "subchannel" | null>(
    null,
  );
  const [search, setSearch] = useState("");
  const rows = c.actions.sorted ?? c.matchingResult?.data ?? [];
  const options =
    selection === "channel" ? c.groups.map((g) => g.channel) : c.subchannels;
  const choices = [
    "",
    ...new Set([
      ...options,
      ...(selection && c.draft[selection] ? [c.draft[selection]] : []),
    ]),
  ].filter(
    (value) =>
      !search || value.toLocaleLowerCase().includes(search.toLocaleLowerCase()),
  );
  const activeChips = [
    c.applied.channel
      ? {
          key: "channel" as const,
          label: c.applied.channel,
          removeLabel: "清除渠道筛选",
        }
      : null,
    c.applied.subchannel
      ? {
          key: "subchannel" as const,
          label: c.applied.subchannel,
          removeLabel: "清除子渠道筛选",
        }
      : null,
    c.applied.publishdate
      ? {
          key: "publishdate" as const,
          label: c.applied.publishdate,
          removeLabel: "清除日期筛选",
        }
      : null,
  ].filter((item): item is NonNullable<typeof item> => item !== null);
  const filterCount = activeChips.length;
  const closeFilter = () => {
    setFilterOpen(false);
    setSelection(null);
    setSearch("");
    c.setDraft(c.applied);
  };
  const removeFilter = (key: "channel" | "subchannel" | "publishdate") => {
    const next = {
      ...c.applied,
      [key]: "",
      ...(key === "channel" ? { subchannel: "" } : {}),
      current: 1,
    };
    c.setDraft(next);
    c.submit(next);
  };
  const today = relativeDate(0);
  const yesterday = relativeDate(-1);

  return (
    <section
      data-slot="mobile-channels"
      className="flex min-h-0 flex-1 flex-col bg-background [&_[data-slot=button]]:min-h-11!"
      aria-label="渠道素材管理"
    >
      <div
        data-slot="mobile-channel-toolbar"
        className="flex shrink-0 flex-col gap-2 border-b bg-card px-3 py-2"
      >
        <div className="flex items-center gap-1.5">
          {c.actions.sorting ? (
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <span className="inline-flex items-center rounded-md bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary">
                排序模式
              </span>
              <span className="min-w-0 truncate text-xs text-muted-foreground">
                调整当前页顺位后保存
              </span>
            </div>
          ) : (
            <>
              <Button
                variant={filterCount ? "secondary" : "outline"}
                disabled={c.locked}
                className="shrink-0 px-3"
                onClick={() => {
                  c.setDraft(c.applied);
                  setFilterOpen(true);
                }}
              >
                <SlidersHorizontal data-icon="inline-start" />
                筛选 {filterCount || ""}
              </Button>
              <Button
                variant="ghost"
                size="icon"
                aria-label="刷新素材列表"
                disabled={c.locked || c.list.isFetching}
                onClick={c.refresh}
              >
                <RefreshCw
                  data-icon="inline-start"
                  className={c.list.isFetching ? "animate-spin" : undefined}
                />
              </Button>
              <Button
                variant="ghost"
                title={c.sortReason || undefined}
                aria-describedby={
                  c.sortReason ? "mobile-sort-reason" : undefined
                }
                disabled={c.actions.busy || !!c.sortReason}
                onClick={() => c.actions.startSort(rows)}
              >
                排序
              </Button>
              {c.sortReason && (
                <span id="mobile-sort-reason" className="sr-only">
                  {c.sortReason}
                </span>
              )}
              <Button
                className="ml-auto shrink-0 px-3.5"
                disabled={c.locked}
                onClick={c.actions.create}
              >
                <Plus data-icon="inline-start" />
                新增
              </Button>
            </>
          )}
        </div>

        {!c.actions.sorting && activeChips.length > 0 && (
          <div
            data-slot="mobile-channel-conditions"
            className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5"
            aria-label="已应用条件"
          >
            {activeChips.map((chip) => (
              <span
                key={chip.key}
                className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full border border-primary/25 bg-primary/8 pl-2.5 pr-1 text-xs font-medium text-primary"
              >
                <span className="max-w-40 truncate">{chip.label}</span>
                <button
                  type="button"
                  disabled={c.locked}
                  aria-label={chip.removeLabel}
                  onClick={() => removeFilter(chip.key)}
                  className="inline-flex size-6 min-h-0! min-w-0! items-center justify-center rounded-full text-primary/80 hover:bg-primary/15"
                >
                  <X className="size-3.5" />
                </button>
              </span>
            ))}
          </div>
        )}
      </div>

      <div
        ref={c.listViewport}
        role="region"
        aria-label="渠道素材内容"
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-3"
      >
        {c.actions.hasRetainedDraft && !c.actions.sorting && (
          <div className="mb-3 flex items-center justify-between gap-3 rounded-xl border border-l-[3px] border-l-primary bg-card p-3">
            <div className="min-w-0">
              <p className="text-sm font-medium">本机有未保存的素材草稿</p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                点击恢复上次编辑内容，保存后才会提交。
              </p>
            </div>
            <Button
              variant="secondary"
              className="shrink-0"
              onClick={c.actions.resumeDraft}
            >
              继续本机草稿
            </Button>
          </div>
        )}

        {(c.error || c.groupsError) && (
          <Alert variant="destructive" className="mb-3">
            <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
              <span>{c.error || c.groupsError}</span>
              <Button
                variant="outline"
                onClick={() => {
                  c.refresh();
                  void c.groupQuery.refetch();
                }}
              >
                重试
              </Button>
            </AlertDescription>
          </Alert>
        )}

        {c.loading && (
          <p role="status" className="p-4 text-sm text-muted-foreground">
            正在加载素材…
          </p>
        )}

        {!c.loading && !c.error && !rows.length && (
          <p className="py-10 text-center text-sm text-muted-foreground">
            暂无符合条件的素材
          </p>
        )}

        <ul className="flex flex-col gap-2.5">
          {rows.map((row, i) =>
            c.actions.sorting ? (
              <li
                key={row.id}
                data-material-id={row.id}
                data-slot="mobile-channel-reorder-item"
                className="flex items-center gap-2.5 rounded-xl border bg-card p-2.5"
              >
                <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-xs font-semibold tabular-nums text-primary">
                  {i + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="line-clamp-2 text-sm font-medium leading-snug">
                    {row.title || "无标题"}
                  </p>
                  <p className="mt-0.5 truncate text-xs tabular-nums text-muted-foreground">
                    第 {i + 1} 位
                    {row.publishDate
                      ? ` · ${row.publishDate.slice(0, 10)}`
                      : ""}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <Button
                    variant="outline"
                    size="icon"
                    aria-label="置顶"
                    disabled={c.actions.busy || i === 0}
                    onClick={() => c.actions.move(row.id, rows[0].id)}
                  >
                    <ArrowUpToLine className="size-4" />
                  </Button>
                  <Button
                    variant="outline"
                    size="icon"
                    aria-label="上移"
                    disabled={c.actions.busy || i === 0}
                    onClick={() => c.actions.move(row.id, rows[i - 1].id)}
                  >
                    <ArrowUp className="size-4" />
                  </Button>
                  <Button
                    variant="outline"
                    size="icon"
                    aria-label="下移"
                    disabled={c.actions.busy || i === rows.length - 1}
                    onClick={() => c.actions.move(row.id, rows[i + 1].id)}
                  >
                    <ArrowDown className="size-4" />
                  </Button>
                </div>
              </li>
            ) : (
              <li
                key={row.id}
                data-material-id={row.id}
                data-slot="mobile-channel-item"
                data-selected={c.selected?.id === row.id || undefined}
                className="mobile-channel-card overflow-hidden rounded-xl border bg-card"
              >
                <div className="flex items-start gap-3 p-3">
                  <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                    <button
                      type="button"
                      className="min-h-11! text-left text-[15px] font-medium leading-snug text-foreground"
                      onClick={() => c.setSelected(row)}
                      disabled={c.locked}
                    >
                      <span className="line-clamp-2">
                        {row.title || "无标题"}
                      </span>
                    </button>
                    <p className="break-words text-xs text-muted-foreground">
                      {[row.channel, row.subChannel]
                        .filter(Boolean)
                        .join(" · ")}
                      {row.publishDate && (
                        <span className="inline-block tabular-nums whitespace-nowrap">
                          {" · "}
                          {row.publishDate.slice(0, 10)}
                        </span>
                      )}
                    </p>
                  </div>
                  <div
                    data-slot="mobile-material-images"
                    className="relative shrink-0"
                  >
                    <MaterialImage
                      compact
                      url={row.titlePic}
                      label="主图"
                      onPreview={() => c.setSelected(row)}
                    />
                    {row.titlePic2 && (
                      <span className="pointer-events-none absolute right-1 bottom-1 rounded bg-black/70 px-1.5 py-0.5 text-[10px] font-medium text-white">
                        2图
                      </span>
                    )}
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2 border-t bg-muted/20 px-3 py-1.5">
                  <span className="min-w-0 truncate text-xs tabular-nums text-muted-foreground">
                    #{row.id}
                    {row.writer ? ` · ${row.writer}` : ""}
                  </span>
                  <div className="flex shrink-0 items-center gap-1">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={c.locked}
                      onClick={() => void c.actions.beginEdit(row)}
                    >
                      编辑
                    </Button>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`素材 ${row.id} 更多操作`}
                          disabled={c.locked}
                        >
                          <MoreHorizontal />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuGroup>
                          <DropdownMenuItem onSelect={() => c.setSelected(row)}>
                            <Eye />
                            查看详情
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            variant="destructive"
                            onSelect={() => c.actions.requestDelete(row)}
                          >
                            <Trash2 />
                            删除素材
                          </DropdownMenuItem>
                        </DropdownMenuGroup>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                </div>
              </li>
            ),
          )}
        </ul>
      </div>

      {c.actions.sorting ? (
        <div
          data-slot="mobile-channel-sort-footer"
          className="flex shrink-0 items-center gap-2 border-t bg-card px-3 py-2"
        >
          <Button
            variant="outline"
            className="flex-1"
            disabled={c.actions.busy}
            onClick={c.actions.cancelSort}
          >
            取消排序
          </Button>
          <Button
            className="flex-[2]"
            disabled={c.actions.busy}
            onClick={() => void c.actions.saveOrder()}
          >
            保存当前页排序
          </Button>
        </div>
      ) : (
        <div
          data-slot="mobile-pagination"
          className="flex shrink-0 items-center justify-between gap-2 border-t bg-card px-3 py-2"
          aria-label="素材分页"
        >
          <Button
            size="sm"
            variant="outline"
            disabled={c.locked || c.loading || c.applied.current <= 1}
            onClick={() =>
              c.submit({ ...c.applied, current: c.applied.current - 1 })
            }
          >
            <ChevronLeft className="size-4" />
            上一页
          </Button>
          <label className="flex min-w-0 items-center gap-1.5 rounded-lg bg-muted/60 px-2.5 py-1 text-xs font-medium tabular-nums text-muted-foreground">
            <span>第 {c.applied.current} 页</span>
            <span aria-hidden>·</span>
            <select
              aria-label="每页条数"
              className="min-h-8! min-w-0 max-w-full bg-transparent text-xs font-medium text-foreground focus:outline-none"
              value={c.applied.pagesize}
              disabled={c.locked}
              onChange={(e) =>
                c.submit({
                  ...c.applied,
                  current: 1,
                  pagesize: Number(e.target.value) as typeof c.applied.pagesize,
                })
              }
            >
              {pageSizes.map((n) => (
                <option key={n} value={n}>
                  {n} 条/页
                </option>
              ))}
            </select>
          </label>
          <Button
            size="sm"
            variant="outline"
            disabled={
              c.locked || c.loading || !!c.error || !c.matchingResult || c.end
            }
            onClick={() =>
              c.submit({ ...c.applied, current: c.applied.current + 1 })
            }
          >
            下一页
            <ChevronRight className="size-4" />
          </Button>
        </div>
      )}

      <Sheet
        open={filterOpen}
        onOpenChange={(open) => {
          if (!open) closeFilter();
        }}
      >
        <SheetContent
          side="bottom"
          data-mobile-sheet="filter"
          className="flex max-h-[88dvh] flex-col overflow-hidden rounded-t-2xl p-4 pb-[max(1rem,env(safe-area-inset-bottom))] [&_button]:min-h-11! [&_input]:min-h-11! [&_[data-slot=sheet-close]]:min-w-11!"
          onEscapeKeyDown={(e) => {
            if (selection) {
              e.preventDefault();
              setSelection(null);
              setSearch("");
            }
          }}
        >
          <div
            aria-hidden
            className="mx-auto mb-2 h-1 w-9 shrink-0 rounded-full bg-border"
          />
          <div className="flex shrink-0 flex-col gap-1 pr-12">
            <SheetTitle>
              {selection
                ? `选择${selection === "channel" ? "渠道" : "子渠道"}`
                : "筛选渠道素材"}
            </SheetTitle>
            <SheetDescription>
              {selection ? "选择后返回筛选。" : "设置条件后点击应用。"}
            </SheetDescription>
          </div>
          {selection ? (
            <>
              <Button
                variant="outline"
                className="mt-2 h-11 shrink-0"
                onClick={() => {
                  setSelection(null);
                  setSearch("");
                }}
              >
                返回筛选
              </Button>
              <Input
                aria-label="搜索选项"
                placeholder={`搜索${selection === "channel" ? "渠道" : "子渠道"}名称`}
                className="h-11 shrink-0"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <div
                role="listbox"
                aria-label="可选条件"
                className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto"
              >
                {choices.map((value) => (
                  <Button
                    key={value}
                    role="option"
                    aria-selected={c.draft[selection] === value}
                    variant={
                      c.draft[selection] === value ? "secondary" : "ghost"
                    }
                    className="h-auto min-h-11 justify-start whitespace-normal text-left"
                    onClick={() => {
                      c.setDraft({
                        ...c.draft,
                        [selection]: value,
                        ...(selection === "channel" ? { subchannel: "" } : {}),
                      });
                      setSelection(null);
                      setSearch("");
                    }}
                  >
                    {value || "全部"}
                  </Button>
                ))}
                {!choices.length && (
                  <p className="py-6 text-center text-sm text-muted-foreground">
                    未找到匹配项
                  </p>
                )}
              </div>
            </>
          ) : (
            <>
              <div className="mt-2 min-h-0 flex-1 overflow-y-auto">
                <FieldGroup>
                  <Field>
                    <FieldLabel>渠道</FieldLabel>
                    <Button
                      className="h-auto min-h-11 justify-start whitespace-normal text-left"
                      variant="outline"
                      disabled={c.groupsLoading || !!c.groupsError}
                      onClick={() => setSelection("channel")}
                    >
                      {c.draft.channel || "全部渠道"}
                    </Button>
                  </Field>
                  <Field>
                    <FieldLabel>子渠道</FieldLabel>
                    <Button
                      className="h-auto min-h-11 justify-start whitespace-normal text-left"
                      variant="outline"
                      disabled={
                        !c.draft.channel || c.groupsLoading || !!c.groupsError
                      }
                      onClick={() => setSelection("subchannel")}
                    >
                      {c.draft.subchannel || "全部子渠道"}
                    </Button>
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="mobile-publish-date">
                      发布日期
                    </FieldLabel>
                    <div className="mb-1.5 flex flex-wrap gap-1.5">
                      {[
                        { label: "今天", value: today },
                        { label: "昨天", value: yesterday },
                        { label: "不限日期", value: "" },
                      ].map((preset) => (
                        <Button
                          key={preset.label}
                          type="button"
                          size="sm"
                          variant={
                            c.draft.publishdate === preset.value
                              ? "secondary"
                              : "outline"
                          }
                          className="min-h-9! rounded-full px-3 text-xs"
                          onClick={() =>
                            c.setDraft({
                              ...c.draft,
                              publishdate: preset.value,
                            })
                          }
                        >
                          {preset.label}
                        </Button>
                      ))}
                    </div>
                    <Input
                      id="mobile-publish-date"
                      type="date"
                      className="h-11"
                      value={c.draft.publishdate}
                      onChange={(e) =>
                        c.setDraft({ ...c.draft, publishdate: e.target.value })
                      }
                    />
                  </Field>
                </FieldGroup>
              </div>
              <div className="mt-3 flex shrink-0 gap-2 border-t pt-3">
                <Button
                  variant="outline"
                  className="h-11 flex-1"
                  onClick={() =>
                    c.setDraft({
                      ...c.applied,
                      channel: "",
                      subchannel: "",
                      publishdate: "",
                      current: 1,
                    })
                  }
                >
                  清空
                </Button>
                <Button
                  className="h-11 flex-[2]"
                  onClick={() => {
                    c.submit({ ...c.draft, current: 1 });
                    setFilterOpen(false);
                  }}
                >
                  应用筛选
                </Button>
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>
    </section>
  );
}
