import { isAndroid } from "@/lib/platform";
import { focusOverlayContent } from "@/lib/overlay-focus";
import { ScrollArea } from "@/components/ui/scroll-area";
import { cn } from "@/lib/utils";
import { type SelectionBookmark } from "@tiptap/pm/state";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";

export type EditorSourceDraft = { html: string; bookmark: SelectionBookmark };
export function EditorSourceDialog({
  source,
  sourceError,
  sourceLocked,
  compatibility,
  locked,
  closeSource,
  applySource,
  canEdit,
  restoreEditorFocus,
  onChange,
}: {
  source: EditorSourceDraft | null;
  sourceError: string;
  sourceLocked: boolean;
  compatibility: string;
  locked: boolean;
  closeSource: () => void;
  applySource: () => void;
  canEdit: () => boolean;
  restoreEditorFocus: () => void;
  onChange: (html: string) => void;
}) {
  return (
    <Dialog
      open={!!source}
      onOpenChange={(open) => {
        if (!open) closeSource();
      }}
    >
      <DialogContent
        data-article-dialog={isAndroid() ? "source" : undefined}
        className={cn(
          "flex max-h-[85dvh] flex-col sm:max-w-4xl",
          !isAndroid() && "article-source-dialog",
        )}
        onOpenAutoFocus={focusOverlayContent}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          if (canEdit()) restoreEditorFocus();
        }}
      >
        <DialogHeader className="pr-8">
          <DialogTitle>HTML 源码</DialogTitle>
          <DialogDescription>
            {compatibility
              ? "正文处于保护模式，源码仅供查看和复制。"
              : "编辑当前正文的 HTML，应用后返回富文本编辑。仍需保存修改才写入 CMS。"}
          </DialogDescription>
        </DialogHeader>
        <ScrollArea
          className="flex-1"
          viewportProps={{ className: "px-1 py-1" }}
        >
          <Field data-invalid={!!sourceError} data-disabled={sourceLocked}>
            <FieldLabel htmlFor="cms-body-source">正文 HTML</FieldLabel>
            <Textarea
              id="cms-body-source"
              className="h-[50dvh] min-h-40 resize-none field-sizing-fixed font-mono"
              value={source?.html ?? ""}
              readOnly={!!compatibility}
              disabled={sourceLocked}
              aria-invalid={!!sourceError}
              aria-describedby={
                sourceError ? "cms-body-source-error" : undefined
              }
              spellCheck={false}
              autoCapitalize="off"
              autoCorrect="off"
              wrap="off"
              onChange={(event) => onChange(event.target.value)}
            />
            {sourceError && (
              <p
                id="cms-body-source-error"
                role="alert"
                className="text-sm text-destructive"
              >
                未应用修改：{sourceError}
              </p>
            )}
          </Field>
        </ScrollArea>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={closeSource}>
            取消
          </Button>
          {!compatibility && (
            <Button type="button" disabled={locked} onClick={applySource}>
              {isAndroid() ? "应用" : "应用到正文"}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
