import { useRef, useState } from "react";
import { type Editor } from "@tiptap/react";
import { DOMParser as SchemaParser, Slice } from "@tiptap/pm/model";
import { closeHistory } from "@tiptap/pm/history";
import { type SelectionBookmark } from "@tiptap/pm/state";
import { ServiceError } from "@/services/tauri/client";
import { articleService } from "./service";
import { pageBreak, parseCompatible, prepareHtml } from "./editor-content";

import type { ChangeEvent, RefObject } from "react";
export const imageTypes = ["image/jpeg", "image/png", "image/webp"];
const imageSizeLimit = 20 * 1024 * 1024;

export function useEditorImageUpload(
  latest: RefObject<{
    disabled: boolean;
    compatibility: string;
    onUploading: (value: boolean) => void;
    onError: (message: string) => void;
  }>,
) {
  const [uploading, setUploadingState] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const fileSelection = useRef<SelectionBookmark | null>(null);
  const work = useRef({
    editor: null as Editor | null,
    active: false,
    valid: true,
    uploading: false,
  });
  function isCurrent(current: typeof work.current) {
    return (
      current.active &&
      current.valid &&
      !current.editor!.isDestroyed &&
      work.current === current
    );
  }
  function canEdit() {
    return (
      isCurrent(work.current) &&
      !work.current.uploading &&
      !latest.current.disabled &&
      !latest.current.compatibility
    );
  }
  function setUploading(current: typeof work.current, value: boolean) {
    current.uploading = value;
    current.editor!.setEditable(
      !value &&
        !latest.current.disabled &&
        !latest.current.compatibility &&
        current.valid,
      false,
    );
    setUploadingState(value);
    latest.current.onUploading(value);
  }
  async function pasteImages(
    current: typeof work.current,
    bookmark: SelectionBookmark,
    html: string,
    text: string,
    files: File[],
  ) {
    const target = current.editor!;
    try {
      const raw = new DOMParser().parseFromString(html, "text/html");
      if (!html && text)
        text.split(/\r\n|\r|\n/).forEach((line) => {
          const paragraph = raw.createElement("p");
          paragraph.textContent = line;
          raw.body.append(paragraph);
        });
      const imageOnly =
        raw.images.length === 1 && !raw.body.textContent?.trim();
      if (imageOnly) {
        // 浏览器复制单图会附带继承的网页外观样式；只保留图片尺寸和块对齐，避免误拦上传。
        // 仅处理本次单图粘贴，图文混排与历史正文仍走完整的兼容校验。
        for (const element of raw.body.querySelectorAll<HTMLElement>(
          "[style]",
        )) {
          for (const property of Array.from(element.style)) {
            const keep =
              (element.tagName === "IMG" &&
                ["width", "height", "max-width", "max-height"].includes(
                  property,
                )) ||
              (/^P$|^H[1-6]$/.test(element.tagName) &&
                property === "text-align" &&
                ["left", "center", "right", "justify"].includes(
                  element.style.getPropertyValue(property),
                ));
            if (!keep) element.style.removeProperty(property);
          }
          if (!element.style.length) element.removeAttribute("style");
        }
      }
      // 网页右键复制单图时，即使 src 为远程地址，也以剪贴板文件上传并原位回填。
      const singleFile = imageOnly && files.length === 1;
      Array.from(raw.images).forEach((image) => {
        if (
          singleFile ||
          !image.getAttribute("src") ||
          /^(data:|blob:|file:)/i.test(image.getAttribute("src")!)
        )
          image.removeAttribute("srcset");
      });
      const prepared = prepareHtml(raw.documentElement.outerHTML);
      if (prepared.issue)
        throw new Error(
          `未插入内容：${prepared.issue}。可改用纯文本粘贴或单独补贴图片。`,
        );
      const uploads: { image: HTMLImageElement; file?: File; label: string }[] =
        [];
      const images = Array.from(prepared.body.querySelectorAll("img"));
      if (singleFile)
        uploads.push({
          image: images[0],
          file: files[0],
          label: files[0].name || "第 1 张图片",
        });
      else if (images.length) {
        // 图文混排以 HTML 结构为准，只转存内嵌图片，保留远程地址且忽略文件副本。
        images.forEach((image, index) => {
          if (
            !image.getAttribute("src") ||
            /^(data:|blob:|file:)/i.test(image.getAttribute("src")!)
          ) {
            image.removeAttribute("srcset");
            uploads.push({ image, label: `第 ${index + 1} 张图片` });
          }
        });
      } else {
        if (!html && !text && files.length) prepared.body.replaceChildren();
        files.forEach((file, index) => {
          const paragraph = prepared.body.ownerDocument.createElement("p");
          const image = prepared.body.ownerDocument.createElement("img");
          paragraph.append(image);
          prepared.body.append(paragraph);
          uploads.push({
            image,
            file,
            label: file.name || `第 ${index + 1} 张图片`,
          });
        });
      }
      // 上传之前验证整段结构；仅在校验副本中替换临时地址，不发起无效内容的上传。
      const audit = prepared.body.cloneNode(true) as HTMLElement;
      const auditImages = audit.querySelectorAll("img");
      const pending = new Set(uploads.map((item) => item.image));
      Array.from(prepared.body.querySelectorAll("img")).forEach(
        (image, index) => {
          if (pending.has(image))
            auditImages[index].setAttribute(
              "src",
              `https://pressdock.invalid/pending-${index}.png`,
            );
        },
      );
      parseCompatible(audit);
      const errors: string[] = [];
      // 整批持有一次上传锁，单图失败继续处理，不在两次请求之间开放保存或编辑。
      if (uploads.length) setUploading(current, true);
      for (const [index, item] of uploads.entries()) {
        if (!isCurrent(current)) return;
        try {
          let file = item.file;
          if (!file) {
            const data =
              /^data:(image\/(?:jpeg|png|webp));base64,([\s\S]*)$/i.exec(
                item.image.getAttribute("src") ?? "",
              );
            if (!data)
              throw new Error(
                "请粘贴 JPG、PNG、WebP 图片文件或有效的 Base64 图片",
              );
            const encoded = data[2].replace(/\s/g, "");
            if (encoded.length > 4 * Math.ceil(imageSizeLimit / 3))
              throw new Error("请选择不超过 20 MiB 的图片");
            let binary: string;
            try {
              binary = atob(encoded);
            } catch {
              throw new Error("图片数据无效");
            }
            const type = data[1].toLowerCase();
            file = new File(
              [Uint8Array.from(binary, (character) => character.charCodeAt(0))],
              `pasted-image-${index + 1}.${type.split("/")[1]}`,
              { type },
            );
          }
          if (!imageTypes.includes(file.type))
            throw new Error("仅支持 JPG、PNG、WebP 图片");
          const result = await articleService.upload(file);
          if (!isCurrent(current)) return;
          item.image.setAttribute("src", result.url);
        } catch (error) {
          if (!isCurrent(current)) return;
          if (
            error instanceof ServiceError &&
            ["SESSION_CHANGED", "AUTH_EXPIRED"].includes(error.code)
          )
            throw error;
          item.image.remove();
          errors.push(
            `${item.label}：${error instanceof Error ? error.message : "图片上传失败"}`,
          );
        }
      }
      if (!isCurrent(current)) return;
      const selection = bookmark.resolve(target.state.doc);
      if (
        !uploads.length ||
        prepared.body.textContent?.trim() ||
        prepared.body.querySelector("img,hr")
      ) {
        parseCompatible(prepared.body);
        const parsed = SchemaParser.fromSchema(target.schema).parseSlice(
          prepared.body,
          { preserveWhitespace: "full" },
        );
        // 有块语义的首尾必须封闭，防止合并到原段落时丢掉标题、图注、对齐或分页。
        const isolatedBlock = (node: typeof parsed.content.firstChild) =>
          node &&
          (node.type.name !== "paragraph" ||
            node.attrs.class ||
            node.attrs.textAlign ||
            node.textContent === pageBreak);
        const slice = new Slice(
          parsed.content,
          isolatedBlock(parsed.content.firstChild) ? 0 : parsed.openStart,
          isolatedBlock(parsed.content.lastChild) ? 0 : parsed.openEnd,
        );
        // 恢复原选区后用单事务替换，前后隔离历史；重做只恢复节点，不重新上传。
        target.view.dispatch(
          closeHistory(target.state.tr)
            .setSelection(selection)
            .replaceSelection(slice)
            .setMeta("paste", true)
            .setMeta("uiEvent", "paste")
            .scrollIntoView(),
        );
        target.view.dispatch(
          closeHistory(target.state.tr).setMeta("addToHistory", false),
        );
      } else {
        target.view.dispatch(target.state.tr.setSelection(selection));
      }
      target.view.focus();
      // Tiptap 的 onUpdate 在事务派发时同步执行，失败提示放在正文回调之后。
      if (errors.length)
        latest.current.onError(
          `以下图片未插入，请单独补贴。${errors.join("；")}`,
        );
    } catch (error) {
      if (isCurrent(current)) {
        target.view.dispatch(
          target.state.tr.setSelection(bookmark.resolve(target.state.doc)),
        );
        latest.current.onError(
          error instanceof Error ? error.message : "粘贴图片失败",
        );
      }
    } finally {
      if (isCurrent(current) && current.uploading) setUploading(current, false);
    }
  }

  function handlePaste(event: ClipboardEvent) {
    const current = work.current;
    if (!canEdit()) {
      event.preventDefault();
      return true;
    }
    const data = event.clipboardData;
    if (!data) return false;
    const html = data.getData("text/html");
    // items 与 files 是同一图片的两种表示，优先 items、回退 files，不重复追加。
    const itemFiles = Array.from(data.items)
      .filter((item) => item.kind === "file" && item.type.startsWith("image/"))
      .map((item) => item.getAsFile())
      .filter((file) => file !== null);
    const files = itemFiles.length
      ? itemFiles
      : Array.from(data.files).filter((file) => file.type.startsWith("image/"));
    if (!html && !files.length) return false;
    // 异步上传前同步拦截，临时图片地址始终只存在于脱离编辑器的 DOM 中。
    event.preventDefault();
    void pasteImages(
      current,
      current.editor!.state.selection.getBookmark(),
      html,
      data.getData("text/plain"),
      files,
    );
    return true;
  }
  function openFilePicker() {
    fileSelection.current = work.current.editor!.state.selection.getBookmark();
    fileInput.current!.click();
  }
  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    const bookmark = fileSelection.current;
    fileSelection.current = null;
    if (file && bookmark && canEdit())
      void pasteImages(work.current, bookmark, "", "", [file]);
  }
  return {
    work,
    uploading,
    setUploadingState,
    canEdit,
    isCurrent,
    fileInput,
    handleFileChange,
    handlePaste,
    openFilePicker,
  };
}
