import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { Provider } from "jotai";
import { Editor } from "@tiptap/core";
import { MobileTabBar } from "@/components/layout/MobileTabBar";
import {
  CmsPagination,
  pageBreak,
  stepPageBreakAt,
} from "@/features/cms-articles/editor-page-break";
import { editorExtensions } from "@/features/cms-articles/editor-content";

beforeEach(() => {
  vi.stubEnv("VITE_PRESSDOCK_PLATFORM", "android");
  vi.stubEnv("VITE_PRESSDOCK_DEMO", "0");
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

it("底部导航在 Android 主界面提供 5 个大触控入口，进入设置子页自动让位隐藏", async () => {
  const onMore = vi.fn();
  const router = createMemoryRouter(
    [{ path: "*", element: <MobileTabBar onMore={onMore} moreOpen={false} /> }],
    { initialEntries: ["/channels"] },
  );
  render(
    <Provider>
      <RouterProvider router={router} />
    </Provider>,
  );

  const nav = screen.getByRole("navigation", { name: "底部主导航" });
  expect(within(nav).getByRole("link", { name: "渠道" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  expect(within(nav).getByRole("link", { name: "导入" })).toBeVisible();
  expect(within(nav).getByRole("link", { name: "文章" })).toBeVisible();
  expect(within(nav).getByRole("link", { name: "图片" })).toBeVisible();
  await userEvent.click(
    within(nav).getByRole("button", { name: "更多与工具" }),
  );
  expect(onMore).toHaveBeenCalledOnce();

  await router.navigate("/settings?tab=harvest");
  await waitFor(() =>
    expect(
      screen.queryByRole("navigation", { name: "底部主导航" }),
    ).not.toBeInTheDocument(),
  );
  router.dispose();
});

it("Android 演示版底部导航隐藏文章入口并直接提供设置入口", () => {
  vi.stubEnv("VITE_PRESSDOCK_DEMO", "1");
  const router = createMemoryRouter(
    [
      {
        path: "*",
        element: <MobileTabBar onMore={vi.fn()} moreOpen={false} />,
      },
    ],
    { initialEntries: ["/channels"] },
  );
  render(
    <Provider>
      <RouterProvider router={router} />
    </Provider>,
  );

  const nav = screen.getByRole("navigation", { name: "底部主导航" });
  expect(within(nav).queryByRole("link", { name: "文章" })).toBeNull();
  expect(within(nav).getByRole("link", { name: "设置" })).toBeVisible();
  router.dispose();
});

it("Android 正文分页符提供上移与下移按钮，点击后按顶层段落精确调整分页位置", () => {
  const host = document.createElement("div");
  document.body.append(host);
  const editor = new Editor({
    element: host,
    extensions: editorExtensions.some((ext) => ext.name === CmsPagination.name)
      ? editorExtensions
      : [...editorExtensions, CmsPagination],
    content: `<p>第一段</p><p>第二段</p><p>${pageBreak}</p><p>第三段</p><p>第四段</p>`,
  });

  const upButton = host.querySelector<HTMLButtonElement>(
    'button[aria-label="上移第 1 页后的分页"]',
  );
  const downButton = host.querySelector<HTMLButtonElement>(
    'button[aria-label="下移第 1 页后的分页"]',
  );
  expect(upButton).not.toBeNull();
  expect(downButton).not.toBeNull();
  expect(upButton?.disabled).toBe(false);
  expect(downButton?.disabled).toBe(false);

  const initialPos = Number(upButton!.dataset.cmsStepPosition);
  expect(stepPageBreakAt(editor.view, initialPos, -1)).toBe(true);
  expect(editor.getHTML()).toBe(
    `<p>第一段</p><p>${pageBreak}</p><p>第二段</p><p>第三段</p><p>第四段</p>`,
  );

  const movedDownPos = Number(
    host.querySelector<HTMLButtonElement>(
      'button[aria-label="下移第 1 页后的分页"]',
    )!.dataset.cmsStepPosition,
  );
  expect(stepPageBreakAt(editor.view, movedDownPos, 1)).toBe(true);
  expect(editor.getHTML()).toBe(
    `<p>第一段</p><p>第二段</p><p>${pageBreak}</p><p>第三段</p><p>第四段</p>`,
  );

  editor.destroy();
  host.remove();
});
