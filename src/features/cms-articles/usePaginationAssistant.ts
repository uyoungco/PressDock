import { useEffect, useMemo, useRef, useState } from "react";
import type { Node } from "@tiptap/pm/model";
import { pagePreview, readPagination } from "./editor-pagination";
import { preparePagination, buildPagination } from "./ai-pagination";
import { aiService } from "@/features/ai/service";
import { emptySettings } from "@/features/ai/contracts";
import { aiErrorMessage } from "@/features/ai/use-settings";
import { onClientInvalidated } from "@/services/tauri/client";
import { useLocation, useNavigate } from "react-router-dom";

export function usePaginationAssistant({
  doc,
  title,
  locked,
  onClose,
  onApply,
}: {
  doc: Node;
  title: string;
  locked: boolean;
  onClose: () => void;
  onApply: (base: Node, candidate: Node) => void;
}) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [draft, setDraft] = useState<{
    base: Node;
    title: string;
    candidate: Node;
    oversized: boolean;
  } | null>(null);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState(0);
  const [settings, setSettings] = useState(emptySettings);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const controller = useRef<AbortController | null>(null);
  const previewViewport = useRef<HTMLDivElement>(null);
  const latest = useRef({ doc, title, locked });
  const valid = useRef(true);
  useEffect(() => {
    latest.current = { doc, title, locked };
  }, [doc, title, locked]);
  useEffect(() => {
    valid.current = true;
    let active = true;
    aiService
      .load()
      .then((data) => {
        if (!active) return;
        setSettings(data);
      })
      .catch((reason) => {
        if (active) setError(aiErrorMessage(reason));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    const unsubscribe = onClientInvalidated(() => {
      valid.current = false;
      controller.current?.abort();
      setDraft(null);
      setBusy(false);
    });
    return () => {
      active = false;
      valid.current = false;
      controller.current?.abort();
      unsubscribe();
    };
  }, []);
  useEffect(() => {
    controller.current?.abort();
    setBusy(false);
  }, [doc, title, locked]);
  const template = settings.templates.find(
    (t) => t.purpose === "pagination" && t.isDefault,
  );
  const model = settings.models.find((m) => m.id === template?.modelConfigId);
  const configured = !!template?.paginationOptions && !!model;
  const configurationIssue = !template
    ? "尚未设置默认文章分页模板，请到设置中指定默认模板。"
    : !template.paginationOptions
      ? "默认文章分页模板缺少页长参数，请到设置中补全。"
      : !model
        ? "默认文章分页模板尚未绑定有效模型，请到设置中绑定已保存的 AI 模型。"
        : "";
  // 文档引用变化即使初稿失效，选区/翻页变化不影响初稿，也不创建另一份编辑状态。
  const stale = !!draft && (draft.base !== doc || draft.title !== title);
  const candidate = draft && !stale ? draft.candidate : doc;
  const { pages, breaks } = useMemo(
    () => readPagination(candidate),
    [candidate],
  );
  const index = Math.min(selected, pages.length - 1);
  const current = pages[index];
  const html = useMemo(
    () => pagePreview(candidate, current.from, current.to),
    [candidate, current],
  );
  const nested = breaks.some((item) => item.nested);
  const previewing = !!draft && !stale;
  useEffect(() => {
    if (previewViewport.current) previewViewport.current.scrollTop = 0;
  }, [index, candidate]);
  async function generate() {
    if (
      locked ||
      busy ||
      !valid.current ||
      !configured ||
      !model ||
      !template?.paginationOptions
    )
      return;
    controller.current?.abort();
    const current = new AbortController();
    controller.current = current;
    setBusy(true);
    setError("");
    try {
      const prepared = preparePagination(doc);
      const response = prepared.hasText
        ? await aiService.paginate(
            {
              title,
              blocks: prepared.blocks,
              templateId: template.id,
              modelConfigId: model.id,
            },
            current.signal,
          )
        : { breakAfter: [], paginationOptions: template.paginationOptions };
      if (
        current.signal.aborted ||
        !valid.current ||
        latest.current.doc !== doc ||
        latest.current.title !== title ||
        latest.current.locked
      )
        return;
      const result = buildPagination(
        prepared,
        response.breakAfter,
        response.paginationOptions,
      );
      setDraft({ base: doc, title, ...result });
      setSelected(0);
    } catch (reason) {
      if (!current.signal.aborted && valid.current)
        setError(aiErrorMessage(reason));
    } finally {
      if (controller.current === current && valid.current) setBusy(false);
    }
  }
  function close() {
    controller.current?.abort();
    onClose();
  }
  function cancelGeneration() {
    controller.current?.abort();
    setBusy(false);
  }
  function applyDraft() {
    if (
      !locked &&
      !busy &&
      draft &&
      draft.base === doc &&
      draft.title === title
    ) {
      onApply(draft.base, draft.candidate);
      setDraft(null);
    }
  }
  function cancelDraft() {
    cancelGeneration();
    setDraft(null);
    setError("");
    setSelected(0);
  }
  return {
    close,
    previewing,
    pages,
    loading,
    configured,
    error,
    configurationIssue,
    navigate,
    pathname,
    locked,
    busy,
    nested,
    stale,
    doc,
    draft,
    index,
    current,
    setSelected,
    candidate,
    breaks,
    previewViewport,
    html,
    generate,
    cancelGeneration,
    applyDraft,
    cancelDraft,
  };
}
