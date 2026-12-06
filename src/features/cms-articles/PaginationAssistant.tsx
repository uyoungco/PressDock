import type { Node } from "@tiptap/pm/model";
import { Button } from "@/components/ui/button";
import { isAndroid } from "@/lib/platform";

import { DesktopPaginationAssistant } from "./DesktopPaginationAssistant";
import { MobilePaginationAssistant } from "./MobilePaginationAssistant";
import { usePaginationAssistant } from "./usePaginationAssistant";

export function PaginationAssistant({
  doc,
  title,
  locked,
  canInsert,
  onInsert,
  onRemove,
  onApply,
  onLocate,
  onClose,
  onAfterClose,
}: {
  doc: Node;
  title: string;
  locked: boolean;
  canInsert: boolean;
  onInsert: () => void;
  onRemove: (index: number) => void;
  onApply: (base: Node, candidate: Node) => void;
  onLocate: (position: number) => void;
  onClose: () => void;
  onAfterClose: () => void;
}) {
  const controller = usePaginationAssistant({
    doc,
    title,
    locked,
    onClose,
    onApply,
  });
  const {
    draft,
    nested,
    loading,
    busy,
    configured,
    generate,
    cancelGeneration,
    stale,
    applyDraft,
    cancelDraft,
    previewing,
    index,
    setSelected,
    breaks,
  } = controller;
  const generationControls = (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={locked || nested || loading || busy || !configured}
        onClick={generate}
      >
        {busy ? "正在生成分页…" : "AI 生成分页"}
      </Button>
      {busy && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={cancelGeneration}
        >
          取消生成
        </Button>
      )}
    </>
  );
  const draftControls = draft && (
    <div className="flex flex-wrap gap-2">
      <Button
        type="button"
        size="sm"
        disabled={locked || busy || stale}
        onClick={applyDraft}
      >
        应用初稿
      </Button>
      <Button type="button" variant="outline" size="sm" onClick={cancelDraft}>
        取消初稿
      </Button>
    </div>
  );
  const mergeControls = (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={locked || busy || previewing || nested || index === 0}
        onClick={() => {
          onRemove(index - 1);
          setSelected(index - 1);
        }}
      >
        与上一页合并
      </Button>
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={
          locked || busy || previewing || nested || index >= breaks.length
        }
        onClick={() => onRemove(index)}
      >
        删除当前页后分页点
      </Button>
    </>
  );
  const viewProps = {
    controller,
    canInsert,
    onInsert,
    onLocate,
    onAfterClose,
    generationControls,
    draftControls,
  };
  if (!isAndroid())
    return (
      <DesktopPaginationAssistant
        {...viewProps}
        title={title}
        onRemove={onRemove}
      />
    );
  return (
    <MobilePaginationAssistant {...viewProps} mergeControls={mergeControls} />
  );
}
