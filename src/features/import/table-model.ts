import type { PreferenceColumn } from "@/hooks/use-column-preferences";
import type { HarvestJob } from "./contracts";

// 保留列 ID 与存储键；未调整过的列才使用新的布局宽度。
export const importColumns: PreferenceColumn[] = [
  {
    id: "title",
    label: "新闻内容",
    size: 176,
    minSize: 176,
    maxSize: 1400,
    enableHiding: false,
  },
  {
    id: "status",
    label: "状态",
    size: 248,
    minSize: 136,
    maxSize: 640,
    enableHiding: false,
  },
  {
    id: "actions",
    label: "操作",
    size: 272,
    minSize: 180,
    maxSize: 640,
    enableHiding: false,
  },
];

export const needsHarvestAttention = (job: HarvestJob) =>
  [
    "waitingUser",
    "waitingLogin",
    "failed",
    "interrupted",
    "submissionUnknown",
  ].includes(job.status);

export type HarvestConfirmation =
  "confirmSubmitted" | "confirmNotSubmitted" | "delete";

export interface HarvestJobCapabilities {
  waitingUser: boolean;
  canSelectTab: boolean;
  canVerifySource: boolean;
  canCancel: boolean;
  canRetry: boolean;
  canDelete: boolean;
  canConfirmSubmission: boolean;
}

/** 桌面端与移动端共用的任务操作判断；各端自行决定按钮布局与归组。 */
export function harvestJobCapabilities(
  job: HarvestJob,
): HarvestJobCapabilities {
  const waitingUser = job.status === "waitingUser";
  const canSelectTab =
    waitingUser && job.sourceInteraction?.kind === "selectTab";
  return {
    waitingUser,
    canSelectTab,
    canVerifySource: waitingUser && !canSelectTab,
    canCancel:
      job.status === "queued" || job.status === "running" || waitingUser,
    canRetry: ["failed", "interrupted", "cancelled", "waitingLogin"].includes(
      job.status,
    ),
    canDelete: [
      "succeeded",
      "debugCompleted",
      "failed",
      "cancelled",
      "interrupted",
    ].includes(job.status),
    canConfirmSubmission: job.status === "submissionUnknown",
  };
}
