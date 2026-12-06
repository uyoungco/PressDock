import { useRef, useState } from "react";
import { aiService } from "./service";
import {
  defaultCompatibility,
  modelSchema,
  saveProviderSchema,
  type AiModelConfig,
  type AiProviderConfig,
  type SaveProviderRequest,
} from "./contracts";
import { useAiSettings } from "./use-settings";
import {
  useMobileSettings,
  useSettingsDraft,
} from "@/features/settings/mobile-state";
import { useDesktopSettings } from "@/features/settings/desktop-state";

const blankProvider = (): SaveProviderRequest => ({
  id: "",
  displayName: "",
  baseUrl: "",
  protocol: "chatCompletions",
  apiKey: "",
  compatibility: { ...defaultCompatibility },
});
export function useModelSettingsDrafts(active: boolean) {
  const mobile = useMobileSettings();
  const providerBaselines = useRef<
    Record<string, AiProviderConfig | undefined>
  >({});
  const modelBaselines = useRef<Record<string, AiModelConfig | undefined>>({});
  const compact = !!useDesktopSettings();
  const [providerOpen, setProviderOpen] = useState(false);
  const [localProvider, setLocalProvider] =
    useState<SaveProviderRequest | null>(null);
  const [localExisting, setExisting] = useState(false);
  const [localModel, setLocalModel] = useState<AiModelConfig | null>(null);
  const [providerDrafts, setProviderDrafts] = useState<
    Record<string, SaveProviderRequest>
  >({});
  const [modelDrafts, setModelDrafts] = useState<Record<string, AiModelConfig>>(
    {},
  );
  const { settings, loading, busy, synchronizing, error, run, refresh } =
    useAiSettings(active, (next) => {
      providerBaselines.current = {};
      modelBaselines.current = {};
      setProviderDrafts({});
      setModelDrafts({});
      setCatalog([]);
      setLocalProvider((previous) => {
        const provider = next.providers.find(
          (item) => item.id === previous?.id,
        );
        return provider ? { ...provider, apiKey: "" } : null;
      });
      setLocalModel(
        (previous) =>
          next.models.find((item) => item.id === previous?.id) ?? null,
      );
    });
  const editor = active ? mobile?.editor : null;
  const providerKey =
    editor?.kind === "provider" ? editor.id : mobile?.providerId;
  const storedProvider = settings.providers.find((p) => p.id === providerKey);
  const provider = mobile
    ? providerKey
      ? (providerDrafts[providerKey] ??
        (storedProvider ? { ...storedProvider, apiKey: "" } : null))
      : null
    : (localProvider ??
      (compact && settings.providers[0]
        ? { ...settings.providers[0], apiKey: "" }
        : null));
  const model = mobile
    ? editor?.kind === "model"
      ? (modelDrafts[editor.id] ??
        settings.models.find((m) => m.id === editor.id) ??
        null)
      : null
    : localModel;
  const existing = mobile
    ? providerKey !== "new-provider"
    : compact && !localProvider
      ? true
      : localExisting;
  // 手机按条目缓存草稿，避免选择另一提供商或返回列表时覆盖输入。
  function setProvider(next: SaveProviderRequest | null) {
    if (next && !(next.id in providerBaselines.current))
      providerBaselines.current[next.id] = settings.providers.find(
        (p) => p.id === next.id,
      );
    if (!mobile) setLocalProvider(next);
    if (next && (mobile || compact)) {
      const key = mobile
        ? editor?.kind === "provider"
          ? editor.id
          : next.id || "new-provider"
        : existing
          ? next.id
          : "new-provider";
      setProviderDrafts((previous) => ({ ...previous, [key]: next }));
    }
  }
  function setModel(next: AiModelConfig | null) {
    if (next && !(next.id in modelBaselines.current))
      modelBaselines.current[next.id] = settings.models.find(
        (m) => m.id === next.id,
      );
    if (!mobile) setLocalModel(next);
    if (next && (mobile || compact))
      setModelDrafts((previous) => ({ ...previous, [next.id]: next }));
  }
  function editModel(next: AiModelConfig) {
    if (!mobile || !settings.models.some((saved) => saved.id === next.id))
      setModel(modelDrafts[next.id] ?? next);
    mobile?.openEditor({ kind: "model", id: next.id });
  }
  const [catalog, setCatalog] = useState<string[]>([]);
  const [remove, setRemove] = useState<{
    kind: "provider" | "model";
    id: string;
    name: string;
  } | null>(null);
  const savedProvider =
    settings.providers.find((p) => p.id === provider?.id) ??
    (compact ? settings.providers[0] : undefined);
  function providerChanged(value: SaveProviderRequest) {
    const saved = settings.providers.find((p) => p.id === value.id);
    return (
      !!value.apiKey ||
      !saved ||
      (
        ["id", "displayName", "baseUrl", "protocol", "compatibility"] as const
      ).some((key) => JSON.stringify(value[key]) !== JSON.stringify(saved[key]))
    );
  }
  function modelChanged(value: AiModelConfig) {
    return (
      JSON.stringify(value) !==
      JSON.stringify(settings.models.find((saved) => saved.id === value.id))
    );
  }
  const providerDirty =
    !!provider &&
    (existing
      ? providerChanged(provider)
      : JSON.stringify(provider) !== JSON.stringify(blankProvider()));
  const modelDirty = !!model && modelChanged(model);
  useSettingsDraft(
    "models",
    (!mobile && !compact && (providerDirty || modelDirty)) ||
      Object.values(providerDrafts).some(providerChanged) ||
      Object.values(modelDrafts).some(modelChanged),
    busy || loading,
  );
  // 新建但未保存的模型也留在列表，返回后可继续编辑同一份草稿。
  const models = [
    ...settings.models,
    ...(mobile
      ? Object.values(modelDrafts).filter(
          (draft) => !settings.models.some((saved) => saved.id === draft.id),
        )
      : []),
  ].filter((m) => m.providerId === savedProvider?.id);
  const disabled = busy || loading || synchronizing;
  const choose = (id: string) => {
    const next = settings.providers.find((p) => p.id === id);
    if (!next) return;
    if (!mobile)
      setLocalProvider(
        providerDrafts[id] ?? {
          id: next.id,
          displayName: next.displayName,
          baseUrl: next.baseUrl,
          protocol: next.protocol,
          apiKey: "",
          compatibility: { ...next.compatibility },
        },
      );
    setExisting(true);
    setModel(null);
    setCatalog([]);
    mobile?.selectProvider(id);
  };
  function saveProvider() {
    if (!provider) return;
    void run(async () => {
      const request = saveProviderSchema.parse({
        ...provider,
        apiKey: provider.apiKey || null,
        createOnly: !existing,
      });
      await aiService.saveProvider(
        request,
        request.id in providerBaselines.current
          ? providerBaselines.current[request.id]
          : settings.providers.find((p) => p.id === request.id),
      );
      delete providerBaselines.current[request.id];
      setExisting(true);
    }, "提供商已保存").then((saved) => {
      if (saved && !mobile) {
        const current = saved.providers.find((p) => p.id === provider.id);
        setLocalProvider(current ? { ...current, apiKey: "" } : null);
      }
      if (saved && compact) {
        setProviderDrafts((previous) => {
          const next = { ...previous };
          delete next[existing ? provider.id : "new-provider"];
          return next;
        });
        setProviderOpen(false);
      }
      if (saved && mobile) {
        setProviderDrafts((previous) => {
          const next = { ...previous };
          delete next[providerKey!];
          return next;
        });
        mobile.closeEditor();
      }
    });
  }

  function saveModel() {
    if (!model) return;
    void run(async () => {
      await aiService.saveModel(
        modelSchema.parse(model),
        model.id in modelBaselines.current
          ? modelBaselines.current[model.id]
          : settings.models.find((m) => m.id === model.id),
      );
      delete modelBaselines.current[model.id];
      if (!compact) setModel(null);
    }, "模型配置已保存").then((saved) => {
      if (saved && compact) {
        setLocalModel(null);
        setModelDrafts((previous) => {
          const next = { ...previous };
          delete next[model.id];
          return next;
        });
      }
      if (saved && mobile) {
        setModelDrafts((previous) => {
          const next = { ...previous };
          delete next[model.id];
          return next;
        });
        mobile.closeEditor();
      }
    });
  }
  function addProvider() {
    // 再次新增会继续尚未保存的提供商，密钥仅保留于本组件内存。
    (compact ? setLocalProvider : setProvider)(
      mobile || compact
        ? (providerDrafts["new-provider"] ?? blankProvider())
        : blankProvider(),
    );
    setExisting(false);
    setModel(null);
    setCatalog([]);
    if (compact) setProviderOpen(true);
    mobile?.openEditor({ kind: "provider", id: "new-provider" });
  }
  function discardProvider() {
    const id = existing ? provider?.id : "new-provider";
    setProviderDrafts((previous) => {
      const next = { ...previous };
      if (id) delete next[id];
      return next;
    });
    setLocalProvider(null);
  }
  function discardModel() {
    setModelDrafts((previous) => {
      const next = { ...previous };
      if (model) delete next[model.id];
      return next;
    });
  }
  function confirmRemove() {
    if (remove)
      void run(async () => {
        await aiService.remove(remove.kind, remove.id);
        if (remove.kind === "provider") {
          setProvider(null);
          setModel(null);
        } else if (model?.id === remove.id) setModel(null);
        if (mobile || compact) {
          setProviderDrafts((previous) =>
            Object.fromEntries(
              Object.entries(previous).filter(
                ([, value]) =>
                  remove.kind !== "provider" || value.id !== remove.id,
              ),
            ),
          );
          setModelDrafts((previous) =>
            Object.fromEntries(
              Object.entries(previous).filter(([, value]) =>
                remove.kind === "provider"
                  ? value.providerId !== remove.id
                  : value.id !== remove.id,
              ),
            ),
          );
          if (remove.kind === "provider") mobile?.selectProvider(null);
        }
        setRemove(null);
      }, "配置已删除");
  }
  function editProvider(id: string) {
    if (mobile) mobile.openEditor({ kind: "provider", id });
    else {
      choose(id);
      setProviderOpen(true);
    }
  }
  const closeProvider = () => setProviderOpen(false);
  const closeModel = () => setLocalModel(null);
  const hasNewProviderDraft = !!(
    (mobile || compact) &&
    providerDrafts["new-provider"]
  );
  return {
    mobile,
    compact,
    providerOpen,
    settings,
    loading,
    busy,
    error,
    run,
    refresh,
    editor,
    provider,
    model,
    existing,
    setProvider,
    setModel,
    editModel,
    catalog,
    setCatalog,
    remove,
    setRemove,
    savedProvider,
    providerDirty,
    modelDirty,
    models,
    disabled,
    choose,
    saveProvider,
    saveModel,
    addProvider,
    editProvider,
    closeProvider,
    closeModel,
    discardProvider,
    discardModel,
    confirmRemove,
    hasNewProviderDraft,
  };
}
