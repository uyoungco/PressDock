import { isAndroid } from "@/lib/platform";
import { focusOverlayContent } from "@/lib/overlay-focus";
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
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";

export type EditorLinkDraft = {
  href: string;
  text: string;
  hasSelection: boolean;
  hasLink: boolean;
  bookmark: SelectionBookmark;
};
export function EditorLinkDialog({
  link,
  linkError,
  locked,
  saveLink,
  canEdit,
  restoreEditorFocus,
  onClose,
  onRemove,
  onHrefChange,
  onTextChange,
}: {
  link: EditorLinkDraft | null;
  linkError: string;
  locked: boolean;
  saveLink: () => void;
  canEdit: () => boolean;
  restoreEditorFocus: () => void;
  onClose: () => void;
  onRemove: () => void;
  onHrefChange: (href: string) => void;
  onTextChange: (text: string) => void;
}) {
  return (
    <Dialog
      open={!!link}
      onOpenChange={(open) => {
        if (!open && link) onClose();
      }}
    >
      <DialogContent
        data-article-dialog={isAndroid() ? "link" : undefined}
        className={!isAndroid() ? "article-link-dialog" : undefined}
        onOpenAutoFocus={focusOverlayContent}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          if (canEdit()) restoreEditorFocus();
        }}
      >
        <DialogHeader>
          <DialogTitle>编辑链接</DialogTitle>
          <DialogDescription>
            为选中文字设置链接，留空显示文字时使用链接地址。
          </DialogDescription>
        </DialogHeader>
        <FieldGroup>
          <Field data-invalid={!!linkError}>
            <FieldLabel htmlFor="cms-body-link-url">链接地址</FieldLabel>
            <Input
              id="cms-body-link-url"
              value={link?.href ?? ""}
              aria-invalid={!!linkError}
              onChange={(event) => onHrefChange(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  saveLink();
                }
              }}
            />
          </Field>
          {!link?.hasSelection && (
            <Field>
              <FieldLabel htmlFor="cms-body-link-text">显示文字</FieldLabel>
              <Input
                id="cms-body-link-text"
                value={link?.text ?? ""}
                onChange={(event) => onTextChange(event.target.value)}
              />
            </Field>
          )}
        </FieldGroup>
        {linkError && (
          <p role="alert" className="text-sm text-destructive">
            {linkError}
          </p>
        )}
        <DialogFooter>
          {link?.hasLink && (
            <Button
              type="button"
              variant="outline"
              disabled={locked}
              onClick={onRemove}
            >
              移除链接
            </Button>
          )}
          <Button type="button" variant="outline" onClick={onClose}>
            取消
          </Button>
          <Button type="button" disabled={locked} onClick={saveLink}>
            确定
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
