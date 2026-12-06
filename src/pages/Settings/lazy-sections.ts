import { lazy } from "react";

export const HarvestSettings = lazy(() =>
  import("@/features/import/HarvestSettings").then((m) => ({
    default: m.HarvestSettings,
  })),
);

export const ImagePresetSettings = lazy(() =>
  import("@/features/image-presets/ImagePresetSettings").then((m) => ({
    default: m.ImagePresetSettings,
  })),
);

export const ModelSettings = lazy(() =>
  import("@/features/ai/ModelSettings").then((m) => ({
    default: m.ModelSettings,
  })),
);

export const TemplateSettings = lazy(() =>
  import("@/features/ai/TemplateSettings").then((m) => ({
    default: m.TemplateSettings,
  })),
);
