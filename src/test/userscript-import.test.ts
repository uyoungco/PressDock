import { afterEach, describe, expect, it, vi } from "vitest";
import scriptSource from "../../userscripts/pressdock-import.user.js?raw";

describe("油猴一键导入脚本", () => {
  afterEach(() => {
    document.body.innerHTML = "";
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("启动清理期间收到 BRIDGE_STARTING 及时提示并保留请求 ID，清理后重试正常入队", () => {
    const requests: { id: string; url: string }[] = [];
    let callCount = 0;

    let capturedRoot: ShadowRoot | null = null;
    const originalAttachShadow = Element.prototype.attachShadow;
    vi.spyOn(Element.prototype, "attachShadow").mockImplementation(function (
      this: Element,
      init: ShadowRootInit,
    ) {
      const root = originalAttachShadow.call(this, { ...init, mode: "open" });
      capturedRoot = root;
      return root;
    });

    vi.stubGlobal("location", {
      hostname: "baijiahao.baidu.com",
      href: "https://baijiahao.baidu.com/s?id=12345#section",
    });

    const gmRequest = vi.fn(
      (options: {
        data: string;
        onload: (response: { status: number; responseText: string }) => void;
      }) => {
        const body = JSON.parse(options.data) as { id: string; url: string };
        requests.push(body);
        callCount += 1;
        if (callCount === 1) {
          options.onload({
            status: 503,
            responseText: JSON.stringify({
              code: "BRIDGE_STARTING",
              message: "PressDock 正在启动，请稍后重试",
            }),
          });
        } else {
          options.onload({
            status: 200,
            responseText: JSON.stringify({
              jobId: body.id,
              status: "queued",
              collectionDate: "2026-12-11",
            }),
          });
        }
        return { abort: vi.fn() };
      },
    );
    vi.stubGlobal("GM_xmlhttpRequest", gmRequest);

    new Function(scriptSource)();

    expect(capturedRoot).not.toBeNull();
    const button = capturedRoot!.querySelector("button")!;
    const status = capturedRoot!.querySelector("p")!;

    button.click();
    expect(status.textContent).toBe("PressDock 正在启动，请稍后重试");
    expect(status.dataset.error).toBe("true");
    expect(button.disabled).toBe(false);
    expect(requests).toHaveLength(1);
    expect(requests[0].url).toBe("https://baijiahao.baidu.com/s?id=12345");

    // 清理结束后再次点击，沿用原请求 ID 并成功加入队列。
    button.click();
    expect(requests).toHaveLength(2);
    expect(requests[1].id).toBe(requests[0].id);
    expect(status.textContent).toBe(
      "已加入采集队列，请到 PressDock 的采集记录查看结果。",
    );
    expect(status.dataset.error).toBe("false");
    expect(button.disabled).toBe(false);
  });
});
