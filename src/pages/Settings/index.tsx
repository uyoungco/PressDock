import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { isAndroid } from "@/lib/platform";
import { useAtom } from "jotai";
import { toast } from "sonner";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DesktopSettingsProvider } from "@/features/settings/DesktopSettingsProvider";
import { ConfigSyncStatus } from "@/features/settings-sync/ConfigBoundary";
import { useSettingsActivity } from "@/features/settings-sync/activity";
import "./settings.css";
import { themeAtom } from "@/atoms/theme";
import { systemService, type AppInfo } from "@/services/tauri/system";
import { isDesktop } from "@/services/tauri/client";
import { useAuth } from "@/hooks/use-auth";
import {
  GeneralSettings,
  ServiceConnections,
  AboutApplication,
} from "./sections";

import {
  HarvestSettings,
  ImagePresetSettings,
  ModelSettings,
  TemplateSettings,
} from "./lazy-sections";

const MobileSettings = lazy(() => import("./MobileSettings"));

const settingsFallback = (
  <Skeleton aria-label="正在加载设置模块" className="h-64 w-full" />
);

export default function Settings() {
  const { synchronizing } = useSettingsActivity();
  const android = isAndroid();
  const [params, setParams] = useSearchParams();
  const pendingSearch = useRef<string | null>(null);
  useEffect(() => {
    pendingSearch.current = null;
  }, [params]);
  const tab = [
    "general",
    "harvest",
    "image-presets",
    "services",
    "ai-models",
    "ai-templates",
    "about",
  ].includes(params.get("tab") ?? "")
    ? params.get("tab")!
    : "general";
  const go = (nextTab: string, purpose?: string) => {
    const next = new URLSearchParams(params);
    next.set("tab", nextTab);
    if (purpose) next.set("purpose", purpose);
    // 标签的鼠标按下和焦点激活可能在同一帧通知两次；只写入一条历史。
    const search = next.toString();
    if (search === params.toString() || search === pendingSearch.current)
      return;
    pendingSearch.current = search;
    setParams(next);
  };
  const [theme, setTheme] = useAtom(themeAtom);
  const auth = useAuth();
  const userId = auth.session?.user.userId;
  const [visited, setVisited] = useState<{
    userId: number | undefined;
    tabs: Set<string>;
  }>(() => ({ userId, tabs: new Set([tab]) }));
  useEffect(() => {
    setVisited((previous) => {
      if (previous.userId !== userId) return { userId, tabs: new Set([tab]) };
      if (previous.tabs.has(tab)) return previous;
      return { userId, tabs: new Set(previous.tabs).add(tab) };
    });
  }, [tab, userId]);
  const mounted = (name: string) =>
    name === tab || (visited.userId === userId && visited.tabs.has(name));
  const [info, setInfo] = useState<AppInfo | null>(null);
  const [health, setHealth] = useState("正在检查…");
  useEffect(() => {
    let active = true;
    if (!isDesktop()) {
      setHealth("浏览器预览，Rust 服务不可用");
      return;
    }
    Promise.all([systemService.getAppInfo(), systemService.healthCheck()])
      .then(([app, status]) => {
        if (active) {
          setInfo(app);
          setHealth(status.ready ? "Rust 与 SQLite 已就绪" : "后端尚未就绪");
        }
      })
      .catch((reason: unknown) => {
        if (active) {
          const message =
            reason instanceof Error ? reason.message : "后端连接失败";
          setHealth(message);
          toast.error(message);
        }
      });
    return () => {
      active = false;
    };
  }, []);
  // Android 保留独立导航与表单流程，紧凑工作区只在网页和桌面启用。
  if (android)
    return (
      <Suspense fallback={settingsFallback}>
        <MobileSettings
          key={auth.session?.user.userId}
          theme={theme}
          onThemeChange={setTheme}
          health={health}
          info={info}
          session={auth.session}
        />
      </Suspense>
    );
  return (
    <DesktopSettingsProvider key={auth.session?.user.userId}>
      <section className="settings-workspace">
        <header className="settings-page-header">
          <h1>系统设置</h1>
          <p>模型与编辑规则在各设备共用，本机偏好独立保存。</p>
        </header>
        <ConfigSyncStatus />
        <Tabs
          value={tab}
          onValueChange={go}
          className="settings-tabs"
          inert={synchronizing}
        >
          <TabsList aria-label="设置模块" className="settings-tab-list">
            <TabsTrigger value="general" className="px-4">
              常规设置
            </TabsTrigger>
            <TabsTrigger value="harvest" className="px-4">
              采集与 AI 处理
            </TabsTrigger>
            <TabsTrigger value="image-presets" className="px-4">
              图片预设
            </TabsTrigger>
            <TabsTrigger value="services" className="px-4">
              服务连接
            </TabsTrigger>
            <TabsTrigger value="ai-models" className="px-4">
              AI 模型
            </TabsTrigger>
            <TabsTrigger value="ai-templates" className="px-4">
              提示词模板
            </TabsTrigger>
            <TabsTrigger value="about" className="px-4">
              关于应用
            </TabsTrigger>
          </TabsList>
          <div className="settings-module-scroll">
            <TabsContent value="general" className="settings-module">
              <GeneralSettings theme={theme} onThemeChange={setTheme} />
            </TabsContent>
            <TabsContent
              value="harvest"
              forceMount
              hidden={tab !== "harvest"}
              className="settings-module"
            >
              {mounted("harvest") && (
                <Suspense fallback={settingsFallback}>
                  <HarvestSettings
                    active={tab === "harvest"}
                    onConfigurePagination={() => {
                      go("ai-templates", "pagination");
                    }}
                    onConfigureOrganization={() =>
                      go("ai-templates", "bodyOrganization")
                    }
                  />
                </Suspense>
              )}
            </TabsContent>
            <TabsContent
              value="image-presets"
              forceMount
              hidden={tab !== "image-presets"}
              className="settings-module settings-presets-module"
            >
              {mounted("image-presets") && (
                <Suspense fallback={settingsFallback}>
                  <ImagePresetSettings />
                </Suspense>
              )}
            </TabsContent>
            <TabsContent value="services" className="settings-module">
              <ServiceConnections
                health={health}
                info={info}
                session={auth.session}
                onConfigureModels={() => go("ai-models")}
                onConfigureTemplates={() => go("ai-templates", "title")}
              />
            </TabsContent>
            <TabsContent value="about" className="settings-module">
              <AboutApplication info={info} />
            </TabsContent>
            <TabsContent
              value="ai-models"
              forceMount
              hidden={tab !== "ai-models"}
              className="settings-module"
            >
              {mounted("ai-models") && (
                <Suspense fallback={settingsFallback}>
                  <ModelSettings active={tab === "ai-models"} />
                </Suspense>
              )}
            </TabsContent>
            <TabsContent
              value="ai-templates"
              forceMount
              hidden={tab !== "ai-templates"}
              className="settings-module settings-template-module"
            >
              {mounted("ai-templates") && (
                <Suspense fallback={settingsFallback}>
                  <TemplateSettings
                    active={tab === "ai-templates"}
                    onPurposeChange={(purpose) => go("ai-templates", purpose)}
                    initialPurpose={
                      params.get("purpose") === "pagination"
                        ? "pagination"
                        : params.get("purpose") === "bodyOrganization"
                          ? "bodyOrganization"
                          : "title"
                    }
                  />
                </Suspense>
              )}
            </TabsContent>
          </div>
        </Tabs>
      </section>
    </DesktopSettingsProvider>
  );
}
