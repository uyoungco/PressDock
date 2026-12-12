import { Extension } from "@tiptap/core";
import type { Fragment, Node, ResolvedPos } from "@tiptap/pm/model";
import { closeHistory } from "@tiptap/pm/history";
import { Plugin, PluginKey, Selection, TextSelection } from "@tiptap/pm/state";
import type { EditorState } from "@tiptap/pm/state";
import { Decoration, DecorationSet, type EditorView } from "@tiptap/pm/view";
import { buttonVariants } from "@/components/ui/button";
import { isAndroid } from "@/lib/platform";
import { createPageBreakDrag } from "./editor-page-break-drag";

export const pageBreak = "[!--empirenews.page--]";
export const isPageBreak = (node: Node | null | undefined) =>
  node?.type.name === "paragraph" && node.textContent === pageBreak;

// Decoration 使用原生 DOM，不为编辑器内的小图标创建独立 React 根。
function pageBreakIcon(kind: "grip" | "arrow" | "trash" | "up" | "down") {
  const namespace = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(namespace, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  svg.classList.add("cms-page-break-icon");
  if (kind === "grip") {
    for (const cx of [9, 15])
      for (const cy of [5, 12, 19]) {
        const dot = document.createElementNS(namespace, "circle");
        dot.setAttribute("cx", String(cx));
        dot.setAttribute("cy", String(cy));
        dot.setAttribute("r", "1");
        svg.append(dot);
      }
  } else {
    const path = document.createElementNS(namespace, "path");
    path.setAttribute(
      "d",
      kind === "arrow"
        ? "M5 12h14m-6-6 6 6-6 6"
        : kind === "up"
          ? "m18 15-6-6-6 6"
          : kind === "down"
            ? "m6 9 6 6 6-6"
            : "M3 6h18M9 6V4h6v2M5 6l1 14h12l1-14M10 10v6m4-6v6",
    );
    svg.append(path);
  }
  return svg;
}

type PageBreak = { position: number; size: number; nested: boolean };
const breakCache = new WeakMap<Node, PageBreak[]>();

export function readPageBreaks(doc: Node) {
  const cached = breakCache.get(doc);
  if (cached) return cached;
  const breaks: PageBreak[] = [];
  doc.descendants((node, position) => {
    if (!isPageBreak(node)) return;
    breaks.push({
      position,
      size: node.nodeSize,
      nested: doc.resolve(position).depth > 0,
    });
    return false;
  });
  breakCache.set(doc, breaks);
  return breaks;
}

function hasContent(content: Fragment) {
  let found = false;
  content.descendants((node) => {
    if (
      (node.isText && /\S/u.test(node.textContent)) ||
      ["image", "horizontalRule"].includes(node.type.name)
    )
      found = true;
    return !found;
  });
  return found;
}

// 插入与移动共用边界规则，不依赖 HTML 预览模块，避免扩展初始化的循环依赖。
export function insertionBoundary(doc: Node, selectionEnd: number) {
  const resolved = doc.resolve(selectionEnd);
  let position = resolved.depth ? resolved.after(1) : selectionEnd;
  let next = doc.nodeAt(position);
  while (next?.attrs.class === "img-caption" && !isPageBreak(next)) {
    position += next.nodeSize;
    next = doc.nodeAt(position);
  }
  const breaks = readPageBreaks(doc);
  if (breaks.some((item) => item.nested)) return null;
  const preceding = breaks.filter((item) => item.position < position);
  const previous = preceding[preceding.length - 1];
  const following = breaks.find((item) => item.position >= position);
  if (
    !hasContent(
      doc.slice(previous ? previous.position + previous.size : 0, position)
        .content,
    ) ||
    !hasContent(
      doc.slice(position, following?.position ?? doc.content.size).content,
    )
  )
    return null;
  return position;
}

function moveTransaction(state: EditorState, source: number, target: number) {
  const { doc } = state;
  const item = readPageBreaks(doc).find((b) => b.position === source);
  if (
    !item ||
    readPageBreaks(doc).some((b) => b.nested) ||
    !Number.isInteger(target) ||
    target < 0 ||
    target > doc.content.size ||
    (target >= source && target <= source + item.size) ||
    doc.resolve(target).depth !== 0
  )
    return null;
  const transaction = state.tr.delete(source, source + item.size);
  const position = transaction.mapping.map(target);
  if (insertionBoundary(transaction.doc, position) !== position) return null;
  transaction.insert(position, doc.nodeAt(source)!);
  transaction.setSelection(
    contentSelection(transaction.doc, position + item.size, 1),
  );
  return transaction;
}

export function movePageBreakAt(
  view: EditorView,
  sourcePosition: number,
  targetPosition: number,
) {
  if (!view.editable || view.composing || isAndroid()) return false;
  const transaction = moveTransaction(
    view.state,
    sourcePosition,
    targetPosition,
  );
  if (!transaction) return false;
  view.dispatch(closeHistory(transaction));
  view.dispatch(closeHistory(view.state.tr).setMeta("addToHistory", false));
  view.focus();
  return true;
}

// 移动端不使用指针拖拽，通过显式按钮将分页符按顶层内容块精确上移/下移。
function adjacentStepTarget(
  state: EditorState,
  source: number,
  direction: -1 | 1,
) {
  const candidates = dragBoundaries(state, source).filter((item) => item.valid);
  if (direction < 0) {
    const before = candidates.filter((item) => item.position < source);
    return before.length ? before[before.length - 1].position : null;
  }
  const after = candidates.find((item) => item.position > source);
  return after ? after.position : null;
}

export function stepPageBreakAt(
  view: EditorView,
  sourcePosition: number,
  direction: -1 | 1,
) {
  if (!view.editable || view.composing) return false;
  const target = adjacentStepTarget(view.state, sourcePosition, direction);
  if (target === null) return false;
  const transaction = moveTransaction(view.state, sourcePosition, target);
  if (!transaction) return false;
  view.dispatch(closeHistory(transaction));
  view.dispatch(closeHistory(view.state.tr).setMeta("addToHistory", false));
  view.focus();
  return true;
}

function dragBoundaries(state: EditorState, source: number) {
  const { doc } = state;
  const item = readPageBreaks(doc).find((b) => b.position === source);
  if (!item) return [];
  const removed = state.tr.delete(source, source + item.size);
  const positions: { position: number; valid: boolean }[] = [];
  doc.forEach((node, position) => {
    // 跳过组内图注边界，使整组图文只在前后参与吸附。
    if (node.attrs.class === "img-caption" && !isPageBreak(node)) return;
    const mapped = removed.mapping.map(position);
    positions.push({
      position,
      valid:
        position !== source &&
        position !== source + item.size &&
        insertionBoundary(removed.doc, mapped) === mapped,
    });
  });
  positions.push({ position: doc.content.size, valid: false });
  return positions;
}

// 跳过连续分页，避免删除后把光标放进另一个隐藏的机器标记。
function contentSelection(doc: Node, position: number, direction: number) {
  for (const bias of [direction, -direction]) {
    let current = position;
    while (current >= 0 && current <= doc.content.size) {
      const selection = Selection.findFrom(doc.resolve(current), bias, true);
      if (!selection) break;
      if (!isPageBreak(selection.$from.parent)) return selection;
      current = bias > 0 ? selection.$from.after() : selection.$from.before();
    }
  }
  return Selection.near(doc.resolve(position));
}

function commitDeletion(
  view: EditorView,
  from: number,
  to: number,
  focus: boolean,
  preserveCursor: boolean,
  direction = 1,
) {
  if (!view.editable || readPageBreaks(view.state.doc).some((b) => b.nested))
    return false;
  const transaction = closeHistory(view.state.tr).delete(from, to);
  if (
    !preserveCursor ||
    !transaction.selection.empty ||
    isPageBreak(transaction.selection.$from.parent)
  ) {
    transaction.setSelection(
      contentSelection(transaction.doc, from, direction),
    );
  }
  view.dispatch(focus ? transaction.scrollIntoView() : transaction);
  view.dispatch(closeHistory(view.state.tr).setMeta("addToHistory", false));
  if (focus) view.focus();
  return true;
}

export function deletePageBreakAt(
  view: EditorView,
  position: number,
  focus = true,
) {
  const item = readPageBreaks(view.state.doc).find(
    (b) => b.position === position,
  );
  return item
    ? commitDeletion(view, position, position + item.size, focus, false)
    : false;
}

function adjacentCut($cursor: ResolvedPos, direction: number) {
  if (!$cursor.depth) return $cursor;
  if ($cursor.parent.type.spec.isolating) return null;
  for (let depth = $cursor.depth - 1; depth >= 0; depth--) {
    const hasSibling =
      direction < 0
        ? $cursor.index(depth) > 0
        : $cursor.indexAfter(depth) < $cursor.node(depth).childCount;
    if (hasSibling)
      return $cursor.doc.resolve(
        direction < 0 ? $cursor.before(depth + 1) : $cursor.after(depth + 1),
      );
    if ($cursor.node(depth).type.spec.isolating) break;
  }
  return null;
}

function deletionRange(state: EditorState, direction: number) {
  const { selection, doc } = state;
  const breaks = readPageBreaks(doc);
  if (!selection.empty) {
    const touched = breaks.filter(
      (b) => selection.from < b.position + b.size && selection.to > b.position,
    );
    if (!touched.length) return null;
    return {
      from: Math.min(selection.from, touched[0].position),
      to: Math.max(
        selection.to,
        touched[touched.length - 1].position + touched[touched.length - 1].size,
      ),
    };
  }
  const { $from } = selection;
  if (isPageBreak($from.parent))
    return { from: $from.before(), to: $from.after() };
  if (!(selection instanceof TextSelection) && $from.depth) return null;
  if (
    $from.depth &&
    $from.parentOffset !== (direction < 0 ? 0 : $from.parent.content.size)
  )
    return null;
  const cut = adjacentCut($from, direction);
  const node = direction < 0 ? cut?.nodeBefore : cut?.nodeAfter;
  if (!cut || !isPageBreak(node)) return null;
  const from = direction < 0 ? cut.pos - node!.nodeSize : cut.pos;
  return { from, to: from + node!.nodeSize };
}

export const CmsPagination = Extension.create({
  name: "cmsPaginationDisplay",
  // 在 StarterKit 的段落合并前消费分页删除，避免隐藏标记被并入正文。
  priority: 1000,
  addKeyboardShortcuts() {
    const remove = (direction: number) => {
      const range = deletionRange(this.editor.state, direction);
      if (!range) return false;
      commitDeletion(
        this.editor.view,
        range.from,
        range.to,
        true,
        this.editor.state.selection.empty,
        direction,
      );
      // 只读或嵌套保护时同样拦截，禁止默认合并操作破坏分页标记。
      return true;
    };
    return { Backspace: () => remove(-1), Delete: () => remove(1) };
  },
  addProseMirrorPlugins() {
    const editor = this.editor;
    type Display = {
      decorations: DecorationSet;
      drag: { source: number; target: number | null } | null;
    };
    const key = new PluginKey<Display>("cmsPaginationDisplay");
    const decorate = (doc: Node) => {
      const decorations: Decoration[] = [];
      readPageBreaks(doc).forEach((item, index) => {
        const { position, size } = item;
        const page = index + 1;
        decorations.push(
          Decoration.node(position, position + size, {
            class: "cms-page-break",
            contenteditable: "false",
            role: "group",
            "aria-label": `第 ${page} 页与第 ${page + 1} 页之间的分页点`,
            "data-page-label": `第 ${page} 页 / 第 ${page + 1} 页`,
            "data-cms-page-break-position": String(position),
          }),
          Decoration.inline(position + 1, position + size - 1, {
            class: "cms-page-break-source",
          }),
          Decoration.widget(
            position + 1,
            (view, getPos) => {
              const actions = document.createElement("span");
              actions.className = "cms-page-break-actions";
              const baseDisabled =
                !view.editable ||
                readPageBreaks(view.state.doc).some((b) => b.nested);
              if (isAndroid()) {
                for (const [dir, kind, text, labelText] of [
                  [-1, "up", "上移", `上移第 ${page} 页后的分页`],
                  [1, "down", "下移", `下移第 ${page} 页后的分页`],
                ] as const) {
                  const stepButton = document.createElement("button");
                  stepButton.type = "button";
                  stepButton.className = buttonVariants({
                    variant: "ghost",
                    size: "xs",
                    className: "cms-page-break-step",
                  });
                  stepButton.dataset.cmsStepPageBreak = String(dir);
                  stepButton.dataset.cmsStepPosition = String(position);
                  stepButton.setAttribute("aria-label", labelText);
                  stepButton.disabled =
                    baseDisabled ||
                    adjacentStepTarget(view.state, position, dir) === null;
                  const stepLabel = document.createElement("span");
                  stepLabel.textContent = text;
                  stepButton.append(pageBreakIcon(kind), stepLabel);
                  stepButton.addEventListener("mousedown", (event) =>
                    event.preventDefault(),
                  );
                  stepButton.addEventListener("click", () => {
                    const current = getPos();
                    if (current !== undefined)
                      stepPageBreakAt(view, current - 1, dir);
                  });
                  actions.append(stepButton);
                }
              }
              const button = document.createElement("button");
              button.type = "button";
              button.className = buttonVariants({
                variant: "ghost",
                size: "xs",
                className: "cms-page-break-delete",
              });
              button.dataset.cmsDeletePageBreak = "";
              const label = document.createElement("span");
              label.className = "cms-page-break-delete-label";
              label.textContent = "删除分页";
              button.append(pageBreakIcon("trash"), label);
              button.setAttribute("aria-label", `删除第 ${page} 页后的分页`);
              button.disabled = baseDisabled;
              button.addEventListener("mousedown", (event) =>
                event.preventDefault(),
              );
              button.addEventListener("click", () => {
                const current = getPos();
                if (current !== undefined) deletePageBreakAt(view, current - 1);
              });
              actions.append(button);
              return actions;
            },
            {
              key: `cms-page-break-delete-${page}`,
              side: -1,
              stopEvent: () => true,
              ignoreSelection: true,
            },
          ),
        );
        decorations.push(
          Decoration.widget(
            position + 1,
            () => {
              const controls = document.createElement("span");
              controls.className = "cms-page-break-controls";
              controls.setAttribute("aria-hidden", "true");
              if (!isAndroid()) {
                const grip = document.createElement("span");
                grip.className = "cms-page-break-grip";
                grip.append(pageBreakIcon("grip"));
                controls.append(grip);
              }
              const name = document.createElement("span");
              name.className = "cms-page-break-name";
              name.textContent = "分页";
              const pages = document.createElement("span");
              pages.className = "cms-page-break-pages";
              const from = document.createElement("span");
              from.textContent = `第 ${page} 页`;
              const to = document.createElement("span");
              to.textContent = `第 ${page + 1} 页`;
              pages.append(from, pageBreakIcon("arrow"), to);
              controls.append(name, pages);
              if (!isAndroid()) {
                const hint = document.createElement("span");
                hint.className = "cms-page-break-hint";
                hint.textContent = "拖动调整位置";
                controls.append(hint);
              }
              return controls;
            },
            {
              key: `cms-page-break-controls-${page}`,
              side: -2,
              ignoreSelection: true,
            },
          ),
        );
      });
      return DecorationSet.create(doc, decorations);
    };
    const syncButtons = (view: EditorView) => {
      const disabled =
        !view.editable || readPageBreaks(view.state.doc).some((b) => b.nested);
      view.dom
        .querySelectorAll<HTMLButtonElement>("[data-cms-delete-page-break]")
        .forEach((button) => {
          button.disabled = disabled;
        });
      view.dom
        .querySelectorAll<HTMLButtonElement>("[data-cms-step-page-break]")
        .forEach((button) => {
          const dir = Number(button.dataset.cmsStepPageBreak) as -1 | 1;
          const pos = Number(button.dataset.cmsStepPosition);
          button.disabled =
            disabled || adjacentStepTarget(view.state, pos, dir) === null;
        });
    };
    return [
      new Plugin<Display>({
        key,
        state: {
          init: (_, state) => ({
            decorations: decorate(state.doc),
            drag: null,
          }),
          apply: (transaction, value) => {
            if (transaction.docChanged)
              return { decorations: decorate(transaction.doc), drag: null };
            const preview = transaction.getMeta(key) as
              Display["drag"] | undefined;
            return preview === undefined ? value : { ...value, drag: preview };
          },
        },
        props: {
          decorations(state) {
            const display = key.getState(state)!;
            const breaks = readPageBreaks(state.doc);
            const enabled =
              editor.options.editable &&
              !isAndroid() &&
              !breaks.some((b) => b.nested);
            const controls = breaks.map(({ position, size }) =>
              Decoration.node(position, position + size, {
                "data-cms-page-break-draggable": String(enabled),
                title: enabled ? "拖动调整分页" : "",
              }),
            );
            const base = display.decorations.add(state.doc, controls);
            if (!display.drag) return base;
            const { source, target } = display.drag;
            const decorations = [
              Decoration.node(
                source,
                source + state.doc.nodeAt(source)!.nodeSize,
                {
                  class: "cms-page-break-drag-source",
                },
              ),
            ];
            if (target !== null)
              decorations.push(
                Decoration.widget(
                  target,
                  () => {
                    const indicator = document.createElement("span");
                    indicator.className = "cms-page-break-drop-target";
                    indicator.setAttribute("aria-hidden", "true");
                    const label = document.createElement("span");
                    label.className = "cms-page-break-drop-label";
                    label.textContent = "松开鼠标，在此分页";
                    indicator.append(label);
                    return indicator;
                  },
                  { key: "cms-page-break-drop-target", side: -1 },
                ),
              );
            return base.add(state.doc, decorations);
          },
        },
        view(view) {
          syncButtons(view);
          const drag = createPageBreakDrag(view, {
            boundaries: (source) => dragBoundaries(view.state, source),
            move: (source, target) => movePageBreakAt(view, source, target),
            preview: (source, target) => {
              view.dispatch(
                view.state.tr
                  .setMeta(key, source === null ? null : { source, target })
                  .setMeta("addToHistory", false),
              );
            },
          });
          return {
            update() {
              syncButtons(view);
              drag.update();
            },
            destroy: drag.destroy,
          };
        },
      }),
    ];
  },
});
