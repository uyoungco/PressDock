import { useRef, useState, type ClipboardEvent } from "react";
import { EyeIcon, UploadIcon } from "lucide-react";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { MaterialImage } from "@/features/channels/MaterialImage";
import { cn } from "@/lib/utils";
import type { ArticleUpdate } from "@/types/cms-article";
import { articleImageUrl } from "./service";

type PictureField = "titlePic" | "titlePic2" | "titlePic3";

const SLOTS: readonly {
  field: PictureField;
  label: string;
  required: boolean;
}[] = [
  { field: "titlePic", label: "主图", required: true },
  { field: "titlePic2", label: "第二张图", required: false },
  { field: "titlePic3", label: "第三张图", required: false },
];

export function EditorCoverGrid({
  input,
  locked,
  onChange,
  onPreview,
  onSelectFile,
  onPasteImage,
}: {
  input: ArticleUpdate;
  locked: boolean;
  onChange: (value: ArticleUpdate) => void;
  onPreview: (url: string | null) => void;
  onSelectFile: (file: File | undefined, field: PictureField) => void;
  onPasteImage: (
    event: ClipboardEvent<HTMLInputElement>,
    field: PictureField,
  ) => void;
}) {
  const [activeIndex, setActiveIndex] = useState(0);
  const fileInputs = useRef<(HTMLInputElement | null)[]>([]);
  const textInputs = useRef<(HTMLInputElement | null)[]>([]);
  const filledCount = SLOTS.filter(({ field }) => !!input[field].trim()).length;

  return (
    <section className="article-prop-section">
      <div className="article-section-head">
        <span className="article-section-title">封面配图</span>
        <span className="article-section-meta">
          已设 {filledCount} / 3 · 主图必填
        </span>
      </div>

      <div
        className="article-cover-grid"
        role="group"
        aria-label="封面配图槽位"
      >
        {SLOTS.map(({ field, label, required }, index) => {
          const url = articleImageUrl(input[field]);
          const hasValue = !!input[field].trim();
          const isActive = activeIndex === index;
          return (
            <div
              key={field}
              className={cn("article-cover-card", isActive && "is-active")}
              onClick={() => {
                setActiveIndex(index);
                textInputs.current[index]?.focus();
              }}
            >
              <div
                className={cn("article-cover-thumb", !hasValue && "is-empty")}
              >
                <MaterialImage
                  compact
                  density="thumbnail"
                  url={url}
                  label={`文章图片 ${index + 1}`}
                  onPreview={
                    url
                      ? () => {
                          setActiveIndex(index);
                          onPreview(url);
                        }
                      : undefined
                  }
                />
              </div>
              <button
                type="button"
                className="article-cover-card-trigger"
                disabled={locked}
                aria-pressed={isActive}
                onClick={(event) => {
                  event.stopPropagation();
                  setActiveIndex(index);
                  textInputs.current[index]?.focus();
                }}
              >
                <span>
                  {label}
                  {required ? " *" : ""}
                </span>
                <span
                  className={cn(
                    "article-cover-status-dot",
                    !hasValue && "is-empty",
                  )}
                  aria-hidden="true"
                />
              </button>
            </div>
          );
        })}
      </div>

      {/* 保持三个地址输入和文件输入始终挂载并可聚焦，切换槽位时平滑展示当前详情条。 */}
      <div className="article-cover-details">
        {SLOTS.map(({ field, label, required }, index) => {
          const isActive = activeIndex === index;
          const previewUrl = articleImageUrl(input[field]);
          const hasValue = !!input[field].trim();
          return (
            <Field
              key={field}
              data-active={isActive ? "true" : "false"}
              className="article-cover-slot-detail"
            >
              <div className="article-cover-detail-head">
                <FieldLabel htmlFor={`cms-${field}`}>
                  {required ? `${label} *` : label}
                </FieldLabel>
                <div className="article-cover-detail-actions">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={locked || !previewUrl}
                    onClick={() => {
                      if (previewUrl) onPreview(previewUrl);
                    }}
                  >
                    <EyeIcon data-icon="inline-start" />
                    原图
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={locked}
                    onClick={() => fileInputs.current[index]?.click()}
                  >
                    <UploadIcon data-icon="inline-start" />
                    {hasValue ? "更换" : "上传"}
                  </Button>
                </div>
              </div>
              <Input
                ref={(node) => {
                  textInputs.current[index] = node;
                }}
                id={`cms-${field}`}
                className="font-mono text-xs"
                value={input[field]}
                placeholder="输入图片地址，或聚焦后 Ctrl+V 粘贴图片"
                onFocus={() => setActiveIndex(index)}
                onChange={(event) =>
                  onChange({ ...input, [field]: event.target.value })
                }
                onPaste={(event) => onPasteImage(event, field)}
              />
              <Input
                ref={(node) => {
                  fileInputs.current[index] = node;
                }}
                className="sr-only"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                aria-label={`上传文章图片 ${index + 1}`}
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = "";
                  setActiveIndex(index);
                  onSelectFile(file, field);
                }}
              />
            </Field>
          );
        })}
        <p className="article-cover-hint">
          支持静态 JPG / PNG / WebP（≤ 20
          MiB）；选择或粘贴图片将先进入本地图片处理器，确认后上传。
        </p>
      </div>
    </section>
  );
}
