import { Editor } from "@tiptap/core";
import { EditorView } from "@tiptap/pm/view";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { TooltipProvider } from "@/components/ui/tooltip";
import {
  editorExtensions,
  parseCompatible,
  prepareHtml,
} from "@/features/cms-articles/editor-content";
import {
  movePageBreakAt,
  pageBreak,
  readPageBreaks,
} from "@/features/cms-articles/editor-page-break";
import { readPagination } from "@/features/cms-articles/editor-pagination";
import RichTextEditor from "@/features/cms-articles/RichTextEditor";
import { invalidateClientRequests } from "@/services/tauri/client";
import * as platform from "@/lib/platform";

const marker = `<p>${pageBreak}</p>`;
const a = '<p style="text-align: center"><strong>【演示】甲段</strong></p>';
const b = '<p><a href="https://example.com/">乙段</a></p>';
const c = "<blockquote><p>丙段</p><p>引用内容</p></blockquote>";
const d = "<ul><li><p>丁段</p></li><li><p>列表内容</p></li></ul>";
const html = a + b + marker + c + d;
const editors: Editor[] = [];
let frames: Map<number, FrameRequestCallback>;
let nextFrame: number;

beforeEach(() => {
  vi.spyOn(window, "scrollBy").mockImplementation(() => undefined);
  frames = new Map();
  nextFrame = 0;
  vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => {
    frames.set(++nextFrame, callback);
    return nextFrame;
  });
  vi.spyOn(window, "cancelAnimationFrame").mockImplementation((id) => {
    frames.delete(id);
  });
  vi.spyOn(EditorView.prototype, "coordsAtPos").mockReturnValue({
    left: 0,
    right: 1,
    top: 0,
    bottom: 1,
  });
});

afterEach(() => {
  editors.splice(0).forEach((editor) => {
    const element = editor.options.element;
    if (!editor.isDestroyed) editor.destroy();
    if (element instanceof HTMLElement) element.remove();
  });
});

function mount(content = html) {
  const element = document.createElement("div");
  document.body.append(element);
  const editor = new Editor({
    element,
    extensions: editorExtensions,
    content: parseCompatible(prepareHtml(content).body).toJSON(),
    injectCSS: false,
  });
  editors.push(editor);
  return editor;
}

function offsets(editor: Editor) {
  const result: number[] = [];
  editor.state.doc.forEach((_node, pos) => result.push(pos));
  return result;
}

function contentNodes(editor: Editor) {
  const result: unknown[] = [];
  editor.state.doc.forEach((node) => {
    if (node.textContent !== pageBreak) result.push(node.toJSON());
  });
  return result;
}

function geometry(body: HTMLElement) {
  vi.spyOn(body, "getBoundingClientRect").mockImplementation(
    () => new DOMRect(100, 100, 500, 500),
  );
  // 根据正文元素计数，临时落点装饰不影响命中几何。
  [...body.children]
    .filter((el) => !el.classList.contains("cms-page-break-drop-target"))
    .forEach((element, i) => {
      vi.spyOn(element, "getBoundingClientRect").mockImplementation(
        () => new DOMRect(100, 100 + i * 100, 500, 80),
      );
    });
}

function pointer(
  target: Element | Document | Window,
  type: string,
  x: number,
  y: number,
  extra: PointerEventInit = {},
) {
  fireEvent(
    target,
    new PointerEvent(type, {
      bubbles: true,
      cancelable: true,
      pointerId: 1,
      pointerType: "mouse",
      isPrimary: true,
      button: 0,
      clientX: x,
      clientY: y,
      ...extra,
    }),
  );
}

function start(body: HTMLElement) {
  geometry(body);
  pointer(body.querySelector(".cms-page-break")!, "pointerdown", 300, 340);
  pointer(document, "pointermove", 300, 490);
}

function frame() {
  const queued = [...frames];
  frames.clear();
  queued.forEach(([, callback]) => callback(16));
}

describe("分页移动事务", () => {
  it.each(["up", "down"])(
    "向 %s 移动只改变分页位置，保留全部内容节点且可独立撤销重做",
    (direction) => {
      const editor = mount();
      const baseline = editor.state.doc;
      const content = contentNodes(editor);
      editor.commands.insertContentAt(1, "新增");
      const typed = editor.state.doc;
      const update = vi.fn();
      editor.on("update", update);
      const positions = offsets(editor);
      expect(
        movePageBreakAt(
          editor.view,
          positions[2],
          positions[direction === "up" ? 1 : 4],
        ),
      ).toBe(true);
      const moved = editor.state.doc;
      expect(update).toHaveBeenCalledTimes(1);
      expect(readPageBreaks(moved)).toHaveLength(1);
      expect(moved.child(direction === "up" ? 1 : 3).textContent).toBe(
        pageBreak,
      );
      const typedContent = contentNodes(editor);
      expect(typedContent.slice(1)).toEqual(content.slice(1));
      editor.commands.undo();
      expect(editor.state.doc.eq(typed)).toBe(true);
      editor.commands.undo();
      expect(editor.state.doc.eq(baseline)).toBe(true);
      editor.commands.redo();
      editor.commands.redo();
      expect(editor.state.doc.eq(moved)).toBe(true);
      expect(editor.state.selection.$from.parent.textContent).not.toBe(
        pageBreak,
      );
    },
  );

  it("跨多个分页移动后更新页码、字数和 HTML，再次解析保留相同分页", () => {
    const editor = mount(a + marker + b + marker + c + marker + d + a);
    const content = contentNodes(editor);
    expect(
      movePageBreakAt(editor.view, offsets(editor)[1], offsets(editor)[7]),
    ).toBe(true);
    expect(contentNodes(editor)).toEqual(content);
    const pagination = readPagination(editor.state.doc);
    expect(pagination.pages).toHaveLength(4);
    expect(pagination.pages.map((p) => p.characters)).toEqual([8, 6, 6, 6]);
    expect(
      [...editor.view.dom.querySelectorAll(".cms-page-break")].map((el) =>
        el.getAttribute("data-page-label"),
      ),
    ).toEqual(["第 1 页 / 第 2 页", "第 2 页 / 第 3 页", "第 3 页 / 第 4 页"]);
    const serialized = editor.getHTML();
    expect(serialized).not.toMatch(/cms-page-break|button|拖动|在此分页/);
    const reopened = mount(serialized);
    expect(reopened.state.doc.toJSON()).toEqual(editor.state.doc.toJSON());
  });

  it("拒绝文首、文末、段内、原位置和相邻分页导致的空页", () => {
    const editor = mount(a + marker + b + c + marker + d);
    const baseline = editor.state.doc;
    const source = offsets(editor)[1];
    const second = readPageBreaks(baseline)[1];
    const update = vi.fn();
    editor.on("update", update);
    for (const target of [
      0,
      baseline.content.size,
      -1,
      1.5,
      1,
      source,
      source + 1,
      source + baseline.child(1).nodeSize,
      second.position,
      second.position + second.size,
    ]) {
      expect(movePageBreakAt(editor.view, source, target)).toBe(false);
      expect(editor.state.doc).toBe(baseline);
    }
    expect(movePageBreakAt(editor.view, 1, offsets(editor)[3])).toBe(false);
    expect(update).not.toHaveBeenCalled();
  });

  it("图片与连续图注、列表和引用只能在整组前后分页", () => {
    const image =
      '<p><img src="https://example.com/demo.jpg" width="120" alt="演示图片"></p>';
    const captions =
      '<p class="img-caption">演示图注一</p><p class="img-caption">演示图注二</p>';
    const editor = mount(a + marker + b + image + captions + c + d);
    const baseline = editor.state.doc;
    const positions = offsets(editor);
    const source = positions[1];
    for (const index of [4, 5])
      expect(movePageBreakAt(editor.view, source, positions[index])).toBe(
        false,
      );
    expect(movePageBreakAt(editor.view, source, positions[6] + 2)).toBe(false);
    expect(movePageBreakAt(editor.view, source, positions[7] + 3)).toBe(false);
    expect(movePageBreakAt(editor.view, source, positions[6])).toBe(true);
    expect(editor.state.doc.child(4).eq(baseline.child(5))).toBe(true);
    expect(editor.state.doc.child(5).textContent).toBe(pageBreak);
    expect(editor.state.doc.child(6).eq(baseline.child(6))).toBe(true);
  });

  it("空段、空白和换行不作为独立页面，图片与分隔线可作为页面内容", () => {
    const editor = mount(a + marker + "<p> </p><p><br></p>" + b);
    expect(
      movePageBreakAt(editor.view, offsets(editor)[1], offsets(editor)[3]),
    ).toBe(true);
    const empty = mount("<p> </p><p><br></p>" + a + marker + b);
    expect(
      movePageBreakAt(empty.view, offsets(empty)[3], offsets(empty)[2]),
    ).toBe(false);
    for (const block of [
      '<p><img src="https://example.com/demo.jpg"></p>',
      "<hr>",
    ]) {
      const withContent = mount(block + a + marker + b);
      expect(
        movePageBreakAt(
          withContent.view,
          offsets(withContent)[2],
          offsets(withContent)[1],
        ),
      ).toBe(true);
    }
  });

  it("只读、嵌套分页和 Android 拒绝移动", () => {
    const editor = mount();
    const source = offsets(editor)[2],
      target = offsets(editor)[4];
    editor.setEditable(false, false);
    expect(movePageBreakAt(editor.view, source, target)).toBe(false);
    expect(editor.view.dom.querySelector(".cms-page-break")).toHaveAttribute(
      "data-cms-page-break-draggable",
      "false",
    );
    editor.setEditable(true, false);
    const nested = mount(html + "<blockquote>" + marker + "</blockquote>");
    expect(
      movePageBreakAt(nested.view, offsets(nested)[2], offsets(nested)[4]),
    ).toBe(false);
    vi.spyOn(platform, "isAndroid").mockReturnValue(true);
    expect(movePageBreakAt(editor.view, source, target)).toBe(false);
    const android = mount();
    expect(android.view.dom.querySelector(".cms-page-break-grip")).toBeNull();
    expect(android.view.dom.querySelector(".cms-page-break")).toHaveAttribute(
      "data-cms-page-break-draggable",
      "false",
    );
  });
});

describe("分页指针交互", () => {
  it("预览不修改正文或选区，松手后才提交一次；抓手及整行均可拖动", () => {
    const editor = mount();
    const baseline = editor.state.doc;
    const selection = editor.state.selection;
    const update = vi.fn();
    editor.on("update", update);
    start(editor.view.dom);
    frame();
    expect(
      editor.view.dom.querySelector(".cms-page-break-drop-target"),
    ).toBeInTheDocument();
    expect(
      editor.view.dom.querySelector(".cms-page-break-drop-target"),
    ).toBeInTheDocument();
    expect(editor.state.doc).toBe(baseline);
    expect(editor.state.selection.eq(selection)).toBe(true);
    expect(editor.getHTML()).not.toMatch(/cms-page-break|在此分页|拖动/);
    expect(update).not.toHaveBeenCalled();
    pointer(document, "pointerup", 300, 490);
    expect(update).toHaveBeenCalledTimes(1);
    expect(editor.state.doc.child(3).textContent).toBe(pageBreak);
    expect(
      editor.view.dom.querySelector(".cms-page-break-drop-target"),
    ).toBeNull();
    editor.commands.undo();
    expect(editor.state.doc.eq(baseline)).toBe(true);
    geometry(editor.view.dom);
    pointer(
      editor.view.dom.querySelector(".cms-page-break-grip")!,
      "pointerdown",
      300,
      340,
    );
    pointer(document, "pointermove", 300, 190);
    pointer(document, "pointerup", 300, 190);
    expect(editor.state.doc.child(1).textContent).toBe(pageBreak);
  });

  it.each([
    "escape",
    "outside",
    "original",
    "pointercancel",
    "blur",
    "readonly",
    "document-change",
  ])("%s 取消并清理预览、监听和动画", (reason) => {
    const editor = mount();
    const baseline = editor.state.doc;
    const update = vi.fn();
    editor.on("update", update);
    start(editor.view.dom);
    frame();
    if (reason === "escape") fireEvent.keyDown(document, { key: "Escape" });
    if (reason === "pointercancel")
      pointer(document, "pointercancel", 300, 490);
    if (reason === "blur") fireEvent(window, new Event("blur"));
    if (reason === "readonly") editor.setEditable(false, false);
    if (reason === "document-change")
      editor.commands.insertContentAt(1, "新增");
    pointer(
      document,
      "pointerup",
      reason === "outside" ? 700 : 300,
      reason === "original" ? 340 : 490,
    );
    expect(
      editor.view.dom.querySelector(".cms-page-break-drop-target"),
    ).toBeNull();
    expect(editor.view.dom).not.toHaveAttribute("data-cms-page-break-dragging");
    expect(frames.size).toBe(0);
    if (reason === "document-change") expect(update).toHaveBeenCalledTimes(1);
    else {
      expect(editor.state.doc).toBe(baseline);
      expect(update).not.toHaveBeenCalled();
    }
    pointer(document, "pointermove", 300, 190);
    frame();
    expect(
      editor.view.dom.querySelector(".cms-page-break-drop-target"),
    ).toBeNull();
  });

  it("点击、删除按钮、触摸和右键不会开始拖动", () => {
    const editor = mount();
    const body = editor.view.dom;
    geometry(body);
    const line = body.querySelector(".cms-page-break")!;
    pointer(line, "pointerdown", 300, 340);
    pointer(document, "pointerup", 300, 340);
    for (const [target, extra] of [
      [line, { pointerType: "touch" }],
      [line, { button: 2 }],
      [line.querySelector("button")!, {}],
    ] as const) {
      pointer(target, "pointerdown", 300, 340, extra);
      pointer(document, "pointermove", 300, 490, extra);
      pointer(document, "pointerup", 300, 490, extra);
      expect(body).not.toHaveAttribute("data-cms-page-break-dragging");
    }
    expect(readPageBreaks(editor.state.doc)).toHaveLength(1);
    fireEvent.click(line.querySelector("button")!);
    expect(readPageBreaks(editor.state.doc)).toHaveLength(0);
  });

  it("边缘自动滚动只移动正文容器，取消或卸载后停止", () => {
    const editor = mount();
    const scroll = editor.options.element as HTMLElement;
    scroll.style.overflowY = "auto";
    vi.spyOn(scroll, "getBoundingClientRect").mockReturnValue(
      new DOMRect(100, 100, 500, 500),
    );
    start(editor.view.dom);
    pointer(document, "pointermove", 300, 595);
    frame();
    expect(scroll.scrollTop).toBeGreaterThan(0);
    const offset = scroll.scrollTop;
    fireEvent.keyDown(document, { key: "Escape" });
    frame();
    expect(scroll.scrollTop).toBe(offset);
    start(editor.view.dom);
    frame();
    editor.destroy();
    expect(frames.size).toBe(0);
    pointer(document, "pointerup", 300, 490);
    frame();
    expect(scroll.scrollTop).toBe(offset);
  });
});

it("表单拖动只回传一次正文，撤销恢复原始 HTML，保存内容重开保持分页", async () => {
  const original = a + "\n" + b + marker + c + d;
  const onChange = vi.fn();
  const form = render(
    <MemoryRouter>
      <TooltipProvider>
        <RichTextEditor
          initialHtml={original}
          title="【演示】拖动测试"
          disabled={false}
          onChange={onChange}
          onUploading={vi.fn()}
          onError={vi.fn()}
        />
      </TooltipProvider>
    </MemoryRouter>,
  );
  const body = await screen.findByRole("textbox", { name: "文章正文" });
  act(() => {
    start(body);
    frame();
  });
  expect(onChange).not.toHaveBeenCalled();
  act(() => pointer(document, "pointerup", 300, 490));
  await waitFor(() => expect(onChange).toHaveBeenCalledTimes(1));
  const saved = onChange.mock.lastCall![0] as string;
  expect(saved).not.toMatch(/button|cms-page-break|拖动|在此分页/);
  const reopened = mount(saved);
  expect(reopened.state.doc.child(3).textContent).toBe(pageBreak);
  fireEvent.click(screen.getByRole("button", { name: "撤销" }));
  await waitFor(() => expect(onChange.mock.lastCall![0]).toBe(original));
  fireEvent.click(screen.getByRole("button", { name: "重做" }));
  await waitFor(() => expect(onChange.mock.lastCall![0]).toBe(saved));
  geometry(body);
  act(() => {
    pointer(body.querySelector(".cms-page-break")!, "pointerdown", 300, 440);
    pointer(document, "pointermove", 300, 190);
    frame();
    invalidateClientRequests();
    pointer(document, "pointerup", 300, 190);
  });
  expect(onChange).toHaveBeenCalledTimes(3);
  expect(body).not.toHaveAttribute("data-cms-page-break-dragging");
  form.unmount();
});
