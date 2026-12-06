import { useState } from "react";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { TooltipProvider } from "@/components/ui/tooltip";
import { EditorSheet } from "@/features/cms-articles/EditorSheet";
import { articleService } from "@/features/cms-articles/service";
import { imageService } from "@/features/images/service";
import {
  MAX_IMAGE_SIZE,
  type ImageProcessorResult,
} from "@/features/images/model";
import { invalidateClientRequests } from "@/services/tauri/client";
import type { ArticleUpdate } from "@/types/cms-article";
import { deferred } from "./cms-fixtures";

vi.mock("@/features/images/service", async (original) => ({
  ...(await original<typeof import("@/features/images/service")>()),
  imageService: { inspect: vi.fn(), process: vi.fn() },
}));
const file = new File(["source"], "demo-source.png", { type: "image/png" });
const output: ImageProcessorResult = {
  file: new File(["processed"], "demo-processed.jpg", { type: "image/jpeg" }),
  format: "jpeg",
  width: 280,
  height: 124,
  byteSize: 9,
};
const initial: ArticleUpdate = {
  id: 8101,
  title: "【演示】文章配图处理",
  classId: 1,
  className: "社会",
  titlePic: "https://img.example/old.png",
  titlePic2: "https://img.example/old2.png",
  titlePic3: "https://img.example/old3.png",
  tags: ["演示"],
  smallText: "演示摘要",
  writer: "演示编辑",
  sourceUrl: "https://example.com/demo",
  newsText:
    '<p style="text-align: center"><strong>【演示】保留原文。</strong></p><p>[!--empirenews.page--]</p><p>第二页。</p>',
};
const fields = ["titlePic", "titlePic2", "titlePic3"] as const;
const labels = ["主图", "第二张图", "第三张图"];
const platforms = ["desktop", "android"] as const;
const imageCases = platforms.flatMap((platform) =>
  [0, 1, 2].map((index) => ({ platform, index })),
);
const changed = vi.fn(),
  saved = vi.fn(),
  closed = vi.fn(),
  working = vi.fn(),
  errors = vi.fn();
function Harness({
  id = initial.id,
  busy = false,
}: {
  id?: number;
  busy?: boolean;
}) {
  const [input, setInput] = useState(initial);
  const [uploading, setUploading] = useState(false);
  const value = { ...input, id };
  return (
    <MemoryRouter>
      <TooltipProvider>
        <EditorSheet
          input={value}
          classes={[]}
          classesError={null}
          retryClasses={vi.fn()}
          onChange={(next) => {
            changed(next);
            setInput(next);
          }}
          onClose={closed}
          onSave={() => saved(value)}
          busy={busy}
          uploading={uploading}
          onUploading={(next) => {
            working(next);
            setUploading(next);
          }}
          error={null}
          onError={errors}
        />
      </TooltipProvider>
    </MemoryRouter>
  );
}
beforeEach(() => {
  vi.clearAllMocks();
  URL.createObjectURL = vi.fn(() => "blob:demo-image-test");
  URL.revokeObjectURL = vi.fn();
  vi.mocked(imageService.inspect).mockResolvedValue({
    width: 1200,
    height: 800,
    format: "png",
    byteSize: file.size,
    previewMimeType: "image/webp",
    previewBytes: new Uint8Array([1, 2, 3]),
  });
  vi.mocked(imageService.process).mockResolvedValue({
    result: output,
    quality: 90,
    lossy: true,
  });
  vi.spyOn(articleService, "upload").mockResolvedValue({
    url: "https://img.example/processed.jpg",
  });
});
afterEach(() => vi.unstubAllEnvs());
const pic = (index = 0) => document.getElementById(`cms-${fields[index]}`)!;
async function selectImage(index = 0) {
  await userEvent.upload(
    screen.getByLabelText(`上传文章图片 ${index + 1}`),
    file,
  );
  await screen.findByRole("region", { name: "图片处理组件" });
  return screen.getByRole("dialog", { name: `处理${labels[index]}` });
}
async function preview() {
  await userEvent.click(screen.getByRole("button", { name: "处理预览" }));
  return screen.findByRole("button", { name: "确认结果" });
}
function pasteImage(target: HTMLElement, image = file, items = true) {
  return fireEvent.paste(target, {
    clipboardData: {
      items: items
        ? [{ kind: "file", type: image.type, getAsFile: () => image }]
        : [],
      files: [image],
    },
  });
}

it.each(imageCases)(
  "$platform 第 $index 个配图选择文件后先处理，仅上传结果并回填对应字段",
  async ({ platform, index }) => {
    vi.stubEnv("VITE_PRESSDOCK_PLATFORM", platform);
    render(<Harness />);
    const form = screen.getByRole("dialog", { name: /编辑文章/ });
    const dialog = await selectImage(index);
    if (platform === "android")
      expect(dialog).toHaveAttribute("data-article-dialog", "image-processing");
    else expect(dialog).toHaveClass("article-image-processing-dialog");
    expect(dialog).not.toHaveClass("article-image-dialog");
    expect(imageService.inspect).toHaveBeenCalledWith(
      file,
      expect.any(AbortSignal),
    );
    expect(screen.getByRole("combobox", { name: "图片格式" })).toBeEnabled();
    expect(screen.getByRole("spinbutton", { name: "宽度 / px" })).toHaveValue(
      1200,
    );
    expect(articleService.upload).not.toHaveBeenCalled();
    expect(changed).not.toHaveBeenCalled();
    expect(
      within(form).getByRole("button", { name: "正在处理图片…", hidden: true }),
    ).toBeDisabled();
    expect(within(form).getByLabelText("标题 *")).toBeDisabled();
    fireEvent.submit(document.getElementById("cms-article-edit")!);
    fireEvent.keyDown(dialog, { key: "s", ctrlKey: true });
    expect(saved).not.toHaveBeenCalled();
    await userEvent.click(await preview());
    await waitFor(() =>
      expect(
        screen.queryByRole("dialog", { name: `处理${labels[index]}` }),
      ).not.toBeInTheDocument(),
    );
    expect(articleService.upload).toHaveBeenCalledExactlyOnceWith(output.file);
    expect(changed).toHaveBeenCalledExactlyOnceWith({
      ...initial,
      [fields[index]]: "https://img.example/processed.jpg",
    });
    expect(working.mock.calls.map(([value]) => value)).toEqual([true, false]);
    await userEvent.click(screen.getByRole("button", { name: "保存修改" }));
    expect(saved).toHaveBeenCalledWith(
      expect.objectContaining({ newsText: initial.newsText }),
    );
  },
);

it.each(imageCases)(
  "$platform 第 $index 个配图仅在地址框聚焦后粘贴图片才打开处理",
  async ({ platform, index }) => {
    vi.stubEnv("VITE_PRESSDOCK_PLATFORM", platform);
    render(<Harness />);
    const form = screen.getByRole("dialog", { name: /编辑文章/ });
    const target = pic(index);
    expect(pasteImage(target)).toBe(true);
    expect(
      screen.queryByRole("region", { name: "图片处理组件" }),
    ).not.toBeInTheDocument();
    target.focus();
    expect(pasteImage(target, file, index !== 2)).toBe(false);
    await screen.findByRole("region", { name: "图片处理组件" });
    expect(
      screen.getByRole("dialog", { name: `处理${labels[index]}` }),
    ).toBeInTheDocument();
    expect(articleService.upload).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "取消" }));
    await waitFor(() =>
      expect(platform === "android" ? form : target).toHaveFocus(),
    );
    expect(changed).not.toHaveBeenCalled();
  },
);

it("纯文本和图片地址粘贴不被拦截，Esc 只取消处理并恢复焦点", async () => {
  render(<Harness />);
  pic().focus();
  expect(
    fireEvent.paste(pic(), {
      clipboardData: {
        items: [],
        files: [],
        getData: () => "https://example.com/demo.jpg",
      },
    }),
  ).toBe(true);
  expect(imageService.inspect).not.toHaveBeenCalled();
  await selectImage();
  await userEvent.keyboard("{Escape}");
  await waitFor(() => expect(pic()).toHaveFocus());
  expect(pic()).toHaveValue(initial.titlePic);
  expect(closed).not.toHaveBeenCalled();
  expect(articleService.upload).not.toHaveBeenCalled();
});

it("上传失败保留处理结果，手动重试成功，无重复处理", async () => {
  vi.mocked(articleService.upload).mockRejectedValueOnce(
    new Error("【演示】上传失败"),
  );
  render(<Harness />);
  await selectImage(2);
  await userEvent.click(await preview());
  expect(await screen.findByRole("alert")).toHaveTextContent("上传失败");
  expect(changed).not.toHaveBeenCalled();
  expect(working).not.toHaveBeenCalledWith(false);
  await userEvent.click(screen.getByRole("button", { name: "确认结果" }));
  await waitFor(() => expect(changed).toHaveBeenCalledTimes(1));
  expect(imageService.process).toHaveBeenCalledTimes(1);
  expect(articleService.upload).toHaveBeenCalledTimes(2);
  expect(changed.mock.lastCall?.[0].titlePic3).toBe(
    "https://img.example/processed.jpg",
  );
});

it("重复确认只上传一次，取消回填后迟到结果不更新表单", async () => {
  const pending = deferred<{ url: string }>();
  vi.mocked(articleService.upload).mockReturnValue(pending.promise);
  render(<Harness />);
  await selectImage();
  const confirm = await preview();
  fireEvent.click(confirm);
  fireEvent.click(confirm);
  expect(articleService.upload).toHaveBeenCalledTimes(1);
  expect(screen.getByText("正在上传处理后的图片…")).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "取消回填" }));
  await act(async () =>
    pending.resolve({ url: "https://img.example/late.jpg" }),
  );
  expect(changed).not.toHaveBeenCalled();
  expect(pic()).toHaveValue(initial.titlePic);
  expect(working.mock.calls.map(([value]) => value)).toEqual([true, false]);
});

it.each(["session", "article", "unmount"])(
  "%s 变化后忽略迟到的上传结果并释放忙碌状态",
  async (mode) => {
    const pending = deferred<{ url: string }>();
    vi.mocked(articleService.upload).mockReturnValue(pending.promise);
    const view = render(<Harness />);
    await selectImage(1);
    await userEvent.click(await preview());
    if (mode === "session") act(() => invalidateClientRequests());
    else if (mode === "article") view.rerender(<Harness id={8102} />);
    else view.unmount();
    await act(async () =>
      pending.resolve({ url: "https://img.example/late.jpg" }),
    );
    expect(changed).not.toHaveBeenCalled();
    expect(working.mock.lastCall).toEqual([false]);
    if (mode !== "unmount")
      expect(
        screen.queryByRole("dialog", { name: "处理第二张图" }),
      ).not.toBeInTheDocument();
  },
);

it.each(["empty", "large", "format"])(
  "%s 文件在处理前拒绝，不上传或改变表单",
  async (kind) => {
    const invalid = new File(
      kind === "empty" ? [] : ["invalid"],
      "invalid.gif",
      { type: kind === "format" ? "image/gif" : "image/png" },
    );
    if (kind === "large")
      Object.defineProperty(invalid, "size", { value: MAX_IMAGE_SIZE + 1 });
    render(<Harness />);
    pic().focus();
    pasteImage(pic(), invalid);
    expect(errors).toHaveBeenCalledWith(expect.stringContaining("20 MiB"));
    expect(imageService.inspect).not.toHaveBeenCalled();
    expect(articleService.upload).not.toHaveBeenCalled();
    expect(changed).not.toHaveBeenCalled();
  },
);

it("图片解码失败展示错误，可取消并重新选择同一文件", async () => {
  vi.mocked(imageService.inspect).mockRejectedValueOnce(
    new Error("【演示】图片无法解码"),
  );
  render(<Harness />);
  await userEvent.upload(screen.getByLabelText("上传文章图片 1"), file);
  expect(await screen.findByRole("alert")).toHaveTextContent("图片无法解码");
  await userEvent.click(screen.getByRole("button", { name: "返回选择图片" }));
  await selectImage();
  expect(imageService.inspect).toHaveBeenCalledTimes(2);
  expect(articleService.upload).not.toHaveBeenCalled();
});

it("忙碌时禁止开始配图处理", async () => {
  render(<Harness busy />);
  expect(screen.getByLabelText("上传文章图片 1")).toBeDisabled();
  pasteImage(pic());
  expect(imageService.inspect).not.toHaveBeenCalled();
});

it("Android 使用全屏默认处理器，取消后聚焦文章层且不唤起输入框", async () => {
  vi.stubEnv("VITE_PRESSDOCK_PLATFORM", "android");
  render(<Harness />);
  const form = screen.getByRole("dialog", { name: /编辑文章/ });
  const dialog = await selectImage(2);
  expect(dialog).toHaveAttribute("data-article-dialog", "image-processing");
  expect(dialog).not.toHaveClass("article-image-processing-dialog");
  await userEvent.click(within(dialog).getByRole("button", { name: "取消" }));
  await waitFor(() => expect(form).toHaveFocus());
  expect(pic(2)).not.toHaveFocus();
  expect(articleService.upload).not.toHaveBeenCalled();
});
