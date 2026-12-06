import { useMemo, type ComponentProps } from "react";
import { MoreHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
} from "@/components/ui/dropdown-menu";
import { Badge } from "@/components/ui/badge";
import { useDataTable } from "@/hooks/use-data-table";
import { useColumnPreferences } from "@/hooks/use-column-preferences";
import type { DataTableColumnDef } from "@/lib/data-table";
import { harvestStatus, type HarvestJob } from "@/features/import/contracts";
import { importColumns as columnPreferences } from "@/features/import/table-model";
import {
  ImportTitle,
  ImportStatus,
  ImportActions,
} from "@/features/import/ImportRecord";

import type { useImportController } from "./useImportController";
const pinnedEnd = ["actions"];
const statusVariants: Record<
  HarvestJob["status"],
  ComponentProps<typeof Badge>["variant"]
> = {
  queued: "warning",
  running: "warning",
  waitingUser: "warning",
  waitingLogin: "warning",
  succeeded: "success",
  debugCompleted: "secondary",
  failed: "destructive",
  cancelled: "secondary",
  interrupted: "secondary",
  submissionUnknown: "destructive",
};
const getRowId = (job: HarvestJob) => job.id;
export function useImportTable({
  android,
  act,
  busyId,
  jobs,
  layout,
  openSourceTabs,
  setConfirm,
}: Pick<
  ReturnType<typeof useImportController>,
  | "android"
  | "act"
  | "busyId"
  | "jobs"
  | "layout"
  | "openSourceTabs"
  | "setConfirm"
>) {
  const preferences = useColumnPreferences("import", columnPreferences);
  const columns = useMemo<DataTableColumnDef<HarvestJob>[]>(() => {
    if (!android)
      return [
        {
          ...columnPreferences[0],
          header: "新闻内容",
          meta: { label: "新闻内容" },
          cell: ({ row: { original: job } }) => <ImportTitle job={job} />,
        },
        {
          ...columnPreferences[1],
          size: layout === "wide" ? 248 : 208,
          header: "状态",
          meta: { label: "状态" },
          cell: ({ row: { original: job } }) => <ImportStatus job={job} />,
        },
        {
          ...columnPreferences[2],
          size: layout === "wide" ? 272 : 232,
          header: "操作",
          meta: { label: "操作" },
          cell: ({ row: { original: job } }) => (
            <ImportActions
              job={job}
              disabled={busyId !== null}
              onAction={act}
              onSelect={(selected) => openSourceTabs(selected.id)}
              onConfirm={(selected, action) =>
                setConfirm({ job: selected, action })
              }
            />
          ),
        },
      ];
    return [
      {
        ...columnPreferences[0],
        header: "标题",
        meta: { label: "标题" },
        cell: ({ row: { original: job } }) => <ImportTitle job={job} />,
      },
      {
        ...columnPreferences[1],
        header: "状态",
        meta: { label: "状态" },
        cell: ({ row: { original: job } }) => (
          <div className="flex flex-col items-start gap-2">
            <Badge variant={statusVariants[job.status]}>
              {harvestStatus(job)}
            </Badge>
            {job.error && (
              <p className="text-xs break-words text-muted-foreground">
                {job.error}
              </p>
            )}
            {job.warnings.map((warning, index) => (
              <p
                key={index}
                className="text-xs break-words text-muted-foreground"
              >
                {warning}
              </p>
            ))}
          </div>
        ),
      },
      {
        ...columnPreferences[2],
        header: "操作",
        meta: { label: "操作" },
        cell: ({ row: { original: job } }) => (
          <div className="flex flex-wrap gap-1">
            {job.status === "waitingUser" &&
              job.sourceInteraction?.kind === "selectTab" && (
                <Button
                  variant="outline"
                  size="xs"
                  disabled={busyId === job.id}
                  onClick={() => openSourceTabs(job.id)}
                >
                  选择标签页
                </Button>
              )}
            {job.status === "waitingUser" &&
              job.sourceInteraction?.kind !== "selectTab" && (
                <>
                  <Button
                    variant="outline"
                    size="xs"
                    disabled={busyId === job.id}
                    onClick={() => void act(job, "show")}
                  >
                    {job.sourceMode === "cdp"
                      ? "打开浏览器标签页"
                      : "打开来源窗口"}
                  </Button>
                  <Button
                    variant="outline"
                    size="xs"
                    disabled={busyId === job.id}
                    onClick={() => void act(job, "resume")}
                  >
                    验证完成，继续
                  </Button>
                </>
              )}
            {["queued", "running", "waitingUser"].includes(job.status) && (
              <Button
                variant="ghost"
                size="xs"
                disabled={busyId === job.id}
                onClick={() => void act(job, "cancel")}
              >
                取消
              </Button>
            )}
            {["failed", "interrupted", "cancelled", "waitingLogin"].includes(
              job.status,
            ) && (
              <Button
                variant="outline"
                size="xs"
                disabled={busyId === job.id}
                onClick={() => void act(job, "retry")}
              >
                重试
              </Button>
            )}
            {/* 仅终态显示删除；后端仍原子校验状态，避免与重试并发删除任务。 */}
            {[
              "succeeded",
              "debugCompleted",
              "failed",
              "cancelled",
              "interrupted",
            ].includes(job.status) && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`${job.title || job.url}，更多操作`}
                    disabled={busyId !== null}
                  >
                    <MoreHorizontal />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuGroup>
                    <DropdownMenuItem
                      variant="destructive"
                      onSelect={() => setConfirm({ job, action: "delete" })}
                    >
                      删除记录
                    </DropdownMenuItem>
                  </DropdownMenuGroup>
                </DropdownMenuContent>
              </DropdownMenu>
            )}
            {job.status === "submissionUnknown" && (
              <>
                <Button
                  variant="outline"
                  size="xs"
                  disabled={busyId === job.id}
                  onClick={() =>
                    setConfirm({ job, action: "confirmSubmitted" })
                  }
                >
                  已核对：CMS 已添加
                </Button>
                <Button
                  variant="outline"
                  size="xs"
                  disabled={busyId === job.id}
                  onClick={() =>
                    setConfirm({ job, action: "confirmNotSubmitted" })
                  }
                >
                  已核对：CMS 未添加
                </Button>
              </>
            )}
          </div>
        ),
      },
    ];
  }, [act, busyId, android, layout, openSourceTabs, setConfirm]);
  const table = useDataTable({
    data: jobs,
    columns,
    preferences,
    getRowId,
    pinnedEnd,
  });
  return table;
}
