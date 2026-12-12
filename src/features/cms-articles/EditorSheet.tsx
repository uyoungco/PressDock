import { isAndroid } from "@/lib/platform";
import { focusOverlayContent } from "@/lib/overlay-focus";
import {
  ArrowLeft,
  CopyIcon,
  ExternalLinkIcon,
  PanelRight,
  PlusIcon,
  X,
} from "lucide-react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { ScrollArea } from "@/components/ui/scroll-area";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
  SheetFooter,
} from "@/components/ui/sheet";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { SearchableSelect } from "@/components/common/SearchableSelect";
import { MaterialImage } from "@/features/channels/MaterialImage";
import { articleService } from "./service";
import { useArticleImage } from "./use-article-image";
import { EditorCoverGrid } from "./EditorCoverGrid";
import {
  EditorOutlinePanel,
  type EditorWorkspaceSnapshot,
} from "./EditorOutlinePanel";
import { cn } from "@/lib/utils";
import type {
  ArticleClass,
  ArticleUpdate,
  ArticleView,
} from "@/types/cms-article";

const RichTextEditor = lazy(() => import("./RichTextEditor"));

const VIEW_LABELS: Record<ArticleView, string> = {
  quality: "优质文章",
  "review-1": "一级待审核文章",
  "review-2": "二级待审核文章",
  "review-3": "三级待审核文章",
};

function isHttpUrl(value: string) {
  try {
    const parsed = new URL(value.trim());
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export function EditorSheet({
  view,
  input,
  classes,
  classesError,
  retryClasses,
  onChange,
  onClose,
  onSave,
  busy,
  uploading,
  onUploading,
  error,
  onError,
  dirty = false,
}: {
  view?: ArticleView;
  dirty?: boolean;
  input: ArticleUpdate;
  classes: ArticleClass[];
  classesError: string | null;
  retryClasses: () => void;
  onChange: (value: ArticleUpdate) => void;
  onClose: () => void;
  onSave: () => void;
  busy: boolean;
  uploading: boolean;
  onUploading: (value: boolean) => void;
  error: string | null;
  onError: (message: string) => void;
}) {
  const android = isAndroid();
  const [tab, setTab] = useState(android ? "info" : "body");
  const [inspectorTab, setInspectorTab] = useState<"info" | "outline">("info");
  const [infoHidden, setInfoHidden] = useState(false);
  const [activePage, setActivePage] = useState(0);
  const [workspace, setWorkspace] = useState<EditorWorkspaceSnapshot | null>(
    null,
  );
  const [preview, setPreview] = useState<string | null>(null);
  const infoViewport = useRef<HTMLDivElement>(null);
  const bodyViewport = useRef<HTMLDivElement>(null);
  const scrollPositions = useRef({ info: 0, body: 0 });
  // 隐藏页签会改变滚动容器尺寸，显式恢复位置，避免依赖 WebView 的隐藏元素行为。
  useEffect(() => {
    if (!isAndroid()) return;
    const viewport =
      tab === "info" ? infoViewport.current : bodyViewport.current;
    const position =
      tab === "info"
        ? scrollPositions.current.info
        : scrollPositions.current.body;
    const frame = requestAnimationFrame(() => {
      if (viewport) viewport.scrollTop = position;
    });
    return () => cancelAnimationFrame(frame);
  }, [tab]);
  const [tag, setTag] = useState("");
  const [portalContainer, setPortalContainer] = useState<HTMLDivElement | null>(
    null,
  );
  const latest = useRef({ input, onChange });
  latest.current = { input, onChange };
  const image = useArticleImage({
    input,
    busy: busy || uploading,
    onChange,
    onWorking: onUploading,
    onError,
  });
  const locked = busy || uploading || image.working;
  function addTag() {
    const value = tag.trim();
    if (value && !input.tags.includes(value))
      onChange({ ...input, tags: [...input.tags, value] });
    setTag("");
  }
  const titleLength = [...input.title.trim()].length;
  const summaryLength = [...input.smallText.trim()].length;
  const canOpenSource = isHttpUrl(input.sourceUrl);
  const viewLabel = view ? VIEW_LABELS[view] : "文章管理";
  const saveButtonLabel =
    image.working && !image.uploading
      ? "正在处理图片…"
      : uploading || image.uploading
        ? "正在上传图片…"
        : busy
          ? "正在保存…"
          : "保存修改";

  const androidTitleField = (
    <Field>
      <div className="flex items-center justify-between gap-2">
        <FieldLabel htmlFor="cms-title">标题 *</FieldLabel>
        <span
          className={cn(
            "text-xs tabular-nums text-muted-foreground",
            titleLength === 0 && "text-destructive",
            titleLength > 36 && "text-amber-600 dark:text-amber-400",
          )}
        >
          {titleLength} 字
        </span>
      </div>
      <Textarea
        id="cms-title"
        rows={2}
        placeholder="输入文章标题"
        value={input.title}
        onChange={(event) => onChange({ ...input, title: event.target.value })}
      />
    </Field>
  );

  const androidFields = (
    <fieldset disabled={locked} className="flex flex-col gap-3.5">
      <section className="rounded-xl border bg-card p-3.5">
        <FieldGroup className="gap-3">
          {androidTitleField}
          <Field>
            <FieldLabel htmlFor="cms-class">分类 *</FieldLabel>
            <SearchableSelect
              portalContainer={portalContainer}
              id="cms-class"
              value={String(input.classId)}
              options={classes.map((item) => ({
                value: String(item.id),
                label: item.name,
              }))}
              disabled={locked || !classes.length || !!classesError}
              onValueChange={(value) => {
                const id = Number(value);
                const matched = classes.find((item) => item.id === id);
                if (!matched) return;
                onChange({
                  ...input,
                  classId: matched.id,
                  className: matched.name,
                });
              }}
            />
            {classesError && (
              <p role="alert" className="text-xs text-destructive">
                {classesError}
                <Button type="button" variant="outline" onClick={retryClasses}>
                  重试分类
                </Button>
              </p>
            )}
          </Field>
          <Field>
            <FieldLabel htmlFor="cms-writer">作者</FieldLabel>
            <Input
              id="cms-writer"
              placeholder="署名作者"
              value={input.writer}
              onChange={(event) =>
                onChange({ ...input, writer: event.target.value })
              }
            />
          </Field>
        </FieldGroup>
      </section>

      <div className="rounded-xl border bg-card p-3.5">
        <EditorCoverGrid
          input={input}
          locked={locked}
          onChange={onChange}
          onPreview={setPreview}
          onSelectFile={image.start}
          onPasteImage={image.paste}
        />
      </div>

      <section className="rounded-xl border bg-card p-3.5">
        <FieldGroup className="gap-3">
          <Field>
            <div className="flex items-center justify-between gap-2">
              <FieldLabel htmlFor="cms-summary">摘要</FieldLabel>
              <span className="text-xs tabular-nums text-muted-foreground">
                {summaryLength} 字
              </span>
            </div>
            <Textarea
              id="cms-summary"
              rows={3}
              placeholder="填写文章简介"
              value={input.smallText}
              onChange={(event) =>
                onChange({ ...input, smallText: event.target.value })
              }
            />
          </Field>
          <Field>
            <div className="flex items-center justify-between gap-2">
              <FieldLabel htmlFor="cms-tag">标签</FieldLabel>
              <span className="text-xs tabular-nums text-muted-foreground">
                {input.tags.length} 个
              </span>
            </div>
            {input.tags.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {input.tags.map((value, index) => (
                  <Badge
                    key={`${value}-${index}`}
                    variant="secondary"
                    className="gap-1 py-1 pr-1.5 pl-2.5 text-xs"
                  >
                    <span>{value}</span>
                    <button
                      type="button"
                      aria-label={`移除标签 ${value}`}
                      disabled={locked}
                      className="inline-flex size-5 min-h-0! min-w-0! items-center justify-center rounded-sm text-muted-foreground hover:bg-muted"
                      onClick={() =>
                        onChange({
                          ...input,
                          tags: input.tags.filter((_, i) => i !== index),
                        })
                      }
                    >
                      ×
                    </button>
                  </Badge>
                ))}
              </div>
            )}
            <div className="flex gap-2">
              <Input
                id="cms-tag"
                value={tag}
                placeholder="输入标签后按回车"
                onChange={(event) => setTag(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                    event.preventDefault();
                    addTag();
                  }
                }}
              />
              <Button
                type="button"
                variant="outline"
                className="shrink-0"
                onClick={addTag}
              >
                添加标签
              </Button>
            </div>
          </Field>
        </FieldGroup>
      </section>

      <section className="rounded-xl border bg-card p-3.5">
        <Field>
          <FieldLabel htmlFor="cms-source">来源链接</FieldLabel>
          <div className="flex gap-1.5">
            <Input
              id="cms-source"
              className="font-mono text-xs"
              placeholder="https://"
              value={input.sourceUrl}
              onChange={(event) =>
                onChange({ ...input, sourceUrl: event.target.value })
              }
            />
            <Button
              type="button"
              variant="outline"
              size="icon"
              aria-label="复制来源链接"
              disabled={!input.sourceUrl.trim()}
              onClick={() => {
                void navigator.clipboard
                  ?.writeText(input.sourceUrl.trim())
                  .then(() => toast.success("已复制来源链接"))
                  .catch(() => toast.error("复制失败"));
              }}
            >
              <CopyIcon />
            </Button>
            <Button
              type="button"
              variant="outline"
              size="icon"
              aria-label="打开来源链接"
              disabled={!canOpenSource}
              onClick={() => {
                void articleService
                  .openLink(input.sourceUrl.trim())
                  .catch((reason: unknown) =>
                    toast.error(
                      reason instanceof Error ? reason.message : "打开链接失败",
                    ),
                  );
              }}
            >
              <ExternalLinkIcon />
            </Button>
          </div>
        </Field>
      </section>
    </fieldset>
  );

  const desktopFields = (
    <fieldset disabled={locked} className="article-inspector-fieldset">
      {/* 分组 1：标题与归属 */}
      <section className="article-prop-section">
        <div className="article-section-head">
          <span className="article-section-title">标题与归属</span>
        </div>
        <Field className="article-title-inspector-field">
          <div className="article-field-label-row">
            <FieldLabel htmlFor="cms-title">标题 *</FieldLabel>
            <span
              className={cn(
                "article-field-counter",
                titleLength === 0 && "is-error",
                titleLength > 36 && "is-warn",
              )}
            >
              {titleLength} 字
            </span>
          </div>
          <Textarea
            id="cms-title"
            rows={2}
            className="article-title-textarea"
            value={input.title}
            placeholder="输入文章标题"
            onChange={(event) =>
              onChange({ ...input, title: event.target.value })
            }
          />
        </Field>
        <div className="article-field-row-2">
          <Field>
            <FieldLabel htmlFor="cms-class">分类 *</FieldLabel>
            <SearchableSelect
              portalContainer={portalContainer}
              id="cms-class"
              value={String(input.classId)}
              options={classes.map((item) => ({
                value: String(item.id),
                label: item.name,
              }))}
              disabled={locked || !classes.length || !!classesError}
              onValueChange={(value) => {
                const id = Number(value);
                const matched = classes.find((item) => item.id === id);
                if (!matched) return;
                onChange({
                  ...input,
                  classId: matched.id,
                  className: matched.name,
                });
              }}
            />
            {classesError && (
              <p role="alert" className="text-xs text-destructive">
                {classesError}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={retryClasses}
                >
                  重试分类
                </Button>
              </p>
            )}
          </Field>
          <Field>
            <FieldLabel htmlFor="cms-writer">作者</FieldLabel>
            <Input
              id="cms-writer"
              value={input.writer}
              placeholder="署名作者"
              onChange={(event) =>
                onChange({ ...input, writer: event.target.value })
              }
            />
          </Field>
        </div>
      </section>

      {/* 分组 2：三图封面可视化网格 */}
      <EditorCoverGrid
        input={input}
        locked={locked}
        onChange={onChange}
        onPreview={setPreview}
        onSelectFile={image.start}
        onPasteImage={image.paste}
      />

      {/* 分组 3：摘要与标签 */}
      <section className="article-prop-section">
        <div className="article-section-head">
          <span className="article-section-title">摘要与标签</span>
        </div>
        <Field>
          <div className="article-field-label-row">
            <FieldLabel htmlFor="cms-summary">摘要</FieldLabel>
            <span className="article-field-counter">{summaryLength} 字</span>
          </div>
          <Textarea
            id="cms-summary"
            rows={3}
            value={input.smallText}
            placeholder="填写文章简介"
            onChange={(event) =>
              onChange({ ...input, smallText: event.target.value })
            }
          />
        </Field>
        <Field className="mt-3">
          <div className="article-field-label-row">
            <FieldLabel htmlFor="cms-tag">标签</FieldLabel>
            <span className="article-field-counter">
              {input.tags.length} 个
            </span>
          </div>
          {input.tags.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {input.tags.map((value, index) => (
                <Badge
                  key={`${value}-${index}`}
                  variant="secondary"
                  className="article-tag-chip"
                >
                  <span>{value}</span>
                  <button
                    type="button"
                    aria-label={`移除标签 ${value}`}
                    disabled={locked}
                    onClick={() =>
                      onChange({
                        ...input,
                        tags: input.tags.filter((_, i) => i !== index),
                      })
                    }
                  >
                    ×
                  </button>
                </Badge>
              ))}
            </div>
          )}
          <div className="flex gap-1.5">
            <Input
              id="cms-tag"
              value={tag}
              placeholder="输入标签后按回车"
              onChange={(event) => setTag(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  addTag();
                }
              }}
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="shrink-0"
              aria-label="添加标签"
              onClick={addTag}
            >
              <PlusIcon data-icon="inline-start" />
              添加
            </Button>
          </div>
        </Field>
      </section>

      {/* 分组 4：来源溯源 */}
      <section className="article-prop-section">
        <div className="article-section-head">
          <span className="article-section-title">来源溯源</span>
        </div>
        <Field>
          <FieldLabel htmlFor="cms-source">来源链接</FieldLabel>
          <div className="flex gap-1.5">
            <Input
              id="cms-source"
              className="font-mono text-xs"
              value={input.sourceUrl}
              placeholder="https://"
              onChange={(event) =>
                onChange({ ...input, sourceUrl: event.target.value })
              }
            />
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label="复制来源链接"
              title="复制来源链接"
              disabled={!input.sourceUrl.trim()}
              onClick={() => {
                void navigator.clipboard
                  ?.writeText(input.sourceUrl.trim())
                  .then(() => toast.success("已复制来源链接"))
                  .catch(() => toast.error("复制失败"));
              }}
            >
              <CopyIcon />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label="打开来源链接"
              title="在系统浏览器打开"
              disabled={!canOpenSource}
              onClick={() => {
                void articleService
                  .openLink(input.sourceUrl.trim())
                  .catch((reason: unknown) =>
                    toast.error(
                      reason instanceof Error ? reason.message : "打开链接失败",
                    ),
                  );
              }}
            >
              <ExternalLinkIcon />
            </Button>
          </div>
        </Field>
      </section>
    </fieldset>
  );

  const body = (
    <div className={android ? "flex flex-col gap-2" : "article-writing-body"}>
      <Suspense fallback={<Skeleton className="h-80" />}>
        <RichTextEditor
          title={input.title}
          presentation={android ? "default" : "workspace"}
          // 不同文章持有独立编辑器，避免复用旧文档及上传结果。
          key={input.id}
          initialHtml={input.newsText}
          disabled={locked}
          onUploading={onUploading}
          onError={onError}
          onWorkspaceChange={android ? undefined : setWorkspace}
          onChange={(newsText) =>
            latest.current.onChange({
              ...latest.current.input,
              newsText,
            })
          }
        />
      </Suspense>
    </div>
  );

  const errorMessage = (
    <>
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
    </>
  );

  function jumpToPage(index: number, position: number) {
    setActivePage(index);
    if (tab !== "body") setTab("body");
    workspace?.locatePage(position);
  }

  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open && !locked) onClose();
      }}
    >
      <SheetContent
        ref={setPortalContainer}
        data-article-dialog={isAndroid() ? "edit" : undefined}
        onOpenAutoFocus={focusOverlayContent}
        side="right"
        className={cn(
          "gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-5xl",
          !android && "article-editor-sheet",
        )}
        showCloseButton={false}
        onInteractOutside={(event) => event.preventDefault()}
        onKeyDownCapture={(event) => {
          if (
            event.key.toLowerCase() !== "s" ||
            !event.ctrlKey ||
            event.shiftKey ||
            event.altKey ||
            event.metaKey ||
            event.nativeEvent.isComposing ||
            event.nativeEvent.keyCode === 229
          )
            return;
          event.preventDefault();
          // Portal 内的子弹框也会沿 React 树冒泡，只保存主编辑层。
          if (
            event.repeat ||
            locked ||
            !(event.target instanceof Element) ||
            event.target.closest('[role="dialog"]') !== event.currentTarget
          )
            return;
          event.currentTarget
            .querySelector<HTMLFormElement>("#cms-article-edit")
            ?.requestSubmit();
        }}
      >
        {isAndroid() ? (
          <>
            <SheetHeader className="shrink-0 border-b bg-card px-2 py-2">
              <div className="flex items-center gap-1.5">
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="返回文章列表"
                  disabled={locked}
                  onClick={onClose}
                >
                  <ArrowLeft />
                </Button>
                <div className="min-w-0 flex-1">
                  <SheetTitle className="truncate text-[15px] font-semibold">
                    编辑文章 · {input.id}
                  </SheetTitle>
                  <SheetDescription className="truncate text-xs">
                    保存修改到 CMS。正文保留原有图片和分页标记。
                  </SheetDescription>
                </div>
                <Badge
                  variant={dirty ? "default" : "secondary"}
                  className="shrink-0 text-[11px]"
                >
                  {dirty ? "未保存" : "未修改"}
                </Badge>
              </div>
            </SheetHeader>
            {/* forceMount 保留编辑器、选区、撤销栈及各页签独立滚动位置。 */}
            <form
              id="cms-article-edit"
              className="flex min-h-0 flex-1 flex-col"
              onSubmit={(event) => {
                event.preventDefault();
                if (!locked) onSave();
              }}
            >
              <Tabs
                value={tab}
                onValueChange={(value) => {
                  if (tab === "info")
                    scrollPositions.current.info =
                      infoViewport.current?.scrollTop ?? 0;
                  else
                    scrollPositions.current.body =
                      bodyViewport.current?.scrollTop ?? 0;
                  setTab(value);
                }}
                className="min-h-0 flex-1 gap-0"
              >
                <TabsList className="mx-4 my-2 shrink-0">
                  <TabsTrigger value="info">基本信息</TabsTrigger>
                  <TabsTrigger value="body">正文</TabsTrigger>
                </TabsList>
                <TabsContent
                  forceMount
                  value="info"
                  hidden={tab !== "info"}
                  className="min-h-0 data-[state=inactive]:hidden"
                >
                  <ScrollArea
                    className="h-full"
                    viewportRef={infoViewport}
                    viewportProps={{ className: "overscroll-contain" }}
                  >
                    <div className="p-4">{androidFields}</div>
                  </ScrollArea>
                </TabsContent>
                <TabsContent
                  forceMount
                  value="body"
                  hidden={tab !== "body"}
                  className="min-h-0 data-[state=inactive]:hidden"
                >
                  <ScrollArea
                    className="h-full"
                    viewportRef={bodyViewport}
                    viewportProps={{ className: "overscroll-contain" }}
                  >
                    <div className="p-2">{body}</div>
                  </ScrollArea>
                </TabsContent>
              </Tabs>
              <div className="max-h-20 shrink-0 overflow-auto px-4">
                {errorMessage}
              </div>
            </form>
            <SheetFooter className="shrink-0 flex-row gap-2 border-t bg-card px-3 py-2">
              <Button
                variant="outline"
                className="flex-1"
                disabled={locked}
                onClick={onClose}
              >
                取消
              </Button>
              <Button
                type="submit"
                form="cms-article-edit"
                className="flex-[2]"
                disabled={locked}
                title="保存修改（Ctrl+S）"
                aria-keyshortcuts="Control+s"
              >
                {saveButtonLabel}
              </Button>
            </SheetFooter>
          </>
        ) : (
          <>
            <SheetHeader className="article-editor-header shrink-0 border-b">
              <div className="article-header-context">
                <span className="article-header-view">{viewLabel}</span>
                <span className="article-header-slash" aria-hidden="true">
                  /
                </span>
                <SheetTitle className="article-header-title">
                  编辑文章
                  <span className="article-header-id"> · {input.id}</span>
                </SheetTitle>
                <SheetDescription className="sr-only">
                  {dirty
                    ? "有未保存的修改，保存后写入 CMS"
                    : "当前编辑中的内容，保存后写入 CMS"}
                </SheetDescription>
                <span
                  className={cn(
                    "article-status-pill",
                    workspace?.protectedMode
                      ? "is-protected"
                      : dirty
                        ? "is-dirty"
                        : undefined,
                  )}
                >
                  <span className="article-status-dot" aria-hidden="true" />
                  {workspace?.protectedMode
                    ? dirty
                      ? "正文保护 · 元数据有未保存修改"
                      : "正文保护 · 仅元数据可改"
                    : dirty
                      ? "未保存修改"
                      : "未修改"}
                </span>
                <span
                  className="article-header-name"
                  title={input.title.trim() || "未命名文章"}
                >
                  {input.title.trim() || "未命名文章"}
                </span>
              </div>
              <div className="article-header-actions">
                <Button
                  className={cn(
                    "article-info-toggle",
                    !infoHidden && "is-open",
                  )}
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  title="收起 / 展开文章信息栏"
                  aria-label="文章信息"
                  aria-expanded={!infoHidden}
                  onClick={() => setInfoHidden(!infoHidden)}
                >
                  <PanelRight />
                </Button>
                <span className="article-header-divider" aria-hidden="true" />
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={locked}
                  onClick={onClose}
                >
                  取消
                </Button>
                <Button
                  type="submit"
                  form="cms-article-edit"
                  size="sm"
                  disabled={locked}
                  title="保存修改（Ctrl+S）"
                  aria-keyshortcuts="Control+s"
                >
                  {saveButtonLabel}
                  {!locked && (
                    <kbd aria-hidden="true" className="article-save-kbd">
                      Ctrl+S
                    </kbd>
                  )}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label="关闭文章编辑"
                  title="关闭"
                  disabled={locked}
                  onClick={onClose}
                >
                  <X />
                </Button>
              </div>
            </SheetHeader>
            <form
              id="cms-article-edit"
              className={cn(
                "article-editor-form",
                infoHidden && "article-info-hidden",
                tab === "info" && "article-tab-info",
                tab === "outline" && "article-tab-outline",
              )}
              onSubmit={(event) => {
                event.preventDefault();
                if (!locked) onSave();
              }}
            >
              <Tabs
                value={tab}
                onValueChange={(value) => {
                  setTab(value);
                  if (value === "info") setInspectorTab("info");
                  else if (value === "outline") setInspectorTab("outline");
                }}
                className="article-editor-tabs"
              >
                <TabsList>
                  <TabsTrigger
                    value="body"
                    id="article-body-tab"
                    aria-controls="article-body-panel"
                  >
                    正文
                  </TabsTrigger>
                  <TabsTrigger
                    value="info"
                    id="article-info-tab"
                    aria-controls="article-info-panel"
                  >
                    文章信息
                  </TabsTrigger>
                  <TabsTrigger
                    value="outline"
                    id="article-outline-tab"
                    aria-controls="article-info-panel"
                  >
                    分页大纲
                    {workspace && !workspace.protectedMode && (
                      <span aria-hidden="true" className="article-tab-badge">
                        {workspace.pages.length}
                      </span>
                    )}
                  </TabsTrigger>
                </TabsList>
              </Tabs>
              <div className="article-editor-columns">
                <section
                  className="article-writing-pane"
                  role="tabpanel"
                  id="article-body-panel"
                  aria-labelledby="article-body-tab"
                >
                  {body}
                </section>
                <aside
                  className="article-info"
                  role="tabpanel"
                  id="article-info-panel"
                  aria-labelledby="article-info-tab"
                >
                  <div
                    className="article-inspector-tabs"
                    role="group"
                    aria-label="右侧面板切换"
                  >
                    <button
                      type="button"
                      className={cn(
                        "article-inspector-tab",
                        inspectorTab === "info" && "is-active",
                      )}
                      aria-pressed={inspectorTab === "info"}
                      onClick={() => setInspectorTab("info")}
                    >
                      文章信息
                    </button>
                    <button
                      type="button"
                      className={cn(
                        "article-inspector-tab",
                        inspectorTab === "outline" && "is-active",
                      )}
                      aria-pressed={inspectorTab === "outline"}
                      onClick={() => setInspectorTab("outline")}
                    >
                      分页大纲
                      {workspace && !workspace.protectedMode && (
                        <span aria-hidden="true" className="article-tab-badge">
                          {workspace.pages.length}
                        </span>
                      )}
                    </button>
                  </div>
                  <ScrollArea
                    className={cn(
                      "min-h-0 flex-1",
                      inspectorTab !== "info" && "hidden",
                    )}
                    viewportRef={infoViewport}
                    viewportProps={{
                      "aria-label": "文章信息",
                      tabIndex: 0,
                      className: "overscroll-contain",
                    }}
                  >
                    <div className="article-info-fields">{desktopFields}</div>
                  </ScrollArea>
                  {inspectorTab === "outline" && (
                    <EditorOutlinePanel
                      workspace={workspace}
                      activePage={activePage}
                      locked={locked}
                      onSelectPage={jumpToPage}
                    />
                  )}
                </aside>
              </div>
              <div className="article-save-error" aria-live="polite">
                {errorMessage}
              </div>
            </form>
            <footer className="article-editor-statusbar">
              {workspace && !workspace.protectedMode ? (
                <>
                  <span className="article-status-metrics">
                    {workspace.totalCharacters} 字 · {workspace.pages.length} 页
                  </span>
                  <div
                    className="article-page-jump-pills"
                    aria-label="快速跳转页码"
                  >
                    {workspace.pages.map((page, index) => (
                      <button
                        key={`${page.from}-${index}`}
                        type="button"
                        className="article-page-jump-pill"
                        disabled={locked}
                        title={`跳转到第 ${index + 1} 页`}
                        onClick={() => jumpToPage(index, page.from)}
                      >
                        P{index + 1} · {page.characters}字
                      </button>
                    ))}
                  </div>
                  <span className="article-status-tip">
                    拖动分页线调整位置 · 右键段落可插入分页
                  </span>
                </>
              ) : (
                <span className="article-status-tip">
                  {workspace?.protectedMode
                    ? "正文处于保护模式，可修改标题与文章信息并保存"
                    : "正在加载正文编辑器…"}
                </span>
              )}
              <span className="article-status-right">
                {image.working || uploading
                  ? "图片上传后仍需保存文章"
                  : "保存不执行审核或发布"}
              </span>
            </footer>
          </>
        )}
        {image.dialog}
        {
          <Dialog
            open={!!preview}
            onOpenChange={(open) => {
              if (!open) setPreview(null);
            }}
          >
            <DialogContent
              data-article-dialog={android ? "image" : undefined}
              className={!android ? "article-image-dialog" : undefined}
            >
              <DialogTitle>文章图片</DialogTitle>
              <DialogDescription>查看原图</DialogDescription>
              <ScrollArea className="flex-1">
                {preview && (
                  <MaterialImage url={preview} label="文章图片预览" />
                )}
              </ScrollArea>
              <DialogFooter>
                <Button variant="outline" onClick={() => setPreview(null)}>
                  关闭
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        }
      </SheetContent>
    </Sheet>
  );
}
