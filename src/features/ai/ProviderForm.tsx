import { Trash2, KeyRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { type AiProviderConfig, type SaveProviderRequest } from "./contracts";
import { AiChoice, AiField } from "./fields";

export function ProviderForm({
  provider,
  savedProvider,
  disabled,
  busy,
  existing,
  compact,
  mobile,
  setProvider,
  onSave,
  onRemove,
  onClearSecret,
}: {
  provider: SaveProviderRequest;
  savedProvider?: AiProviderConfig;
  disabled: boolean;
  busy: boolean;
  existing: boolean;
  compact: boolean;
  mobile: boolean;
  setProvider: (next: SaveProviderRequest) => void;
  onSave: () => void;
  onRemove: () => void;
  onClearSecret: () => void;
}) {
  return (
    <form
      id="settings-provider-form"
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        onSave();
      }}
    >
      <AiField
        id="ai-provider-id"
        label="提供商标识"
        hint="以小写字母开头，保存后不可修改。"
      >
        <Input
          id="ai-provider-id"
          value={provider.id}
          disabled={disabled || existing}
          placeholder="acme-gateway"
          onChange={(e) => setProvider({ ...provider, id: e.target.value })}
        />
      </AiField>
      <AiField id="ai-provider-name" label="显示名称">
        <Input
          id="ai-provider-name"
          value={provider.displayName}
          disabled={disabled}
          onChange={(e) =>
            setProvider({
              ...provider,
              displayName: e.target.value,
            })
          }
        />
      </AiField>
      <AiField id="ai-provider-url" label="API 地址">
        <Input
          id="ai-provider-url"
          value={provider.baseUrl}
          disabled={disabled}
          placeholder="https://gateway.example/v1"
          onChange={(e) =>
            setProvider({ ...provider, baseUrl: e.target.value })
          }
        />
      </AiField>
      <AiChoice
        id="ai-provider-protocol"
        label="API 协议"
        value={provider.protocol}
        disabled={disabled}
        options={[
          {
            value: "chatCompletions",
            label: "OpenAI Chat Completions",
          },
          { value: "responses", label: "OpenAI Responses" },
        ]}
        onChange={(value) =>
          setProvider({
            ...provider,
            protocol: value as SaveProviderRequest["protocol"],
          })
        }
      />
      <AiField
        id="ai-provider-key"
        label="API 密钥"
        hint={
          savedProvider?.hasApiKey
            ? "已保存到系统凭据库并自动上报；留空保留，填写可替换。"
            : "密钥将加密同步到各设备；本地免密服务可留空。"
        }
      >
        <Input
          id="ai-provider-key"
          type="password"
          autoComplete="new-password"
          value={provider.apiKey ?? ""}
          disabled={disabled}
          placeholder={
            savedProvider?.hasApiKey ? "已配置，留空不修改" : "输入 API 密钥"
          }
          onChange={(e) => setProvider({ ...provider, apiKey: e.target.value })}
        />
        {savedProvider?.hasApiKey && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={disabled}
            onClick={onClearSecret}
          >
            清除已保存密钥
          </Button>
        )}
      </AiField>
      <details className="space-y-4 rounded-lg border p-3">
        <summary className="cursor-pointer text-sm font-medium">
          网关兼容设置
        </summary>
        {provider.protocol === "chatCompletions" && (
          <>
            <AiChoice
              id="ai-token-field"
              label="输出 token 参数"
              value={provider.compatibility.maxTokensField}
              disabled={disabled}
              options={[
                {
                  value: "max_completion_tokens",
                  label: "max_completion_tokens（OpenAI）",
                },
                {
                  value: "max_tokens",
                  label: "max_tokens（部分兼容网关）",
                },
              ]}
              onChange={(value) =>
                setProvider({
                  ...provider,
                  compatibility: {
                    ...provider.compatibility,
                    maxTokensField: value as
                      "max_completion_tokens" | "max_tokens",
                  },
                })
              }
            />
            <AiChoice
              id="ai-system-role"
              label="系统指令角色"
              value={provider.compatibility.systemRole}
              disabled={disabled}
              options={[
                { value: "system", label: "system" },
                { value: "developer", label: "developer" },
              ]}
              onChange={(value) =>
                setProvider({
                  ...provider,
                  compatibility: {
                    ...provider.compatibility,
                    systemRole: value as "system" | "developer",
                  },
                })
              }
            />
          </>
        )}
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={provider.compatibility.sendStore}
            disabled={disabled}
            onChange={(e) =>
              setProvider({
                ...provider,
                compatibility: {
                  ...provider.compatibility,
                  sendStore: e.target.checked,
                },
              })
            }
          />
          发送 store: false
        </label>
        <p className="text-xs text-muted-foreground">
          仅在服务商不接受该字段时关闭；关闭后由服务商决定响应保存策略。
        </p>
      </details>
      <div
        hidden={!!mobile || compact}
        className="flex flex-wrap justify-between gap-2"
      >
        <Button type="submit" disabled={disabled}>
          <KeyRound />
          {busy ? "正在处理…" : "保存提供商"}
        </Button>
        {existing && (
          <Button
            type="button"
            variant="destructive"
            disabled={disabled}
            onClick={onRemove}
          >
            <Trash2 />
            删除提供商
          </Button>
        )}
      </div>
    </form>
  );
}
