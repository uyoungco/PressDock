import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { type AiModelConfig } from "./contracts";
import { AiChoice, AiField } from "./fields";

const numberValue = (value: string) => (value === "" ? null : Number(value));

export function ModelForm({
  model,
  disabled,
  compact,
  mobile,
  setModel,
  onSave,
}: {
  model: AiModelConfig;
  disabled: boolean;
  compact: boolean;
  mobile: boolean;
  setModel: (model: AiModelConfig | null) => void;
  onSave: () => void;
}) {
  return (
    <form
      id="settings-model-form"
      className="space-y-4 rounded-lg border bg-muted/20 p-4"
      onSubmit={(event) => {
        event.preventDefault();
        onSave();
      }}
    >
      <AiField id="ai-model-id" label="模型 ID">
        <Input
          id="ai-model-id"
          value={model.modelId}
          disabled={disabled}
          onChange={(e) => setModel({ ...model, modelId: e.target.value })}
        />
      </AiField>
      <AiField id="ai-model-name" label="模型显示名称">
        <Input
          id="ai-model-name"
          value={model.displayName}
          disabled={disabled}
          onChange={(e) => setModel({ ...model, displayName: e.target.value })}
        />
      </AiField>
      <div className="grid gap-4 sm:grid-cols-2">
        <AiField id="ai-model-context" label="上下文窗口（token）">
          <Input
            id="ai-model-context"
            type="number"
            min={1}
            value={model.contextWindow ?? ""}
            placeholder="可选"
            disabled={disabled}
            onChange={(e) =>
              setModel({
                ...model,
                contextWindow: numberValue(e.target.value),
              })
            }
          />
        </AiField>
        <AiField id="ai-model-output" label="最大输出 token 数">
          <Input
            id="ai-model-output"
            type="number"
            min={1}
            value={model.maxOutputTokens ?? ""}
            placeholder="留空使用服务端默认"
            disabled={disabled}
            onChange={(e) =>
              setModel({
                ...model,
                maxOutputTokens: numberValue(e.target.value),
              })
            }
          />
        </AiField>
      </div>
      <AiChoice
        id="ai-model-reasoning"
        label="推理强度"
        value={model.reasoningEffort ?? ""}
        disabled={disabled}
        options={[
          { value: "", label: "不设置（使用模型默认）" },
          { value: "low", label: "低" },
          { value: "medium", label: "中" },
          { value: "high", label: "高" },
        ]}
        onChange={(value) =>
          setModel({
            ...model,
            reasoningEffort: value
              ? (value as "low" | "medium" | "high")
              : null,
          })
        }
      />
      <p className="text-xs text-muted-foreground">
        仅支持文本。可选参数只在填写后发送，模型须支持所选参数。
      </p>
      <div hidden={!!mobile || compact} className="flex gap-2">
        <Button type="submit" disabled={disabled}>
          保存模型
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={disabled}
          onClick={() => setModel(null)}
        >
          取消编辑
        </Button>
      </div>
    </form>
  );
}
