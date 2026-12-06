import { Download, LoaderCircle, RefreshCw, Settings2 } from "lucide-react";
import { Link } from "react-router-dom";
import { FlexRender } from "@tanstack/react-table";
import { cn } from "@/lib/utils";
import { LoadState } from "@/components/common/LoadState";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { localCollectionDate } from "@/features/import/contracts";

import type { useImportController } from "./useImportController";
import type { useImportTable } from "./useImportTable";

export function MobileImportWorkspace({
  controller,
  table,
}: {
  controller: ReturnType<typeof useImportController>;
  table: ReturnType<typeof useImportTable>;
}) {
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
  return (
    <section
      data-slot="mobile-import"
      className="flex min-h-0 min-w-0 flex-1 flex-col gap-2"
    >
      <form onSubmit={submit} className="shrink-0">
        <FieldGroup>
          <Field data-invalid={!!inputError}>
            <FieldLabel htmlFor="article-url" className="sr-only">
              文章链接
            </FieldLabel>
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
              <Button type="submit" disabled={busy} className="h-11 shrink-0">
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
            </div>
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
      <div className="flex shrink-0 items-center gap-2">
        <label htmlFor="harvest-date" className="shrink-0 text-sm">
          采集记录
        </label>
        <Input
          id="harvest-date"
          type="date"
          value={date}
          onChange={(event) => {
            if (event.target.value) setDate(event.target.value);
          }}
          className="h-11 min-w-0 flex-1"
        />
        <Button
          variant="outline"
          size="icon"
          className="size-11 shrink-0"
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
          className="size-11 shrink-0"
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
        role="region"
        aria-label="采集记录"
        tabIndex={0}
        data-slot="import-records"
        className="flex min-h-0 min-w-0 flex-1 flex-col gap-3 overflow-y-auto overscroll-contain pb-2"
      >
        <p className="text-xs text-muted-foreground">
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
        {!loading && !error && !jobs.length && (
          <p
            role="status"
            className="py-8 text-center text-sm text-muted-foreground"
          >
            {date === localCollectionDate()
              ? "今天暂无采集记录"
              : "该日期暂无采集记录"}
          </p>
        )}
        {table.getRowModel().rows.map((row) => (
          <div
            key={row.id}
            data-slot="mobile-import-record"
            className="shrink-0"
          >
            <div className="flex min-w-0 flex-col gap-3 p-3">
              <article
                aria-label={row.original.title || row.original.url}
                className="flex min-w-0 flex-col gap-3"
              >
                {row.getVisibleCells().map((cell) => (
                  <div key={cell.id} className="min-w-0">
                    <FlexRender cell={cell} />
                  </div>
                ))}
              </article>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
