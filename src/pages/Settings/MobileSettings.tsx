import {
  Suspense,
  useCallback,
  useEffect,
  useState,
  type ComponentProps,
  type ContextType,
} from "react";
import {
  useBeforeUnload,
  useBlocker,
  useLocation,
  useNavigate,
  useSearchParams,
} from "react-router-dom";
import {
  ArrowLeft,
  ChevronRight,
  Cpu,
  Download,
  Info,
  LockKeyhole,
  Plug,
  Sparkles,
  Sun,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  HarvestSettings,
  ImagePresetSettings,
  ModelSettings,
  TemplateSettings,
} from "./lazy-sections";
import { MobileSettingsContext } from "@/features/settings/mobile-state";
import {
  GeneralSettings,
  ServiceConnections,
  AboutApplication,
} from "./sections";

import { settingsModules as modules } from "@/features/settings/modules";
import { ConfigSyncStatus } from "@/features/settings-sync/ConfigBoundary";
import { useSettingsActivity } from "@/features/settings-sync/activity";
const moduleIcons = {
  general: Sun,
  harvest: Download,
  "image-presets": LockKeyhole,
  services: Plug,
  "ai-models": Cpu,
  "ai-templates": Sparkles,
  about: Info,
} as const;

const mobileSettingsFallback = (
  <Skeleton aria-label="正在加载设置模块" className="h-64 w-full" />
);

type State = {
  settingsEditor?: NonNullable<
    ContextType<typeof MobileSettingsContext>
  >["editor"];
  settingsProvider?: string | null;
};

export default function MobileSettings({
  theme,
  onThemeChange,
  health,
  info,
  session,
}: ComponentProps<typeof GeneralSettings> &
  ComponentProps<typeof ServiceConnections>) {
  const location = useLocation();
  const { synchronizing } = useSettingsActivity();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const tab = modules.find(([id]) => id === params.get("tab"))?.[0] ?? null;
  const purpose: "title" | "pagination" | "bodyOrganization" =
    params.get("purpose") === "pagination"
      ? "pagination"
      : params.get("purpose") === "bodyOrganization"
        ? "bodyOrganization"
        : "title";
  const state: State = location.state ?? {};
  const [visited, setVisited] = useState<string[]>(tab ? [tab] : []);
  const [drafts, setDrafts] = useState<
    Record<string, { dirty: boolean; busy: boolean }>
  >({});
  const report = useCallback((key: string, dirty: boolean, busy: boolean) => {
    setDrafts((previous) =>
      previous[key]?.dirty === dirty && previous[key]?.busy === busy
        ? previous
        : { ...previous, [key]: { dirty, busy } },
    );
  }, []);
  const dirty = Object.values(drafts).some((draft) => draft.dirty);
  const busy = Object.values(drafts).some((draft) => draft.busy);
  // 分项和编辑层级可回退；只有离开设置工作区才检查未保存输入。
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      currentLocation.pathname !== nextLocation.pathname && (dirty || busy),
  );
  useBeforeUnload(
    useCallback(
      (event) => {
        if (dirty || busy) {
          event.preventDefault();
          event.returnValue = "";
        }
      },
      [dirty, busy],
    ),
  );
  useEffect(() => {
    if (tab)
      setVisited((previous) =>
        previous.includes(tab) ? previous : [...previous, tab],
      );
  }, [tab]);
  const go = (nextTab: string | null, nextPurpose = purpose) => {
    const next = new URLSearchParams(params);
    if (nextTab) next.set("tab", nextTab);
    else next.delete("tab");
    if (nextTab === "ai-templates") next.set("purpose", nextPurpose);
    else next.delete("purpose");
    setParams(next, { state: null });
  };
  const back = () => {
    if (state.settingsEditor) void navigate(-1);
    else if (state.settingsProvider) void navigate(-1);
    else if (tab) go(null);
    else
      // 文章仅接受四个已知类别；查询由文章工作区按账号恢复，不接受任意返回 URL。
      void navigate(
        /^articles\/(quality|review-[123])$/.test(params.get("returnTo") ?? "")
          ? `/${params.get("returnTo")}`
          : params.get("returnTo") === "import"
            ? "/import"
            : "/channels",
      );
  };
  useEffect(() => {
    // Shell 处理浮层后，把设置自己的返回层级交给当前可见的页面；preventDefault 通知外层已接管。
    const handle = (event: Event) => {
      event.preventDefault();
      back();
    };
    window.addEventListener("pressdock-settings-back", handle);
    return () => window.removeEventListener("pressdock-settings-back", handle);
  });
  const context = {
    editor: state.settingsEditor ?? null,
    providerId: state.settingsProvider ?? null,
    purpose,
    openEditor: (editor: NonNullable<State["settingsEditor"]>) => {
      void navigate(`${location.pathname}${location.search}`, {
        state: { ...state, settingsEditor: editor },
        replace: !!state.settingsEditor,
      });
    },
    closeEditor: () => {
      void navigate(-1);
    },
    selectProvider: (id: string | null) => {
      // 删除当前提供商后退回原列表，避免再增加一层空详情历史。
      if (id === null) {
        void navigate(-1);
        return;
      }
      void navigate(`${location.pathname}${location.search}`, {
        state: { settingsProvider: id },
      });
    },
    changePurpose: (next: "title" | "pagination" | "bodyOrganization") =>
      go("ai-templates", next),
    report,
  };
  return (
    <MobileSettingsContext.Provider value={context}>
      <section
        data-mobile-settings
        className="flex min-h-0 min-w-0 flex-1 flex-col gap-3"
      >
        <header className="flex shrink-0 items-center gap-2">
          <Button
            variant="ghost"
            size="icon"
            aria-label="返回上一级"
            onClick={back}
          >
            <ArrowLeft />
          </Button>
          <h1 className="text-lg font-semibold">
            {modules.find(([id]) => id === tab)?.[1] ?? "系统设置"}
          </h1>
        </header>
        <ConfigSyncStatus />
        {!tab && (
          <ScrollArea className="flex-1">
            <nav
              aria-label="设置模块"
              className="mobile-settings-modules flex flex-col"
            >
              {modules.map(([id, label, description]) => {
                const Icon = moduleIcons[id];
                return (
                  <Button
                    key={id}
                    aria-label={label}
                    variant="outline"
                    className="h-auto justify-between whitespace-normal py-3.5 text-left"
                    onClick={() => go(id)}
                  >
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                      <Icon className="size-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium">{label}</span>
                      <span className="mt-0.5 block text-xs font-normal text-muted-foreground">
                        {description}
                      </span>
                    </span>
                    <ChevronRight
                      data-icon="inline-end"
                      className="text-muted-foreground"
                    />
                  </Button>
                );
              })}
            </nav>
          </ScrollArea>
        )}
        {[...new Set([...visited, ...(tab ? [tab] : [])])].map((id) => (
          <div
            key={id}
            inert={synchronizing}
            hidden={tab !== id}
            className="min-h-0 min-w-0 flex-1 flex-col data-[active=true]:flex"
            data-active={tab === id}
          >
            {id === "image-presets" ? (
              <Suspense fallback={mobileSettingsFallback}>
                <ImagePresetSettings />
              </Suspense>
            ) : (
              <ScrollArea
                className="flex-1"
                viewportProps={{ className: "overscroll-contain" }}
              >
                {id === "general" && (
                  <GeneralSettings
                    theme={theme}
                    onThemeChange={onThemeChange}
                  />
                )}
                {id === "harvest" && (
                  <Suspense fallback={mobileSettingsFallback}>
                    <HarvestSettings
                      active={tab === id}
                      onConfigurePagination={() =>
                        go("ai-templates", "pagination")
                      }
                      onConfigureOrganization={() =>
                        go("ai-templates", "bodyOrganization")
                      }
                    />
                  </Suspense>
                )}
                {id === "services" && (
                  <ServiceConnections
                    health={health}
                    info={info}
                    session={session}
                  />
                )}
                {id === "ai-models" && (
                  <Suspense fallback={mobileSettingsFallback}>
                    <ModelSettings active={tab === id} />
                  </Suspense>
                )}
                {id === "ai-templates" && (
                  <Suspense fallback={mobileSettingsFallback}>
                    <TemplateSettings active={tab === id} />
                  </Suspense>
                )}
                {id === "about" && <AboutApplication info={info} />}
              </ScrollArea>
            )}
          </div>
        ))}
      </section>
      <Dialog
        open={blocker.state === "blocked"}
        onOpenChange={(open) => {
          if (!open && blocker.state === "blocked") blocker.reset();
        }}
      >
        <DialogContent data-import-dialog="settings-leave">
          <DialogTitle>离开系统设置？</DialogTitle>
          <DialogDescription>
            {busy
              ? "操作正在进行，请等待完成后再离开。"
              : "尚有未保存的修改，离开将放弃这些输入。"}
          </DialogDescription>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => blocker.state === "blocked" && blocker.reset()}
            >
              继续编辑
            </Button>
            <Button
              variant="destructive"
              disabled={busy}
              onClick={() => blocker.state === "blocked" && blocker.proceed()}
            >
              放弃并离开
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </MobileSettingsContext.Provider>
  );
}
