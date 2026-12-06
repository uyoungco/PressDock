import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { isAndroid } from "@/lib/platform";
import { toast } from "sonner";
import { useAtom, useAtomValue } from "jotai";
import { useQueryClient } from "@tanstack/react-query";
import { useBusinessQuery, useQueryUser } from "@/hooks/use-business-query";
import {
  businessKeys,
  harvestDateAtom,
  harvestUrlAtom,
  harvestNotificationErrorAtom,
  harvestNotificationsReadyAtom,
  invalidateBusinessQueries,
} from "@/lib/query-runtime";
import { importService } from "@/features/import/service";
import {
  localCollectionDate,
  type HarvestJob,
  type HarvestAction,
} from "@/features/import/contracts";
import { importUrlSchema } from "@/types/article";
import { useImportLayout } from "@/features/import/use-import-layout";

const message = (reason: unknown) =>
  reason instanceof Error ? reason.message : "采集操作失败，请重试";

export function useImportController() {
  const android = isAndroid();
  const { ref: workspaceRef, layout } = useImportLayout(!android);
  const userId = useQueryUser();
  const client = useQueryClient();
  const [desktopUrl, setDesktopUrl] = useState("");
  const [draftUrl, setDraftUrl] = useAtom(harvestUrlAtom);
  const url = android ? draftUrl : desktopUrl;
  const setUrl = android ? setDraftUrl : setDesktopUrl;
  const [busy, setBusy] = useState(false);
  const [rememberedDate, rememberDate] = useAtom(harvestDateAtom);
  const today = localCollectionDate();
  const date =
    !rememberedDate || rememberedDate.date === rememberedDate.today
      ? today
      : rememberedDate.date;
  const setDate = (value: string) =>
    rememberDate({ date: value, today: localCollectionDate() });
  const notificationsReady = useAtomValue(harvestNotificationsReadyAtom);
  const list = useBusinessQuery(
    businessKeys.harvestDate(userId, date),
    () => importService.list(date),
    userId === 0 || notificationsReady,
  );
  const jobs = list.data?.jobs ?? [];
  const loading = list.isPending;
  const error = list.error?.message ?? null;
  const [inputError, setInputError] = useState<string | null>(null);
  const notificationError = useAtomValue(harvestNotificationErrorAtom);
  const maintenanceWarning = list.data?.maintenanceWarning;
  const [busyId, setBusyId] = useState<string | null>(null);
  const [selectingId, setSelectingId] = useState<string | null>(null);
  const [selectedTarget, setSelectedTarget] = useState<string | null>(null);
  // 弹窗读取实时任务数据，候选失效、任务结束或换号后不保留旧候选。
  const selectingJob = jobs.find(
    (job) => job.id === selectingId && job.status === "waitingUser",
  );
  const selectingTabs =
    selectingJob?.sourceInteraction?.kind === "selectTab"
      ? selectingJob.sourceInteraction.tabs
      : null;
  const [confirm, setConfirm] = useState<{
    job: HarvestJob;
    action: "confirmSubmitted" | "confirmNotSubmitted" | "delete";
  } | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const request = useRef<{ id: string; url: string } | null>(null);
  const submitLock = useRef(false);
  const actionLock = useRef(false);
  const refresh = () => {
    void list.refetch();
  };

  useEffect(() => {
    const timer = window.setInterval(() => {
      const next = localCollectionDate();
      rememberDate((current) => {
        if (!current) return { date: next, today: next };
        if (current.today === next) return current;
        return {
          date: current.date === current.today ? next : current.date,
          today: next,
        };
      });
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [rememberDate]);

  const act = useCallback(
    async (job: HarvestJob, action: HarvestAction) => {
      if (actionLock.current) return false;
      actionLock.current = true;
      setBusyId(job.id);
      try {
        await importService.action(job.id, action);
        void invalidateBusinessQueries(
          client,
          businessKeys.harvest(userId),
          businessKeys.articles(userId),
        );
        if (action === "delete") toast.success("采集记录已删除");
        return true;
      } catch (reason) {
        toast.error(message(reason));
        return false;
      } finally {
        actionLock.current = false;
        setBusyId(null);
      }
    },
    [client, userId],
  );
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (submitLock.current) return;
    const parsed = importUrlSchema.safeParse(url.trim());
    if (!parsed.success) {
      setInputError(parsed.error.issues[0].message);
      return;
    }
    submitLock.current = true;
    setBusy(true);
    setInputError(null);
    // 请求结果丢失时保留相同 ID，重复回车不会创建第二条后台任务。
    if (request.current?.url !== parsed.data)
      request.current = { id: crypto.randomUUID(), url: parsed.data };
    try {
      const job = await importService.enqueue(
        request.current.id,
        request.current.url,
      );
      request.current = null;
      setUrl("");
      setDate(job.collectionDate);
      void invalidateBusinessQueries(
        client,
        businessKeys.harvest(userId),
        businessKeys.articles(userId),
      );
      toast.success(
        job.status === "queued"
          ? job.developerMode
            ? "已加入调试队列，仅保存本地结果，不创建 CMS 文章"
            : "已加入采集队列，将自动处理并提交 CMS"
          : "已定位该链接的已有采集记录",
      );
      window.requestAnimationFrame(() => input.current?.focus());
    } catch (reason) {
      setInputError(message(reason));
      toast.error(message(reason));
    } finally {
      submitLock.current = false;
      setBusy(false);
    }
  }
  const openSourceTabs = useCallback((id: string) => {
    setSelectedTarget(null);
    setSelectingId(id);
  }, []);
  function selectSourceTab() {
    if (!selectingJob || !selectedTarget || actionLock.current) return;
    actionLock.current = true;
    setBusyId(selectingJob.id);
    void importService
      .selectSourceTab(selectingJob.id, selectedTarget)
      .then(() => setSelectingId(null))
      .catch((reason) => toast.error(message(reason)))
      .finally(() => {
        actionLock.current = false;
        setBusyId(null);
        void invalidateBusinessQueries(client, businessKeys.harvest(userId));
      });
  }
  function confirmAction() {
    if (confirm)
      void act(confirm.job, confirm.action).then((succeeded) => {
        if (succeeded) setConfirm(null);
      });
  }
  return {
    android,
    workspaceRef,
    layout,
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
    busyId,
    act,
    selectingTabs,
    selectedTarget,
    setSelectedTarget,
    confirm,
    fetching: list.isFetching,
    openSourceTabs,
    setConfirm,
    selectSourceTab,
    confirmAction,
    closeSourceTabs: () => setSelectingId(null),
    closeConfirmation: () => setConfirm(null),
  };
}
