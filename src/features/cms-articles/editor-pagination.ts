import { DOMSerializer, type Node } from "@tiptap/pm/model";
import { cleanHtml } from "./editor-content";
import { readPageBreaks } from "./editor-page-break";

export { insertionBoundary } from "./editor-page-break";

const characters = (text: string) => [...text.replace(/\s/gu, "")].length;
type Pagination = {
  breaks: { position: number; size: number; nested: boolean }[];
  pages: { from: number; to: number; characters: number }[];
};
const paginationCache = new WeakMap<Node, Pagination>();

export function readPagination(doc: Node) {
  // ProseMirror 文档不可变；选区频繁移动时复用分页索引，避免每次扫描全文。
  const cached = paginationCache.get(doc);
  if (cached) return cached;
  const breaks = readPageBreaks(doc);
  const starts = [0, ...breaks.map((item) => item.position + item.size)];
  const ends = [...breaks.map((item) => item.position), doc.content.size];
  const result = {
    breaks,
    pages: starts.map((from, index) => ({
      from,
      to: ends[index],
      characters: characters(doc.textBetween(from, ends[index], "")),
    })),
  };
  paginationCache.set(doc, result);
  return result;
}

export function pagePreview(doc: Node, from: number, to: number) {
  const container = document.createElement("div");
  // 使用 schema 序列化切片，嵌套容器仍由有效标签包裹，预览不拼接 HTML 片段。
  container.append(
    DOMSerializer.fromSchema(doc.type.schema).serializeFragment(
      doc.slice(from, to).content,
    ),
  );
  return cleanHtml(container.innerHTML);
}

export const pageBreakShortcutLabel = "F8 / Ctrl+Shift+Enter";
export const pageBreakShortcutKeys = "F8 Control+Shift+Enter";
