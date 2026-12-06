import { Button } from "@/components/ui/button";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@/components/ui/field";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";

import type { useImportController } from "./useImportController";

export function ImportDialogs({
  controller,
}: {
  controller: ReturnType<typeof useImportController>;
}) {
  const {
    android,
    selectingTabs,
    selectedTarget,
    setSelectedTarget,
    busyId,
    closeSourceTabs,
    selectSourceTab,
    confirm,
    closeConfirmation,
    confirmAction,
  } = controller;
  return (
    <>
      <Dialog
        open={selectingTabs !== null}
        onOpenChange={(open) => {
          if (!open && !busyId) closeSourceTabs();
        }}
      >
        <DialogContent data-import-dialog={android ? "select-tabs" : undefined}>
          <DialogTitle>选择采集标签页</DialogTitle>
          <DialogDescription>
            同一文章链接匹配了多个标签页，请选择要读取的页面。关闭弹窗后任务继续等待，可稍后重新选择或取消任务。
          </DialogDescription>
          <FieldSet>
            <FieldLegend className="sr-only">候选标签页</FieldLegend>
            <FieldGroup className="max-h-80 overflow-y-auto">
              {selectingTabs?.map((tab) => (
                <Field key={tab.targetId} orientation="horizontal">
                  <input
                    id={`harvest-tab-${tab.targetId}`}
                    type="radio"
                    name="harvest-source-tab"
                    className="mt-1 size-4 accent-primary"
                    value={tab.targetId}
                    checked={selectedTarget === tab.targetId}
                    disabled={!!busyId}
                    onChange={() => setSelectedTarget(tab.targetId)}
                  />
                  <FieldContent className="min-w-0">
                    <FieldLabel htmlFor={`harvest-tab-${tab.targetId}`}>
                      {tab.title || "无标题"}
                    </FieldLabel>
                    <FieldDescription className="break-all">
                      {tab.url}
                    </FieldDescription>
                  </FieldContent>
                </Field>
              ))}
              {selectingTabs?.length === 0 && (
                <FieldDescription>
                  候选标签页均已失效，请关闭弹窗，取消任务后重试。
                </FieldDescription>
              )}
            </FieldGroup>
          </FieldSet>
          <DialogFooter>
            <Button
              variant="outline"
              disabled={!!busyId}
              onClick={() => closeSourceTabs()}
            >
              稍后选择
            </Button>
            <Button
              disabled={
                !!busyId ||
                !selectingTabs?.some((tab) => tab.targetId === selectedTarget)
              }
              onClick={selectSourceTab}
            >
              读取所选标签页
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog
        open={!!confirm}
        onOpenChange={(open) => {
          if (!open && !busyId) closeConfirmation();
        }}
      >
        <DialogContent data-import-dialog={android ? "confirm" : undefined}>
          <DialogTitle>
            {confirm?.action === "delete"
              ? "删除这条采集记录？"
              : "确认已在 CMS 核对结果？"}
          </DialogTitle>
          <DialogDescription>
            {confirm?.action === "delete"
              ? "将删除本地采集记录及未被草稿引用的采集数据，CMS 中已有文章保留。删除后，相同链接可重新采集并再次提交 CMS。"
              : confirm?.action === "confirmSubmitted"
                ? "请先确认 CMS 已存在该文章。本操作只将本地记录标为已添加，不再次提交。"
                : "请先确认 CMS 确实没有该文章。本操作只将记录标为失败，之后可手动重试；不会立即重新提交。"}
          </DialogDescription>
          <DialogFooter>
            <Button
              variant="outline"
              disabled={!!busyId}
              onClick={() => closeConfirmation()}
            >
              取消
            </Button>
            <Button
              variant={confirm?.action === "delete" ? "destructive" : "default"}
              disabled={!!busyId}
              onClick={confirmAction}
            >
              {confirm?.action === "delete" ? "确认删除" : "确认核对结果"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
