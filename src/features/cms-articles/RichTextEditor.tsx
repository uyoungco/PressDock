import {
  pageBreakShortcutLabel,
  pageBreakShortcutKeys,
} from "./editor-pagination";
import { isAndroid } from "@/lib/platform";
import { useIsMobile } from "@/hooks/use-mobile";
import { cn } from "@/lib/utils";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  EditorContent,
  useEditor,
  useEditorState,
  type Editor,
} from "@tiptap/react";
import { closeHistory } from "@tiptap/pm/history";
import {
  TextSelection,
  type SelectionBookmark,
  type Transaction,
} from "@tiptap/pm/state";
import type { Node as EditorNode } from "@tiptap/pm/model";
import { InfoIcon } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { onClientInvalidated } from "@/services/tauri/client";
import { PaginationAssistant } from "./PaginationAssistant";
import { EditorPageMenu } from "./EditorPageMenu";
import { insertionBoundary, readPagination } from "./editor-pagination";
import { deletePageBreakAt } from "./editor-page-break";
import {
  editorExtensions,
  pageBreak,
  parseCompatible,
  prepareHtml,
} from "./editor-content";
import { cleanHtml, previewHtml } from "./preview-html";

import { EditorToolbar } from "./EditorToolbar";
import {
  EditorSourceDialog,
  type EditorSourceDraft,
} from "./EditorSourceDialog";
import { EditorLinkDialog, type EditorLinkDraft } from "./EditorLinkDialog";
import { imageTypes, useEditorImageUpload } from "./useEditorImageUpload";
import type { EditorWorkspaceSnapshot } from "./EditorOutlinePanel";

export default function RichTextEditor({
  initialHtml,
  title,
  disabled,
  onChange,
  onUploading,
  onError,
  onWorkspaceChange,
  presentation = "default",
}: {
  presentation?: "default" | "workspace";
  initialHtml: string;
  title: string;
  disabled: boolean;
  onChange: (html: string) => void;
  onUploading: (value: boolean) => void;
  onError: (message: string) => void;
  onWorkspaceChange?: (snapshot: EditorWorkspaceSnapshot) => void;
}) {
  const mobile = useIsMobile();
  const compactToolbar =
    isAndroid() || (presentation === "workspace" && mobile);
  // 只在当前文章挂载时解析；父表单回传 newsText 不能覆盖选区或清空撤销历史。
  const [initial] = useState(() => {
    const prepared = prepareHtml(initialHtml);
    try {
      if (prepared.issue) throw new Error(prepared.issue);
      return {
        original: initialHtml,
        doc: parseCompatible(prepared.body),
        issue: "",
      };
    } catch (error) {
      return {
        original: initialHtml,
        doc: null,
        issue: error instanceof Error ? error.message : "正文格式暂不支持",
      };
    }
  });
  const [compatibility, setCompatibility] = useState(initial.issue);
  const [validSession, setValidSession] = useState(true);
  const [link, setLink] = useState<EditorLinkDraft | null>(null);
  const [linkError, setLinkError] = useState("");
  const [source, setSource] = useState<EditorSourceDraft | null>(null);
  const [sourceError, setSourceError] = useState("");
  const [paginationOpen, setPaginationOpen] = useState(false);
  const paginationLocation = useRef<number | null>(null);
  const toolbar = useRef<HTMLDivElement>(null);
  const baseline = useRef(initial.doc);
  const latest = useRef({
    disabled,
    onChange,
    onUploading,
    onError,
    compatibility,
  });
  latest.current = { disabled, onChange, onUploading, onError, compatibility };

  const {
    work,
    uploading,
    setUploadingState,
    canEdit,
    isCurrent,
    fileInput,
    handleFileChange,
    handlePaste,
    openFilePicker,
  } = useEditorImageUpload(latest);

  const editor: Editor | null = useEditor({
    extensions: editorExtensions,
    content: initial.doc?.toJSON() ?? "<p></p>",
    immediatelyRender: false,
    shouldRerenderOnTransaction: false,
    injectCSS: false,
    enableContentCheck: true,
    // 粘贴只保留原有格式，禁用会把分页标记中的域名或 Markdown 自动改写的规则。
    enablePasteRules: false,
    editable: !disabled && !initial.issue,
    editorProps: {
      attributes: {
        class: "cms-editor-body",
        role: "textbox",
        "aria-label": "文章正文",
        "aria-multiline": "true",
      },
      handleKeyDown(view, event) {
        const pageShortcut =
          !event.altKey &&
          !event.metaKey &&
          ((event.key === "F8" && !event.ctrlKey && !event.shiftKey) ||
            (event.key === "Enter" && event.ctrlKey && event.shiftKey));
        if (
          !pageShortcut ||
          event.isComposing ||
          event.keyCode === 229 ||
          view.composing
        )
          return false;
        event.preventDefault();
        if (
          !event.repeat &&
          view.hasFocus() &&
          !source &&
          !link &&
          !paginationOpen
        )
          insertPageBreak();
        return true;
      },
      handlePaste: (_view, event) => handlePaste(event),
    },
    onUpdate({ editor, transaction }) {
      if (
        !transaction.docChanged ||
        work.current.editor !== editor ||
        !isCurrent(work.current) ||
        latest.current.compatibility
      )
        return;
      // 只有真实正文变更才通知表单；撤销到初始文档时恢复原始 HTML 字节。
      latest.current.onChange(
        baseline.current?.eq(editor.state.doc)
          ? initial.original
          : cleanHtml(editor.getHTML()),
      );
    },
    onContentError({ editor }) {
      editor.setEditable(false, false);
      setCompatibility("正文结构无法完整保留，已保护原文");
    },
  });

  useEffect(() => {
    if (!editor) return;
    // 校验 schema 与运行时 schema 是不同实例，快照须转换到当前 schema 才能用 eq 比较。
    baseline.current = initial.doc
      ? editor.schema.nodeFromJSON(initial.doc.toJSON())
      : null;
    const current = { editor, active: true, valid: true, uploading: false };
    work.current = current;
    // 懒初始化后同步工具栏订阅；空事务不会修改正文、选区或撤销历史。
    editor.view.dispatch(editor.state.tr.setMeta("addToHistory", false));
    const unsubscribe = onClientInvalidated(() => {
      current.valid = false;
      current.uploading = false;
      editor.setEditable(false, false);
      setValidSession(false);
      setUploadingState(false);
      setLink(null);
      setSource(null);
      setSourceError("");
      setPaginationOpen(false);
      paginationLocation.current = null;
      latest.current.onUploading(false);
    });
    return () => {
      current.active = false;
      unsubscribe();
    };
  }, [editor, initial.doc, setUploadingState, work]);
  useEffect(() => {
    editor?.setEditable(
      !disabled && !uploading && validSession && !compatibility,
      false,
    );
  }, [editor, disabled, uploading, validSession, compatibility]);
  useEffect(() => {
    if (!editor) return;
    // 吸顶栏换行后高度会变化，滚动选区时按实际高度留白，避免光标被工具栏遮挡。
    const updateMargin = () =>
      editor.view.setProps({
        scrollMargin: {
          top: toolbar.current!.offsetHeight + 8,
          bottom: 8,
          left: 8,
          right: 8,
        },
      });
    updateMargin();
    const observer = new ResizeObserver(updateMargin);
    observer.observe(toolbar.current!);
    return () => observer.disconnect();
  }, [editor]);

  function restoreSelection(bookmark: SelectionBookmark) {
    if (!canEdit()) return;
    editor!.view.dispatch(
      editor!.state.tr.setSelection(bookmark.resolve(editor!.state.doc)),
    );
  }

  const state = useEditorState({
    editor,
    selector: ({ editor }) => ({
      marks: ["bold", "italic", "underline"].filter((name) =>
        editor?.isActive(name),
      ),
      list: editor?.isActive("bulletList")
        ? "bulletList"
        : editor?.isActive("orderedList")
          ? "orderedList"
          : "",
      align:
        editor?.getAttributes("paragraph").textAlign ??
        editor?.getAttributes("heading").textAlign ??
        "left",
      heading: editor?.isActive("heading")
        ? String(editor.getAttributes("heading").level)
        : "0",
      undo: editor?.can().undo() ?? false,
      redo: editor?.can().redo() ?? false,
      doc: editor?.state.doc,
      paginationBoundary: editor
        ? insertionBoundary(editor.state.doc, editor.state.selection.to)
        : null,
    }),
  });
  const locked =
    !editor || disabled || uploading || !validSession || !!compatibility;
  // 保护模式允许查看原始源码；上传、保存和失效会话仍禁止打开弹窗。
  const sourceLocked = !editor || disabled || uploading || !validSession;
  const paginationSummary = useMemo(
    () => (state?.doc && !compatibility ? readPagination(state.doc) : null),
    [state?.doc, compatibility],
  );
  const workspaceActions = useRef({
    locatePage: (_position: number) => undefined as void,
    insertPageBreak: () => undefined as void,
    openPagination: () => undefined as void,
  });
  const workspaceNotify = useRef(onWorkspaceChange);
  workspaceNotify.current = onWorkspaceChange;
  function openSource() {
    if (
      !isCurrent(work.current) ||
      work.current.uploading ||
      latest.current.disabled
    )
      return;
    setSourceError("");
    setSource({
      // 父表单回传的 initialHtml 就是待保存 newsText，不能直接序列化并重排原文。
      html: initialHtml,
      bookmark: editor!.state.selection.getBookmark(),
    });
  }
  function closeSource() {
    if (source) restoreSelection(source.bookmark);
    setSource(null);
  }
  function applySource() {
    if (!source || !canEdit()) return;
    if (source.html === initialHtml) {
      closeSource();
      return;
    }
    try {
      // 先检查原始图片地址，避免净化后临时地址消失，或绕过正文的上传流程。
      const raw = new DOMParser().parseFromString(source.html, "text/html");
      if (
        Array.from(raw.images).some((image) =>
          /^(data|blob|file|filesystem):/i.test(
            (image.getAttribute("src") ?? "").trim(),
          ),
        )
      )
        throw new Error(
          "请通过正文粘贴或工具栏上传图片，源码不支持临时图片地址",
        );
      const prepared = prepareHtml(source.html);
      if (prepared.issue) throw new Error(prepared.issue);
      const target = editor!;
      const document = target.schema.nodeFromJSON(
        parseCompatible(prepared.body).toJSON(),
      );
      if (document.eq(target.state.doc)) {
        // 等价 HTML 不创建历史记录，也不把原始正文换成规范化后的字符串。
        closeSource();
        return;
      }
      // 全文更新只用一个事务，前后隔离历史，使撤销/重做以一次源码应用为单位。
      const transaction = closeHistory(target.state.tr).replaceWith(
        0,
        target.state.doc.content.size,
        document.content,
      );
      transaction.setSelection(TextSelection.atStart(transaction.doc));
      target.view.dispatch(transaction.scrollIntoView());
      target.view.dispatch(
        closeHistory(target.state.tr).setMeta("addToHistory", false),
      );
      // 应用后保留新文档开头的光标，取消时才恢复弹窗打开前的书签。
      setSource(null);
    } catch (error) {
      setSourceError(
        error instanceof Error ? error.message : "HTML 源码无法应用",
      );
    }
  }
  function commitPagination(transaction: Transaction) {
    // 每次分页操作独立成组，撤销不连带相邻输入；仍走原 onUpdate 和原文恢复机制。
    // 弹框内调整时保持焦点和背景滚动位置，关闭后再回到正文。
    editor!.view.dispatch(
      closeHistory(paginationOpen ? transaction : transaction.scrollIntoView()),
    );
    editor!.view.dispatch(
      closeHistory(editor!.state.tr).setMeta("addToHistory", false),
    );
    if (!paginationOpen) editor!.view.focus();
  }
  function insertPageBreak(selectionEnd?: number) {
    if (!canEdit()) return;
    const target = editor!;
    const position = insertionBoundary(
      target.state.doc,
      selectionEnd ?? target.state.selection.to,
    );
    if (position === null) return;
    const marker = target.schema.nodes.paragraph.create(
      null,
      target.schema.text(pageBreak),
    );
    // 改为顶层内容块之后插入，不再拆分光标所在段落，也不会替换选中文字。
    const transaction = target.state.tr.insert(position, marker);
    transaction.setSelection(
      TextSelection.near(
        transaction.doc.resolve(position + marker.nodeSize),
        1,
      ),
    );
    commitPagination(transaction);
  }
  function removePageBreak(index: number) {
    if (!canEdit()) return;
    const item = readPagination(editor!.state.doc).breaks[index];
    if (!item) return;
    deletePageBreakAt(editor!.view, item.position, !paginationOpen);
  }
  function applyPagination(base: EditorNode, candidate: EditorNode) {
    if (!canEdit() || editor!.state.doc !== base || base.eq(candidate)) return;
    const transaction = editor!.state.tr.replaceWith(
      0,
      base.content.size,
      candidate.content,
    );
    transaction.setSelection(TextSelection.atStart(transaction.doc));
    commitPagination(transaction);
  }
  function locatePage(position: number) {
    if (!canEdit()) return;
    // 先恢复正文焦点，让 ProseMirror 能从正文选区找到实际滚动视口。
    editor!.view.focus();
    // 定位只改变选区，不进入历史，也不回写 newsText。
    editor!.view.dispatch(
      editor!.state.tr
        .setSelection(
          TextSelection.near(editor!.state.doc.resolve(position), 1),
        )
        .scrollIntoView(),
    );
  }
  function finishPaginationClose() {
    const position = paginationLocation.current;
    paginationLocation.current = null;
    if (!canEdit()) return;
    // 等弹框焦点锁释放后再定位，防止正文焦点被弹框抢回或外层抽屉误关闭。
    if (position !== null) locatePage(position);
    else restoreEditorFocus();
  }
  function restoreEditorFocus() {
    if (isAndroid()) toolbar.current?.focus({ preventScroll: true });
    else editor!.view.focus();
  }
  function openLink() {
    if (!canEdit()) return;
    if (editor!.isActive("link")) editor!.commands.extendMarkRange("link");
    const { from, to, empty } = editor!.state.selection;
    setLinkError("");
    setLink({
      href: String(editor!.getAttributes("link").href ?? ""),
      text: editor!.state.doc.textBetween(from, to),
      hasSelection: !empty,
      hasLink: editor!.isActive("link"),
      bookmark: editor!.state.selection.getBookmark(),
    });
  }
  function closeLink() {
    if (link) restoreSelection(link.bookmark);
    setLink(null);
  }
  function saveLink() {
    if (!link || !canEdit()) return;
    const href = link.href.trim();
    const check = new DOMParser().parseFromString(
      cleanHtml(
        `<a href="${href.replace(/&/g, "&amp;").replace(/"/g, "&quot;")}">链接</a>`,
      ),
      "text/html",
    );
    if (!href || check.querySelector("a")?.getAttribute("href") !== href) {
      setLinkError("请输入有效的链接地址");
      return;
    }
    restoreSelection(link.bookmark);
    if (link.hasSelection) {
      if (!editor!.chain().setLink({ href }).run()) {
        setLinkError("链接地址不受支持");
        return;
      }
    } else {
      editor!.commands.insertContent({
        type: "text",
        text: link.text || href,
        marks: [
          ...(
            editor!.state.storedMarks ?? editor!.state.selection.$from.marks()
          )
            .filter((mark) => mark.type.name !== "link")
            .map((mark) => mark.toJSON()),
          { type: "link", attrs: { href } },
        ],
      });
    }
    setLink(null);
  }
  workspaceActions.current = {
    locatePage,
    insertPageBreak: () => insertPageBreak(),
    openPagination: () => {
      if (canEdit()) setPaginationOpen(true);
    },
  };
  useEffect(() => {
    if (!workspaceNotify.current) return;
    const doc = state?.doc;
    const pages =
      paginationSummary && doc
        ? paginationSummary.pages.map((page) => {
            let images = 0;
            doc.nodesBetween(page.from, page.to, (node) => {
              if (node.type.name === "image") images += 1;
            });
            const excerpt =
              doc
                .textBetween(page.from, page.to, " ")
                .replace(/\s+/gu, " ")
                .trim()
                .slice(0, 60) || "本页仅含图片或分隔内容";
            return {
              from: page.from,
              to: page.to,
              characters: page.characters,
              excerpt,
              images,
            };
          })
        : [];
    workspaceNotify.current({
      pages,
      totalCharacters: pages.reduce((sum, page) => sum + page.characters, 0),
      canInsertBreak: state?.paginationBoundary != null,
      protectedMode: !!compatibility,
      locatePage: (position) => workspaceActions.current.locatePage(position),
      insertPageBreak: () => workspaceActions.current.insertPageBreak(),
      openPagination: () => workspaceActions.current.openPagination(),
    });
  }, [paginationSummary, state?.doc, state?.paginationBoundary, compatibility]);
  return (
    // 正文与元数据共用抽屉滚动视口，工具栏吸顶后紧贴抽屉标题。
    <div
      className={cn(
        "cms-rich-editor min-w-0 rounded-md border",
        presentation === "workspace" && "article-rich-workspace",
      )}
    >
      <EditorToolbar
        {...{
          editor,
          state,
          toolbar,
          compactToolbar,
          locked,
          sourceLocked,
          paginationOpen,
          canEdit,
          openLink,
          openSource,
          insertPageBreak,
        }}
        pageCount={paginationSummary?.pages.length}
        openFilePicker={openFilePicker}
        openPagination={() => setPaginationOpen(true)}
      />
      <input
        ref={fileInput}
        type="file"
        accept={imageTypes.join(",")}
        aria-label="选择正文图片"
        hidden
        disabled={locked}
        onChange={handleFileChange}
      />
      <div
        className={
          presentation === "workspace" ? "article-body-scroll" : undefined
        }
        role={presentation === "workspace" ? "region" : undefined}
        aria-label={presentation === "workspace" ? "正文滚动区域" : undefined}
        tabIndex={presentation === "workspace" ? 0 : undefined}
      >
        <div
          className={
            presentation === "workspace"
              ? "article-manuscript-sheet"
              : undefined
          }
        >
          {compatibility ? (
            <div className="flex flex-col gap-3 p-3">
              <Alert>
                <InfoIcon />
                <AlertTitle>正文已保护，暂不可编辑</AlertTitle>
                <AlertDescription>
                  {compatibility}。标题等信息仍可修改并保存，原始正文保持不变。
                </AlertDescription>
              </Alert>
              <div
                className="cms-editor-body min-h-80"
                aria-label="正文只读预览"
                onClick={(event) => {
                  if ((event.target as Element).closest("a"))
                    event.preventDefault();
                }}
                dangerouslySetInnerHTML={{
                  __html: previewHtml(initial.original),
                }}
              />
            </div>
          ) : editor && !isAndroid() ? (
            <EditorPageMenu
              editor={editor}
              disabled={locked || !!source || !!link || paginationOpen}
              onInsert={insertPageBreak}
              shortcutLabel={pageBreakShortcutLabel}
              shortcutKeys={pageBreakShortcutKeys}
            >
              <EditorContent editor={editor} />
            </EditorPageMenu>
          ) : (
            <EditorContent editor={editor} />
          )}
        </div>
      </div>
      {paginationSummary && !onWorkspaceChange && (
        <div className="article-body-meta">
          {paginationSummary.pages.reduce(
            (sum, page) => sum + page.characters,
            0,
          )}{" "}
          字 · {paginationSummary.pages.length} 页
          <span>
            {isAndroid()
              ? "分页按正文中的光标位置插入"
              : "拖动分页线调整位置；右键可在所点内容块后分页"}
          </span>
        </div>
      )}
      {/* 每次打开持有独立初稿；关闭卸载时只清除未应用的临时状态。 */}
      {paginationOpen && state?.doc && !compatibility && (
        <PaginationAssistant
          title={title}
          doc={state.doc}
          locked={locked}
          canInsert={state.paginationBoundary !== null}
          onInsert={insertPageBreak}
          onRemove={removePageBreak}
          onApply={applyPagination}
          onLocate={(position) => {
            paginationLocation.current = position;
            setPaginationOpen(false);
          }}
          onClose={() => setPaginationOpen(false)}
          onAfterClose={finishPaginationClose}
        />
      )}
      <EditorSourceDialog
        {...{
          source,
          sourceError,
          sourceLocked,
          compatibility,
          locked,
          closeSource,
          applySource,
          canEdit,
          restoreEditorFocus,
        }}
        onChange={(html) => {
          setSourceError("");
          setSource((value) => value && { ...value, html });
        }}
      />
      <EditorLinkDialog
        {...{ link, linkError, locked, saveLink, canEdit, restoreEditorFocus }}
        onClose={closeLink}
        onRemove={() => {
          if (canEdit() && link) {
            restoreSelection(link.bookmark);
            editor!.commands.unsetLink();
            setLink(null);
          }
        }}
        onHrefChange={(href) => {
          setLinkError("");
          setLink((value) => value && { ...value, href });
        }}
        onTextChange={(text) => setLink((value) => value && { ...value, text })}
      />
    </div>
  );
}
