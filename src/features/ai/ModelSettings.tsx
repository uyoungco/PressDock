import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { aiService } from "./service";
import { MobileEditor } from "@/features/settings/MobileEditor";
import { isAndroid } from "@/lib/platform";
import { SettingsEditorDialog } from "@/features/settings/SettingsEditorDialog";

import { useModelSettingsDrafts } from "./useModelSettingsDrafts";
import { ProviderForm } from "./ProviderForm";
import { ModelForm } from "./ModelForm";
import { ModelCatalog } from "./ModelCatalog";

export function ModelSettings({ active }: { active: boolean }) {
  const {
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
  } = useModelSettingsDrafts(active);
  const providerForm = provider && (
    <ProviderForm
      {...{
        provider,
        savedProvider,
        disabled,
        busy,
        existing,
        compact,
        setProvider,
      }}
      mobile={!!mobile}
      onSave={saveProvider}
      onClearSecret={() =>
        void run(async () => {
          await aiService.clearSecret(provider.id);
        }, "密钥已在本机清除，等待上报")
      }
      onRemove={() =>
        setRemove({
          kind: "provider",
          id: provider.id,
          name: provider.displayName,
        })
      }
    />
  );
  const modelForm = model && (
    <ModelForm
      {...{ model, disabled, compact, setModel }}
      mobile={!!mobile}
      onSave={saveModel}
    />
  );
  return (
    <div className={compact ? "settings-models" : "space-y-4"}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {compact
            ? "本机工作区共用配置，供标题优化、文章分页和采集处理使用。"
            : "本机工作区共用模型配置，供标题优化及后续模块复用。"}
        </p>
        <Button disabled={disabled} onClick={addProvider}>
          <Plus />
          {hasNewProviderDraft ? "继续新增提供商" : "新增提供商"}
        </Button>
      </div>
      {error && !editor && !(compact && (providerOpen || model)) && (
        <p role="alert" className="text-sm text-destructive">
          {error}
          <Button
            variant="link"
            disabled={disabled}
            onClick={() =>
              void run(async () => {
                await refresh();
              })
            }
          >
            重试读取
          </Button>
        </p>
      )}
      {loading && (
        <p role="status" className="text-sm text-muted-foreground">
          正在读取 AI 配置…
        </p>
      )}
      <div
        className={
          compact
            ? "settings-model-layout"
            : `grid min-w-0 gap-4 ${mobile ? "" : "lg:grid-cols-[220px_minmax(0,1fr)]"}`
        }
      >
        <Card
          className="h-fit min-w-0 shadow-none"
          hidden={!!mobile?.providerId}
        >
          <CardHeader>
            <CardTitle>提供商</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {!settings.providers.length && (
              <p className="text-sm text-muted-foreground">
                尚未配置提供商，请先新增。
              </p>
            )}
            {settings.providers.map((p) => (
              <Button
                key={p.id}
                variant={
                  (compact ? savedProvider?.id : provider?.id) === p.id
                    ? "secondary"
                    : "ghost"
                }
                className="h-auto w-full justify-start whitespace-normal py-3 text-left break-words"
                disabled={disabled}
                onClick={() => choose(p.id)}
              >
                {p.displayName}
                <span className="ml-auto text-xs text-muted-foreground">
                  {settings.models.filter((m) => m.providerId === p.id).length}
                </span>
              </Button>
            ))}
          </CardContent>
        </Card>
        {provider ? (
          <div className="min-w-0 space-y-4">
            {!mobile && !compact && (
              <Card className="min-w-0 shadow-none">
                <CardHeader>
                  <CardTitle>
                    {existing ? "编辑提供商" : "新增提供商"}
                  </CardTitle>
                  <CardDescription>
                    API 地址填写基础路径，如
                    https://gateway.example/v1。保存后可添加模型。
                  </CardDescription>
                </CardHeader>
                <CardContent>{providerForm}</CardContent>
              </Card>
            )}
            {(mobile || compact) && savedProvider && (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-semibold">{savedProvider.displayName}</h2>
                <Button
                  variant="outline"
                  disabled={disabled}
                  onClick={() => editProvider(savedProvider.id)}
                >
                  编辑提供商
                </Button>
                <Button
                  variant="destructive"
                  disabled={disabled}
                  onClick={() =>
                    setRemove({
                      kind: "provider",
                      id: savedProvider.id,
                      name: savedProvider.displayName,
                    })
                  }
                >
                  删除提供商
                </Button>
                {compact && (
                  <div className="settings-provider-summary">
                    <span>{savedProvider.baseUrl}</span>
                    <span>
                      {savedProvider.protocol === "responses"
                        ? "Responses"
                        : "Chat Completions"}{" "}
                      · {savedProvider.hasApiKey ? "密钥已保存" : "未保存密钥"}
                    </span>
                  </div>
                )}
              </div>
            )}
            {savedProvider && (
              <ModelCatalog
                {...{
                  savedProvider,
                  disabled,
                  catalog,
                  compact,
                  models,
                  editModel,
                  modelForm,
                }}
                mobile={!!mobile}
                savedModels={settings.models}
                onFetch={() =>
                  void run(
                    async (signal) =>
                      setCatalog(
                        await aiService.listModels(savedProvider.id, signal),
                      ),
                    "模型列表已读取",
                  )
                }
                onTest={(id) =>
                  void run(async (signal) => {
                    await aiService.testModel(id, signal);
                  }, "模型已返回可用文本")
                }
                onRemove={(model) =>
                  setRemove({
                    kind: "model",
                    id: model.id,
                    name: model.displayName,
                  })
                }
              />
            )}
          </div>
        ) : (
          <Card hidden={!!mobile} className="shadow-none">
            <CardContent className="py-10 text-sm text-muted-foreground">
              选择提供商查看配置，或新增一个提供商。
            </CardContent>
          </Card>
        )}
      </div>
      {compact && (
        <>
          <SettingsEditorDialog
            open={active && providerOpen}
            title={existing ? "编辑提供商" : "新增提供商"}
            formId="settings-provider-form"
            busy={disabled}
            dirty={providerDirty}
            error={error}
            onClose={closeProvider}
            onDiscard={discardProvider}
          >
            {providerForm}
          </SettingsEditorDialog>
          <SettingsEditorDialog
            open={active && !!model}
            title="编辑模型"
            formId="settings-model-form"
            busy={disabled}
            dirty={modelDirty}
            error={error}
            onClose={closeModel}
            onDiscard={discardModel}
          >
            {modelForm}
          </SettingsEditorDialog>
        </>
      )}
      {mobile && editor?.kind === "provider" && provider && (
        <MobileEditor
          title={existing ? "编辑提供商" : "新增提供商"}
          formId="settings-provider-form"
          busy={disabled}
          error={error}
        >
          {providerForm}
        </MobileEditor>
      )}
      {mobile && editor?.kind === "model" && model && (
        <MobileEditor
          title="编辑模型"
          formId="settings-model-form"
          busy={disabled}
          error={error}
        >
          {modelForm}
        </MobileEditor>
      )}
      <Dialog
        open={!!remove}
        onOpenChange={(open) => {
          if (!open && !busy) setRemove(null);
        }}
      >
        <DialogContent
          data-import-dialog={isAndroid() ? "model-delete" : undefined}
        >
          <DialogTitle>
            删除{remove?.kind === "provider" ? "提供商" : "模型"}？
          </DialogTitle>
          <DialogDescription>
            将删除“{remove?.name}”
            {remove?.kind === "provider"
              ? "及其全部模型和保存的密钥"
              : "的配置"}
            。被模板引用时须先解除引用。
          </DialogDescription>
          <DialogFooter>
            <Button
              variant="outline"
              disabled={disabled}
              onClick={() => setRemove(null)}
            >
              取消
            </Button>
            <Button
              variant="destructive"
              disabled={disabled}
              onClick={confirmRemove}
            >
              确认删除
            </Button>
          </DialogFooter>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
