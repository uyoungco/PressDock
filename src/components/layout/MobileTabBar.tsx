import { NavLink, useLocation } from "react-router-dom";
import {
  Download,
  Files,
  Images,
  LayoutDashboard,
  LayoutGrid,
  Library,
  Settings,
} from "lucide-react";
import { isAndroid, isDemo, routeAvailable } from "@/lib/platform";
import { cn } from "@/lib/utils";

type TabEntry =
  | {
      kind: "link";
      to: string;
      match: (pathname: string) => boolean;
      label: string;
      icon: typeof Files;
    }
  | {
      kind: "more";
      label: string;
      icon: typeof LayoutGrid;
    };

export function MobileTabBar({
  onMore,
  moreOpen,
}: {
  onMore: () => void;
  moreOpen: boolean;
}) {
  const { pathname, search } = useLocation();
  const android = isAndroid();
  const demo = isDemo();

  // 进入设置分项页时隐藏底栏，把底部热区留给表单固定保存栏。
  if (pathname === "/settings" && new URLSearchParams(search).get("tab")) {
    return null;
  }

  const tabs: TabEntry[] = [];
  if (!android && routeAvailable("/dashboard")) {
    tabs.push({
      kind: "link",
      to: "/dashboard",
      match: (p) => p === "/dashboard",
      label: "工作台",
      icon: LayoutDashboard,
    });
  }
  if (routeAvailable("/channels")) {
    tabs.push({
      kind: "link",
      to: "/channels",
      match: (p) => p.startsWith("/channels"),
      label: "渠道",
      icon: Library,
    });
  }
  if (routeAvailable("/import")) {
    tabs.push({
      kind: "link",
      to: "/import",
      match: (p) => p.startsWith("/import"),
      label: "导入",
      icon: Download,
    });
  }
  if (routeAvailable("/articles/quality") && !(android && demo)) {
    tabs.push({
      kind: "link",
      to: "/articles/quality",
      match: (p) => p.startsWith("/articles"),
      label: "文章",
      icon: Files,
    });
  }
  if (android && routeAvailable("/images")) {
    tabs.push({
      kind: "link",
      to: "/images",
      match: (p) => p.startsWith("/images"),
      label: "图片",
      icon: Images,
    });
  }
  if (android && demo && routeAvailable("/settings")) {
    tabs.push({
      kind: "link",
      to: "/settings",
      match: (p) => p.startsWith("/settings"),
      label: "设置",
      icon: Settings,
    });
  }
  tabs.push({
    kind: "more",
    label: "更多",
    icon: LayoutGrid,
  });

  const moreActive =
    moreOpen ||
    (!android &&
      (pathname.startsWith("/images") ||
        pathname.startsWith("/publish") ||
        pathname.startsWith("/settings"))) ||
    (android && !demo && pathname.startsWith("/settings"));

  return (
    <nav
      data-slot="mobile-tabbar"
      aria-label="底部主导航"
      className="mobile-tabbar grid shrink-0 border-t bg-card px-1 pt-1"
      style={{
        gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))`,
      }}
    >
      {tabs.map((tab) => {
        const Icon = tab.icon;
        if (tab.kind === "more") {
          return (
            <button
              key="more"
              type="button"
              data-active={moreActive || undefined}
              aria-expanded={moreOpen}
              aria-label="更多与工具"
              onClick={onMore}
              className={cn(
                "mobile-tab-item flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-lg px-1 py-1 text-[11px] font-medium text-muted-foreground transition-colors",
                moreActive && "text-primary",
              )}
            >
              <Icon className="size-5 shrink-0" />
              <span className="truncate leading-4">{tab.label}</span>
            </button>
          );
        }
        const active = tab.match(pathname);
        return (
          <NavLink
            key={tab.to}
            to={tab.to}
            data-active={active || undefined}
            aria-current={active ? "page" : undefined}
            className={cn(
              "mobile-tab-item flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-lg px-1 py-1 text-[11px] font-medium text-muted-foreground transition-colors",
              active && "text-primary",
            )}
          >
            <Icon className="size-5 shrink-0" />
            <span className="truncate leading-4">{tab.label}</span>
          </NavLink>
        );
      })}
    </nav>
  );
}
