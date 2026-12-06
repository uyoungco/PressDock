import { Plus, Trash2, FlaskConical, Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { type AiModelConfig, type AiProviderConfig } from "./contracts";
import { AiChoice } from "./fields";

import type { ReactNode } from "react";
export function ModelCatalog({
  savedProvider,
  disabled,
  catalog,
  compact,
  models,
  editModel,
  modelForm,
  mobile,
  savedModels,
  onFetch,
  onTest,
  onRemove,
}: {
  savedProvider: AiProviderConfig;
  disabled: boolean;
  catalog: string[];
  compact: boolean;
  models: AiModelConfig[];
  editModel: (model: AiModelConfig) => void;
  modelForm: ReactNode;
  mobile: boolean;
  savedModels: AiModelConfig[];
  onFetch: () => void;
  onTest: (id: string) => void;
  onRemove: (model: AiModelConfig) => void;
}) {
  return (
    <Card className="min-w-0 shadow-none">
      <CardHeader>
        <CardTitle>模型目录</CardTitle>
        <CardDescription>
          拉取列表只获得模型 ID，上下文、输出上限和推理强度请按服务商说明填写。
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" disabled={disabled} onClick={onFetch}>
            <Download />
            获取可用模型
          </Button>
          <Button
            variant="outline"
            disabled={disabled}
            onClick={() =>
              editModel({
                id: crypto.randomUUID(),
                providerId: savedProvider.id,
                modelId: "",
                displayName: "",
                contextWindow: null,
                maxOutputTokens: null,
                reasoningEffort: null,
              })
            }
          >
            <Plus />
            添加模型
          </Button>
        </div>
        {!!catalog.length && (
          <AiChoice
            id="ai-catalog"
            label="选择可用模型添加"
            value=""
            disabled={disabled}
            options={[
              { value: "", label: "请选择模型" },
              ...catalog.map((id) => ({ value: id, label: id })),
            ]}
            onChange={(id) => {
              if (id)
                editModel({
                  id: crypto.randomUUID(),
                  providerId: savedProvider.id,
                  modelId: id,
                  displayName: id,
                  contextWindow: null,
                  maxOutputTokens: null,
                  reasoningEffort: null,
                });
            }}
          />
        )}
        {!models.length && (
          <p className="text-sm text-muted-foreground">
            尚未添加模型，可手动填写或从列表选择。
          </p>
        )}
        {models.map((m) => (
          <div
            key={m.id}
            className="flex flex-wrap items-center gap-2 rounded-lg border p-3"
          >
            <div className="min-w-0 flex-1 break-all">
              <p className="text-sm font-medium">
                {m.displayName || "未命名模型"}
                {mobile &&
                  !savedModels.some((saved) => saved.id === m.id) &&
                  "（未保存）"}
              </p>
              <p className="text-xs text-muted-foreground">{m.modelId}</p>
            </div>
            {compact && (
              <div className="settings-model-capacity">
                <span>
                  上下文 {m.contextWindow?.toLocaleString() ?? "未设置"}
                </span>
                <span>
                  输出 {m.maxOutputTokens?.toLocaleString() ?? "默认"}
                </span>
              </div>
            )}
            <Button
              size="sm"
              variant="outline"
              disabled={disabled}
              onClick={() => editModel({ ...m })}
            >
              编辑
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={
                disabled ||
                (!!mobile && !savedModels.some((saved) => saved.id === m.id))
              }
              onClick={() => onTest(m.id)}
            >
              <FlaskConical />
              测试
            </Button>
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label={`删除模型 ${m.displayName}`}
              disabled={
                disabled ||
                (!!mobile && !savedModels.some((saved) => saved.id === m.id))
              }
              onClick={() => onRemove(m)}
            >
              <Trash2 />
            </Button>
          </div>
        ))}
        {!mobile && !compact && modelForm}
      </CardContent>
    </Card>
  );
}
