import { useState, type PropsWithChildren } from "react";
import { Newspaper } from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import { NavigationItems } from "@/components/layout/NavigationItems";
import { TopBar } from "@/components/layout/TopBar";
import { AccountControls } from "@/components/layout/AccountControls";
import { StatusBar } from "@/components/layout/StatusBar";
import { MobileTabBar } from "@/components/layout/MobileTabBar";
import { ScrollArea } from "@/components/ui/scroll-area";
import { cn } from "@/lib/utils";
import { isAndroid, isDemo } from "@/lib/platform";

export function MobileLayout({
  children,
  contentScroll = "page",
}: PropsWithChildren<{ contentScroll?: "page" | "contained" }>) {
  const [open, setOpen] = useState(false);
  return (
    <div
      data-mobile-shell={isAndroid() || undefined}
      data-mobile-workspace="true"
      className="mobile-workspace-shell flex h-dvh min-w-0 flex-col overflow-hidden pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]"
    >
      <TopBar onMenu={() => setOpen(true)} />
      {isDemo() && (
        <div
          role="status"
          className="shrink-0 border-b border-amber-500/20 bg-amber-100/90 px-4 py-1 text-center text-xs text-amber-950 dark:bg-amber-950/50 dark:text-amber-200"
        >
          演示模式 · Mock 数据 · 操作仅保存在本机
        </div>
      )}
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent
          side="left"
          data-slot="mobile-navigation"
          className="flex w-[min(20rem,88vw)] flex-col gap-0 p-4"
        >
          <div className="flex items-center gap-3 border-b pb-4">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-foreground text-background">
              <Newspaper className="size-4" />
            </span>
            <div className="min-w-0">
              <SheetTitle className="text-base font-semibold leading-5">
                PressDock
              </SheetTitle>
              <SheetDescription className="mt-0.5 text-xs">
                新闻编辑工作空间
              </SheetDescription>
            </div>
          </div>
          <ScrollArea className="my-3 min-h-0 flex-1">
            <nav aria-label="主导航" className="flex flex-col gap-1 pr-1">
              <NavigationItems onNavigate={() => setOpen(false)} />
            </nav>
          </ScrollArea>
          <div className="shrink-0 space-y-3 border-t pt-3">
            <AccountControls mobile />
            <StatusBar />
          </div>
        </SheetContent>
      </Sheet>
      <main
        id="main-content"
        className={cn(
          "flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-muted/20",
          contentScroll === "contained" && !isAndroid() && "p-2",
        )}
      >
        {contentScroll === "contained" ? (
          children
        ) : (
          <ScrollArea
            className={cn(
              "flex-1",
              isAndroid() &&
                "[&>[data-slot=scroll-area-viewport]>[data-slot=scroll-area-content]]:h-full",
            )}
          >
            {/* 图片页的工作区填满剩余高度，内部参数滚动而底部操作固定。 */}
            <div
              className={cn(
                "p-3 sm:p-4",
                isAndroid() && "flex h-full min-h-0 flex-col",
              )}
            >
              {children}
            </div>
          </ScrollArea>
        )}
      </main>
      <MobileTabBar onMore={() => setOpen(true)} moreOpen={open} />
    </div>
  );
}
