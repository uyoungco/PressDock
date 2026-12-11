import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useSetAtom } from "jotai";
import { useBusinessQuery, useQueryUser } from "@/hooks/use-business-query";
import { articleFiltersAtom, businessKeys } from "@/lib/query-runtime";
import {
  articleQueryParams,
  articleService,
  readArticleQuery,
} from "@/features/cms-articles/service";
import { articleMemory } from "@/features/cms-articles/state";
import { useArticleActions } from "@/features/cms-articles/use-article-actions";
import {
  cmsArticleQuerySchema,
  type ArticleView,
  type CmsArticleQuery,
} from "@/types/cms-article";

import type { UIEvent } from "react";
export function useMobileArticles(view: ArticleView) {
  const [params, setParams] = useSearchParams();
  const applied = useMemo(() => readArticleQuery(view, params), [view, params]);
  const key = articleQueryParams(applied).toString();
  const remembered = articleMemory.mobileList(view);
  const [draft, setDraft] = useState(() =>
    remembered?.key === key ? remembered.draft : applied,
  );
  const scrollTop = useRef(remembered?.key === key ? remembered.scrollTop : 0);
  const previousKey = useRef(key);
  const viewport = useRef<HTMLDivElement>(null);
  const [filterOpen, setFilterOpen] = useState(false);
  const [filterContainer, setFilterContainer] = useState<HTMLDivElement | null>(
    null,
  );
  const [filterError, setFilterError] = useState<string | null>(null);
  const user = useQueryUser();
  const remember = useSetAtom(articleFiltersAtom);
  const classQuery = useBusinessQuery(
    businessKeys.classes(user),
    articleService.classes,
  );
  const classes = classQuery.data ?? [];
  const classesError = classQuery.error?.message ?? null;
  const list = useBusinessQuery(businessKeys.articlePage(user, applied), () =>
    articleService.list(applied),
  );
  const page = list.data ?? null;
  const loading = list.isPending;
  const error = list.error?.message ?? null;
  const refetchList = list.refetch;
  const refresh = () => {
    actions.review.clearSelection();
    void refetchList().then((result) => {
      if (!result.error) articleMemory.confirmReviewRefresh(view);
    });
  };
  const refreshImagePermissions = useCallback(async () => {
    await refetchList({ throwOnError: true });
    articleMemory.confirmReviewRefresh(view);
  }, [refetchList, view]);
  const actions = useArticleActions(view, classes, classesError, () => {
    void classQuery.refetch();
  });
  const clearSelection = actions.review.clearSelection;
  useEffect(() => {
    clearSelection();
  }, [key, list.dataUpdatedAt, user, clearSelection]);
  const authorVisible = view === "quality" || view === "review-1";
  const totalPages = page
    ? Math.max(1, Math.ceil(page.total / applied.pagesize))
    : applied.current;
  useEffect(() => {
    if (
      page &&
      !list.isFetching &&
      !actions.busy &&
      applied.current > totalPages
    )
      setParams(articleQueryParams({ ...applied, current: totalPages }), {
        replace: true,
      });
  }, [page, list.isFetching, actions.busy, applied, totalPages, setParams]);
  // 已提交查询、筛选输入与列表位置分别记忆；只有查询变化才重置位置。
  useEffect(() => {
    remember((previous) => ({ ...previous, [view]: applied }));
    if (previousKey.current !== key) {
      previousKey.current = key;
      scrollTop.current = 0;
      setDraft(applied);
    }
  }, [applied, key, remember, view]);
  useEffect(() => {
    if (page && viewport.current)
      viewport.current.scrollTop = scrollTop.current;
  }, [page]);
  useEffect(() => {
    articleMemory.saveMobileList(view, {
      draft,
      key,
      scrollTop: scrollTop.current,
    });
  }, [draft, key, view]);
  function submit(query: CmsArticleQuery) {
    const parsed = cmsArticleQuerySchema.safeParse(query);
    if (!parsed.success) {
      setFilterError(
        parsed.error.issues.map((issue) => issue.message).join("；"),
      );
      return;
    }
    setFilterError(null);
    clearSelection();
    setFilterOpen(false);
    if (articleQueryParams(query).toString() === key) refresh();
    else setParams(articleQueryParams(query));
  }
  function rememberScroll(event: UIEvent<HTMLDivElement>) {
    scrollTop.current = event.currentTarget.scrollTop;
    articleMemory.saveMobileList(view, {
      draft,
      key,
      scrollTop: scrollTop.current,
    });
  }
  return {
    view,
    actions,
    setFilterOpen,
    applied,
    fetching: list.isFetching,
    refresh,
    refreshImagePermissions,
    page,
    error,
    viewport,
    rememberScroll,
    loading,
    totalPages,
    submit,
    filterOpen,
    setFilterContainer,
    draft,
    setDraft,
    filterContainer,
    classesError,
    classes,
    authorVisible,
    filterError,
    retryClasses: () => void classQuery.refetch(),
  };
}
