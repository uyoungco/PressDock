import DOMPurify from "dompurify";

export function cleanHtml(html: string) {
  return DOMPurify.sanitize(html, {
    USE_PROFILES: { html: true },
    FORBID_TAGS: [
      "style",
      "form",
      "input",
      "button",
      "iframe",
      "video",
      "audio",
    ],
    ALLOW_DATA_ATTR: false,
  });
}

export function previewHtml(html: string) {
  // 保护模式只展示净化后的静态内容；历史样式不能覆盖抽屉或其他应用界面。
  return DOMPurify.sanitize(cleanHtml(html), {
    FORBID_ATTR: ["style", "class", "id"],
  });
}
