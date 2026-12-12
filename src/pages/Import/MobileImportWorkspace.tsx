import { useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  ClipboardPaste,
  Download,
  LoaderCircle,
  RefreshCw,
  Settings2,
} from "lucide-react";
import { Link } from "react-router-dom";
import { FlexRender } from "@tanstack/react-table";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { LoadState } from "@/components/common/LoadState";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import {
  localCollectionDate,
  type HarvestJob,
} from "@/features/import/contracts";

import type { useImportController } from "./useImportController";
import type { useImportTable } from "./useImportTable";

type StatusFilter = "all" | "attention" | "active" | "done";

function shiftDate(isoDate: string, deltaDays: number) {
  const parsed = new Date(`${isoDate}T12:00:00`);
  if (Number.isNaN(parsed.getTime())) return localCollectionDate();
  parsed.setDate(parsed.getDate() + deltaDays);
  const year = parsed.getFullYear();
  const month = String(parsed.getMonth() + 1).padStart(2, "0");
  const day = String(parsed.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function statusTone(status: HarvestJob["status"]) {
  if (status === "waitingUser") return "warning";
  if (
    status === "submissionUnknown" ||
    status === "failed" ||
    status === "interrupted"
  )
    return "danger";
  if (status === "queued" || status === "running") return "active";
  if (status === "succeeded") return "success";
  return "neutral";
}

function matchesFilter(job: HarvestJob, filter: StatusFilter) {
  if (filter === "all") return true;
  if (filter === "attention")
    return [
      "waitingUser",
      "submissionUnknown",
      "failed",
      "interrupted",
    ].includes(job.status);
  if (filter === "active")
    return job.status === "queued" || job.status === "running";
  return job.status === "succeeded";
}

export function MobileImportWorkspace({
  controller,
  table,
}: {
  controller: ReturnType<typeof useImportController>;
  table: ReturnType<typeof useImportTable>;
}) {
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const {
    jobs,
    input,
    url,
    setUrl,
    submit,
    busy,
    inputError,
    date,
    setDate,
    refresh,
    loading,
    error,
    notificationError,
    maintenanceWarning,
    fetching,
  } = controller;

  const visibleRows = table
    .getRowModel()
    .rows.filter((row) => matchesFilter(row.original, statusFilter));
  const counts = {
    all: jobs.length,
    attention: jobs.filter((j) => matchesFilter(j, "attention")).length,
    active: jobs.filter((j) => matchesFilter(j, "active")).length,
    done: jobs.filter((j) => matchesFilter(j, "done")).length,
  };

  async function pasteFromClipboard() {
    try {
      const text = await navigator.clipboard?.readText();
      if (text?.trim()) {
        setUrl(text.trim());
        input.current?.focus();
      } else {
        toast.info("剪贴板暂无链接内容");
      }
    } catch {
      toast.info("请长按输入框粘贴链接");
      input.current?.focus();
    }
  }

  return (
    <section
      data-slot="mobile-import"
      className="flex min-h-0 min-w-0 flex-1 flex-col gap-2.5 bg-background p-3 pb-0"
    >
      <form
        onSubmit={submit}
        className="shrink-0 rounded-xl border bg-card p-3"
      >
        <FieldGroup className="gap-2.5">
          <Field data-invalid={!!inputError} className="gap-2">
            <div className="flex items-center justify-between gap-2">
              <FieldLabel htmlFor="article-url" className="text-xs font-medium">
                文章链接
              </FieldLabel>
              <span className="text-[11px] text-muted-foreground">
                百家号 / mbd.baidu.com
              </span>
            </div>
            <div className="flex min-w-0 gap-2">
              <Input
                ref={input}
                id="article-url"
                type="url"
                inputMode="url"
                autoCapitalize="none"
                autoCorrect="off"
                value={url}
                onChange={(event) => setUrl(event.target.value)}
                placeholder="粘贴百家号或 mbd 文章链接"
                required
                disabled={busy}
                aria-invalid={!!inputError}
                aria-describedby={inputError ? "import-error" : undefined}
                className="h-11 min-w-0 flex-1"
              />
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                aria-label="粘贴链接"
                className="h-11 shrink-0 px-3"
                onClick={() => void pasteFromClipboard()}
              >
                <ClipboardPaste className="size-4" />
                粘贴
              </Button>
            </div>
            <Button type="submit" disabled={busy} className="h-11 w-full">
              {busy ? (
                <LoaderCircle
                  data-icon="inline-start"
                  className="animate-spin"
                />
              ) : (
                <Download data-icon="inline-start" />
              )}
              {busy ? "入队中" : "开始采集"}
            </Button>
            {inputError && (
              <p
                id="import-error"
                role="alert"
                className="text-sm break-words text-destructive"
              >
                {inputError}
              </p>
            )}
          </Field>
        </FieldGroup>
      </form>

      <div className="flex shrink-0 items-center gap-1.5">
        <label htmlFor="harvest-date" className="sr-only">
          采集记录
        </label>
        <div className="flex min-w-0 flex-1 items-center gap-1 rounded-xl border bg-card p-1">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-9 min-h-9! min-w-9! shrink-0"
            aria-label="前一天"
            onClick={() => setDate(shiftDate(date, -1))}
          >
            <ChevronLeft className="size-4" />
          </Button>
          <Input
            id="harvest-date"
            type="date"
            value={date}
            onChange={(event) => {
              if (event.target.value) setDate(event.target.value);
            }}
            className="h-9 min-h-9! min-w-0 flex-1 border-0 bg-transparent px-1 text-center text-sm shadow-none"
          />
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-9 min-h-9! min-w-9! shrink-0"
            aria-label="后一天"
            onClick={() => setDate(shiftDate(date, 1))}
          >
            <ChevronRight className="size-4" />
          </Button>
        </div>
        <Button
          variant="outline"
          size="icon"
          className="size-11 shrink-0 bg-card"
          aria-label="刷新采集记录"
          disabled={fetching}
          aria-busy={fetching}
          onClick={refresh}
        >
          <RefreshCw className={cn(fetching && "animate-spin")} />
        </Button>
        <Button
          asChild
          variant="outline"
          size="icon"
          className="size-11 shrink-0 bg-card"
        >
          <Link
            to="/settings?tab=harvest&returnTo=import"
            aria-label="采集设置"
          >
            <Settings2 />
          </Link>
        </Button>
      </div>

      <div
        className="no-scrollbar flex shrink-0 items-center gap-1.5 overflow-x-auto"
        role="tablist"
        aria-label="采集状态筛选"
      >
        {(
          [
            ["all", "全部", counts.all],
            ["attention", "需处理", counts.attention],
            ["active", "进行中", counts.active],
            ["done", "已添加", counts.done],
          ] as const
        ).map(([key, label, count]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={statusFilter === key}
            onClick={() => setStatusFilter(key)}
            className={cn(
              "inline-flex min-h-9! shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors",
              statusFilter === key
                ? "border-primary/30 bg-primary/10 text-primary"
                : "border-border bg-card text-muted-foreground",
            )}
          >
            <span>{label}</span>
            <span className="tabular-nums opacity-80">{count}</span>
          </button>
        ))}
      </div>

      <div
        role="region"
        aria-label="采集记录"
        tabIndex={0}
        data-slot="import-records"
        className="flex min-h-0 min-w-0 flex-1 flex-col gap-2.5 overflow-y-auto overscroll-contain pb-3"
      >
        <p className="px-0.5 text-xs text-muted-foreground">
          应用保持前台时执行；完成后添加 CMS。退到后台会中断，返回后可重试。
        </p>
        <LoadState loading={loading} error={error} retry={refresh} />
        {notificationError && (
          <p role="alert" className="text-sm break-words text-muted-foreground">
            {notificationError}
          </p>
        )}
        {maintenanceWarning && (
          <p role="alert" className="text-sm break-words text-muted-foreground">
            启动历史清理未完成：{maintenanceWarning}
          </p>
        )}
        {!loading && !error && !visibleRows.length && (
          <p
            role="status"
            className="rounded-xl border border-dashed bg-card/60 py-8 text-center text-sm text-muted-foreground"
          >
            {jobs.length
              ? "当前状态筛选下暂无记录"
              : date === localCollectionDate()
                ? "今天暂无采集记录"
                : "该日期暂无采集记录"}
          </p>
        )}
        {visibleRows.map((row) => {
          const tone = statusTone(row.original.status);
          return (
            <div
              key={row.id}
              data-slot="mobile-import-record"
              data-import-tone={tone}
              className={cn(
                "shrink-0 overflow-hidden rounded-xl border bg-card",
                tone === "warning" && "border-l-[3px] border-l-amber-500",
                tone === "danger" && "border-l-[3px] border-l-destructive",
                tone === "active" && "border-l-[3px] border-l-primary",
              )}
            >
              <div className="flex min-w-0 flex-col gap-2.5 p-3">
                <article
                  aria-label={row.original.title || row.original.url}
                  className="flex min-w-0 flex-col gap-2.5"
                >
                  {row.getVisibleCells().map((cell) => (
                    <div key={cell.id} className="min-w-0">
                      <FlexRender cell={cell} />
                    </div>
                  ))}
                </article>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
