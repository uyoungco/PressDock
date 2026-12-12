import {
  pageBreakShortcutLabel,
  pageBreakShortcutKeys,
} from "./editor-pagination";
import { type ReactNode } from "react";
import { type Editor } from "@tiptap/react";
import {
  AlignCenterIcon,
  AlignLeftIcon,
  BoldIcon,
  BookOpenIcon,
  ChevronDownIcon,
  CodeXmlIcon,
  EraserIcon,
  ImagePlusIcon,
  ItalicIcon,
  LinkIcon,
  ListIcon,
  ListOrderedIcon,
  RedoIcon,
  MoreHorizontalIcon,
  SeparatorHorizontalIcon,
  UnderlineIcon,
  UndoIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { Separator } from "@/components/ui/separator";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

import type { RefObject } from "react";
function ToolHint({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Tooltip>
      {/* 提示状态放在包装层，避免覆盖 ToggleGroupItem 的选中 data-state。 */}
      <TooltipTrigger asChild>
        <span className="inline-flex">{children}</span>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

type ToolbarState = {
  marks: string[];
  list: string;
  align: string;
  heading: string;
  undo: boolean;
  redo: boolean;
  paginationBoundary: number | null;
};

export function EditorToolbar({
  editor,
  state,
  toolbar,
  compactToolbar,
  locked,
  sourceLocked,
  paginationOpen,
  pageCount,
  canEdit,
  openLink,
  openSource,
  insertPageBreak,
  openFilePicker,
  openPagination,
}: {
  editor: Editor | null;
  state: ToolbarState | null;
  toolbar: RefObject<HTMLDivElement | null>;
  compactToolbar: boolean;
  locked: boolean;
  sourceLocked: boolean;
  paginationOpen: boolean;
  pageCount?: number;
  canEdit: () => boolean;
  openLink: () => void;
  openSource: () => void;
  insertPageBreak: () => void;
  openFilePicker: () => void;
  openPagination: () => void;
}) {
  function action(
    label: string,
    icon: ReactNode,
    run: () => void,
    unavailable = false,
    shortcut?: { label: string; keys: string },
  ) {
    return (
      <ToolHint label={shortcut ? `${label}（${shortcut.label}）` : label}>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={label}
          aria-keyshortcuts={shortcut?.keys}
          disabled={locked || unavailable}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => {
            if (canEdit()) run();
          }}
        >
          {icon}
        </Button>
      </ToolHint>
    );
  }
  return (
    <div
      ref={toolbar}
      role="toolbar"
      tabIndex={-1}
      aria-label="正文工具栏"
      className="sticky top-0 z-20 flex flex-wrap items-center gap-1 rounded-t-md border-b bg-popover p-1"
    >
      {/* 手机采用单行横滑高频工具栏，常用格式一键直达，同时保留完整更多菜单。 */}
      {compactToolbar ? (
        <div className="no-scrollbar flex w-full min-w-0 flex-nowrap items-center gap-0.5 overflow-x-auto">
          {action(
            "撤销",
            <UndoIcon />,
            () => editor!.chain().focus().undo().run(),
            !state?.undo,
          )}
          {action(
            "重做",
            <RedoIcon />,
            () => editor!.chain().focus().redo().run(),
            !state?.redo,
          )}
          <Separator orientation="vertical" className="mx-0.5 h-5 shrink-0" />
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="shrink-0 px-2"
                disabled={locked}
                aria-label="正文样式"
                onMouseDown={(event) => event.preventDefault()}
              >
                {state?.heading === "0" ? "正文" : `H${state?.heading}`}
                <ChevronDownIcon data-icon="inline-end" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent>
              <DropdownMenuGroup>
                <DropdownMenuRadioGroup
                  value={state?.heading ?? "0"}
                  onValueChange={(value) => {
                    if (!canEdit()) return;
                    const chain = editor!.chain().focus();
                    if (value === "0") chain.setParagraph().run();
                    else
                      chain
                        .toggleHeading({
                          level: Number(value) as 1 | 2 | 3 | 4 | 5,
                        })
                        .run();
                  }}
                >
                  {[0, 1, 2, 3, 4, 5].map((level) => (
                    <DropdownMenuRadioItem key={level} value={String(level)}>
                      {level ? `标题 ${level}` : "正文"}
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
              </DropdownMenuGroup>
            </DropdownMenuContent>
          </DropdownMenu>

          {action("加粗", <BoldIcon />, () =>
            editor!.chain().focus().toggleBold().run(),
          )}
          {action("斜体", <ItalicIcon />, () =>
            editor!.chain().focus().toggleItalic().run(),
          )}
          {action("下划线", <UnderlineIcon />, () =>
            editor!.chain().focus().toggleUnderline().run(),
          )}
          {action("无序列表", <ListIcon />, () =>
            editor!.chain().focus().toggleBulletList().run(),
          )}
          <Separator orientation="vertical" className="mx-0.5 h-5 shrink-0" />
          {action("上传图片", <ImagePlusIcon />, openFilePicker)}
          {action("编辑链接", <LinkIcon />, openLink)}
          {action(
            "插入分页符",
            <SeparatorHorizontalIcon />,
            insertPageBreak,
            state?.paginationBoundary == null,
            { label: pageBreakShortcutLabel, keys: pageBreakShortcutKeys },
          )}
          <Button
            type="button"
            size="sm"
            variant={paginationOpen ? "secondary" : "ghost"}
            className="shrink-0 gap-1 px-2.5"
            disabled={locked}
            aria-expanded={paginationOpen}
            aria-haspopup="dialog"
            aria-controls="cms-pagination-assistant"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              if (canEdit()) openPagination();
            }}
          >
            <BookOpenIcon className="size-4" />
            分页助手
            {pageCount != null && (
              <span
                aria-hidden="true"
                className="rounded bg-primary/12 px-1.5 py-0.5 text-[11px] font-medium tabular-nums text-primary"
              >
                {pageCount}页
              </span>
            )}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="shrink-0"
            aria-label="HTML 源码"
            disabled={sourceLocked}
            onMouseDown={(event) => event.preventDefault()}
            onClick={openSource}
          >
            <CodeXmlIcon />
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                className="shrink-0"
                aria-label="更多正文操作"
                disabled={sourceLocked}
                onMouseDown={(event) => event.preventDefault()}
              >
                <MoreHorizontalIcon />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              data-article-menu
              align="end"
              onCloseAutoFocus={(event) => event.preventDefault()}
            >
              <DropdownMenuGroup>
                {[
                  {
                    label: "斜体",
                    run: () => editor!.chain().focus().toggleItalic().run(),
                  },
                  {
                    label: "下划线",
                    run: () => editor!.chain().focus().toggleUnderline().run(),
                  },
                  {
                    label: "无序列表",
                    run: () => editor!.chain().focus().toggleBulletList().run(),
                  },
                  {
                    label: "有序列表",
                    run: () =>
                      editor!.chain().focus().toggleOrderedList().run(),
                  },
                  {
                    label: "左对齐",
                    run: () =>
                      editor!.chain().focus().setTextAlign("left").run(),
                  },
                  {
                    label: "居中",
                    run: () =>
                      editor!.chain().focus().setTextAlign("center").run(),
                  },
                  {
                    label: "清除格式",
                    run: () =>
                      editor!
                        .chain()
                        .focus()
                        .unsetAllMarks()
                        .clearNodes()
                        .run(),
                  },
                  { label: "编辑链接", run: openLink },
                  {
                    label: "插入分页符",
                    run: insertPageBreak,
                    unavailable: state?.paginationBoundary == null,
                  },
                  {
                    label: "撤销",
                    run: () => editor!.chain().focus().undo().run(),
                    unavailable: !state?.undo,
                  },
                  {
                    label: "重做",
                    run: () => editor!.chain().focus().redo().run(),
                    unavailable: !state?.redo,
                  },
                  {
                    label: "HTML 源码",
                    run: openSource,
                    unavailable: sourceLocked,
                  },
                ].map((item) => (
                  <DropdownMenuItem
                    key={item.label}
                    aria-keyshortcuts={
                      item.label === "插入分页符"
                        ? pageBreakShortcutKeys
                        : undefined
                    }
                    disabled={
                      (item.label === "HTML 源码" ? sourceLocked : locked) ||
                      item.unavailable
                    }
                    onSelect={() => {
                      if (item.label === "HTML 源码" || canEdit()) item.run();
                    }}
                  >
                    {item.label}
                    {item.label === "插入分页符" && (
                      <DropdownMenuShortcut aria-hidden="true">
                        {pageBreakShortcutLabel}
                      </DropdownMenuShortcut>
                    )}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      ) : (
        <>
          {action(
            "撤销",
            <UndoIcon />,
            () => editor!.chain().focus().undo().run(),
            !state?.undo,
          )}
          {action(
            "重做",
            <RedoIcon />,
            () => editor!.chain().focus().redo().run(),
            !state?.redo,
          )}
          <Separator orientation="vertical" className="h-5" />
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={locked}
                aria-label="正文样式"
                onMouseDown={(event) => event.preventDefault()}
              >
                {state?.heading === "0" ? "正文" : `H${state?.heading}`}
                <ChevronDownIcon data-icon="inline-end" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent>
              <DropdownMenuGroup>
                <DropdownMenuRadioGroup
                  value={state?.heading ?? "0"}
                  onValueChange={(value) => {
                    if (!canEdit()) return;
                    const chain = editor!.chain().focus();
                    if (value === "0") chain.setParagraph().run();
                    else
                      chain
                        .toggleHeading({
                          level: Number(value) as 1 | 2 | 3 | 4 | 5,
                        })
                        .run();
                  }}
                >
                  {[0, 1, 2, 3, 4, 5].map((level) => (
                    <DropdownMenuRadioItem key={level} value={String(level)}>
                      {level ? `标题 ${level}` : "正文"}
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
              </DropdownMenuGroup>
            </DropdownMenuContent>
          </DropdownMenu>
          <ToggleGroup
            type="multiple"
            size="sm"
            spacing={0}
            value={state?.marks ?? []}
            disabled={locked}
            aria-label="文字格式"
          >
            {(
              [
                ["bold", "加粗", BoldIcon],
                ["italic", "斜体", ItalicIcon],
                ["underline", "下划线", UnderlineIcon],
              ] as const
            ).map(([name, label, Icon]) => (
              <ToolHint key={name} label={label}>
                <ToggleGroupItem
                  value={name}
                  aria-label={label}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => {
                    if (!canEdit()) return;
                    const chain = editor!.chain().focus();
                    if (name === "bold") chain.toggleBold().run();
                    else if (name === "italic") chain.toggleItalic().run();
                    else chain.toggleUnderline().run();
                  }}
                >
                  <Icon />
                </ToggleGroupItem>
              </ToolHint>
            ))}
          </ToggleGroup>
          {action("清除格式", <EraserIcon />, () =>
            editor!.chain().focus().unsetAllMarks().clearNodes().run(),
          )}
          <Separator orientation="vertical" className="h-5" />
          <ToggleGroup
            type="single"
            size="sm"
            spacing={0}
            value={state?.list ?? ""}
            disabled={locked}
            aria-label="列表格式"
          >
            <ToolHint label="无序列表">
              <ToggleGroupItem
                value="bulletList"
                aria-label="无序列表"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => {
                  if (canEdit())
                    editor!.chain().focus().toggleBulletList().run();
                }}
              >
                <ListIcon />
              </ToggleGroupItem>
            </ToolHint>
            <ToolHint label="有序列表">
              <ToggleGroupItem
                value="orderedList"
                aria-label="有序列表"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => {
                  if (canEdit())
                    editor!.chain().focus().toggleOrderedList().run();
                }}
              >
                <ListOrderedIcon />
              </ToggleGroupItem>
            </ToolHint>
          </ToggleGroup>
          <ToggleGroup
            type="single"
            size="sm"
            spacing={0}
            value={state?.align ?? "left"}
            disabled={locked}
            aria-label="文字对齐"
            onValueChange={(value) => {
              if (value && canEdit())
                editor!.chain().focus().setTextAlign(value).run();
            }}
          >
            <ToolHint label="左对齐">
              <ToggleGroupItem
                value="left"
                aria-label="左对齐"
                onMouseDown={(event) => event.preventDefault()}
              >
                <AlignLeftIcon />
              </ToggleGroupItem>
            </ToolHint>
            <ToolHint label="居中">
              <ToggleGroupItem
                value="center"
                aria-label="居中"
                onMouseDown={(event) => event.preventDefault()}
              >
                <AlignCenterIcon />
              </ToggleGroupItem>
            </ToolHint>
          </ToggleGroup>
          <Separator orientation="vertical" className="h-5" />
          {action("编辑链接", <LinkIcon />, openLink)}
          {action("上传图片", <ImagePlusIcon />, openFilePicker)}
          <div className="article-toolbar-right">
            <ToolHint label={`插入分页符（${pageBreakShortcutLabel}）`}>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="article-toolbar-break"
                aria-label="插入分页符"
                aria-keyshortcuts={pageBreakShortcutKeys}
                disabled={locked || state?.paginationBoundary == null}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => {
                  if (canEdit()) insertPageBreak();
                }}
              >
                <SeparatorHorizontalIcon data-icon="inline-start" />
                <span aria-hidden="true">插分页</span>
              </Button>
            </ToolHint>
            <Button
              type="button"
              variant={paginationOpen ? "secondary" : "ghost"}
              size="sm"
              className="article-toolbar-pagination"
              disabled={locked}
              aria-expanded={paginationOpen}
              aria-haspopup="dialog"
              aria-controls="cms-pagination-assistant"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => {
                if (canEdit()) openPagination();
              }}
            >
              <BookOpenIcon data-icon="inline-start" />
              分页助手
              {pageCount != null && (
                <span aria-hidden="true" className="article-toolbar-count">
                  {pageCount} 页
                </span>
              )}
            </Button>
            <ToolHint label="HTML 源码">
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label="HTML 源码"
                disabled={sourceLocked}
                onMouseDown={(event) => event.preventDefault()}
                onClick={openSource}
              >
                <CodeXmlIcon />
              </Button>
            </ToolHint>
          </div>
        </>
      )}
    </div>
  );
}
