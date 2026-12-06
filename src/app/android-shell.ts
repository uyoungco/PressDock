import { useEffect } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { isAndroid, homePath } from "@/lib/platform";

function settingsFallbackTarget(search: string) {
  const params = new URLSearchParams(search);
  if (params.get("tab")) {
    params.delete("tab");
    params.delete("purpose");
    const next = params.toString();
    return next ? `/settings?${next}` : "/settings";
  }
  const returnTo = params.get("returnTo") ?? "";
  return /^articles\/(quality|review-[123])$/.test(returnTo)
    ? `/${returnTo}`
    : returnTo === "import"
      ? "/import"
      : homePath();
}

// 系统返回先关闭最上层浮层；根页面交回原生，将应用放到后台。
export function useAndroidShell() {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  useEffect(() => {
    if (!isAndroid()) return;
    document.documentElement.dataset.platform = "android";
    const back = (event: Event) => {
      const overlay = document.querySelector(
        // Radix 使用 data-state，Base UI 的选择器使用 data-open；两者都优先处理浮层。
        '[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"], [role="listbox"][data-state="open"], [role="menu"][data-state="open"], [role="dialog"][data-open], [role="listbox"][data-open], [role="menu"][data-open]',
      );
      if (overlay) {
        event.preventDefault();
        document.dispatchEvent(
          new KeyboardEvent("keydown", {
            key: "Escape",
            code: "Escape",
            bubbles: true,
            cancelable: true,
          }),
        );
      } else if (pathname !== homePath() && pathname !== "/login") {
        event.preventDefault();
        // 完整设置拥有分项、提供商和编辑层级；若设置页仍在懒加载尚未注册监听，则直接回退上一级。
        if (pathname === "/settings") {
          const settingsBack = new Event("pressdock-settings-back", {
            cancelable: true,
          });
          window.dispatchEvent(settingsBack);
          if (!settingsBack.defaultPrevented) {
            void navigate(settingsFallbackTarget(search));
          }
        } else {
          void navigate(homePath());
        }
      }
    };
    window.addEventListener("pressdock-back", back);
    return () => {
      window.removeEventListener("pressdock-back", back);
      delete document.documentElement.dataset.platform;
    };
  }, [pathname, search, navigate]);
}
