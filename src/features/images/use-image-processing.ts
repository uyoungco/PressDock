import { useEffect, useReducer, useRef } from "react";
import type { PercentCrop } from "react-image-crop";
import type { EditableImageSettings } from "./CompactImageEditor";
import {
  MAX_IMAGE_SIZE,
  imageSizeSchema,
  type ImageInspection,
  type ImageProcessorPreset,
} from "./model";
import { imageService } from "./service";

type Processed = Awaited<ReturnType<typeof imageService.process>>;
type Preview =
  | { status: "idle" }
  | { status: "processing" }
  | { status: "error"; message: string }
  | { status: "ready"; processed: Processed; showingResult: boolean };

type State = {
  settings: EditableImageSettings;
  crop: PercentCrop;
  zoom: number | null;
  preview: Preview;
};

type Action =
  | { type: "reset"; state: State }
  | {
      type: "settings";
      change: Partial<EditableImageSettings>;
      info: ImageInspection;
    }
  | { type: "crop"; crop: PercentCrop }
  | { type: "preview"; preview: Preview }
  | { type: "view"; showingResult: boolean }
  | { type: "zoom"; zoom: number | null };

function initialCrop(
  width: number,
  height: number,
  aspect?: number,
): PercentCrop {
  let w = 100,
    h = 100;
  if (aspect) {
    if (width / height > aspect) w = ((height * aspect) / width) * 100;
    else h = (width / aspect / height) * 100;
  }
  return { unit: "%", x: (100 - w) / 2, y: (100 - h) / 2, width: w, height: h };
}

function initialState(
  info: ImageInspection,
  preset: ImageProcessorPreset,
): State {
  return {
    settings: {
      format: preset.format ?? info.format,
      width: String(preset.size?.width ?? info.width),
      height: String(preset.size?.height ?? info.height),
      resize: Boolean(preset.size),
      cropping: Boolean(preset.size),
      maxKiB:
        preset.maxBytes === undefined ? "" : String(preset.maxBytes / 1024),
      quality: 90,
    },
    crop: initialCrop(
      info.width,
      info.height,
      preset.size ? preset.size.width / preset.size.height : undefined,
    ),
    zoom: null,
    preview: { status: "idle" },
  };
}

function reduce(state: State, action: Action): State {
  switch (action.type) {
    case "reset":
      return action.state;
    case "settings": {
      const { change, info } = action;
      const settings = {
        ...state.settings,
        ...change,
        cropping:
          change.cropping ?? (change.resize ? true : state.settings.cropping),
      };
      let crop =
        change.cropping === undefined
          ? state.crop
          : initialCrop(info.width, info.height);
      if (
        change.width !== undefined ||
        change.height !== undefined ||
        change.resize
      ) {
        const width = Number(settings.width);
        const height = Number(settings.height);
        if (width > 0 && height > 0)
          crop = initialCrop(info.width, info.height, width / height);
      }
      return { ...state, settings, crop, preview: { status: "idle" } };
    }
    case "crop":
      return { ...state, crop: action.crop, preview: { status: "idle" } };
    case "preview":
      return {
        ...state,
        preview: action.preview,
        zoom: action.preview.status === "ready" ? null : state.zoom,
      };
    case "view":
      return state.preview.status === "ready"
        ? {
            ...state,
            zoom: null,
            preview: { ...state.preview, showingResult: action.showingResult },
          }
        : { ...state, zoom: null };
    case "zoom":
      return { ...state, zoom: action.zoom };
  }
}

export function useImageProcessing(
  image: Blob,
  info: ImageInspection,
  preset: ImageProcessorPreset,
) {
  const [state, dispatch] = useReducer(reduce, null, () =>
    initialState(info, preset),
  );
  const { settings, crop, zoom, preview } = state;
  const { resize, width, height, maxKiB, cropping, format, quality } = settings;
  const operation = useRef<AbortController | null>(null);
  const version = useRef(0);
  useEffect(
    () => () => {
      version.current += 1;
      operation.current?.abort();
      operation.current = null;
    },
    [],
  );

  function cancelOperation() {
    version.current += 1;
    operation.current?.abort();
    operation.current = null;
  }

  function changeSettings(change: Partial<EditableImageSettings>) {
    cancelOperation();
    dispatch({ type: "settings", change, info });
  }

  function setPreview(next: Preview) {
    dispatch({ type: "preview", preview: next });
  }

  async function process() {
    if (operation.current) return;
    const size = resize
      ? { width: Number(width), height: Number(height) }
      : undefined;
    if (size && !imageSizeSchema.safeParse(size).success) {
      setPreview({
        status: "error",
        message:
          "请输入有效的整数宽高：单边最多 16384 像素，总像素最多 2400 万",
      });
      return;
    }
    const maxBytes =
      preset.maxBytes ??
      (maxKiB.trim() === "" ? undefined : Math.round(Number(maxKiB) * 1024));
    if (
      maxBytes !== undefined &&
      (!Number.isSafeInteger(maxBytes) ||
        maxBytes <= 0 ||
        maxBytes > MAX_IMAGE_SIZE)
    ) {
      setPreview({
        status: "error",
        message: "体积上限需大于零且不超过 20480 KiB",
      });
      return;
    }
    const selection = cropping ? crop : initialCrop(info.width, info.height);
    const controller = new AbortController();
    const current = ++version.current;
    operation.current = controller;
    setPreview({ status: "processing" });
    try {
      const processed = await imageService.process(
        image,
        {
          crop: {
            x: selection.x / 100,
            y: selection.y / 100,
            width: selection.width / 100,
            height: selection.height / 100,
          },
          size,
          format,
          maxBytes,
          quality,
        },
        preset,
        controller.signal,
      );
      if (version.current === current && !controller.signal.aborted) {
        setPreview({ status: "ready", processed, showingResult: true });
      }
    } catch (reason) {
      if (version.current === current && !controller.signal.aborted) {
        setPreview({
          status: "error",
          message: reason instanceof Error ? reason.message : "图片处理失败",
        });
      }
    } finally {
      if (version.current === current) operation.current = null;
    }
  }

  return {
    settings,
    crop,
    zoom,
    processed: preview.status === "ready" ? preview.processed : null,
    resultView: preview.status === "ready" && preview.showingResult,
    busy: preview.status === "processing",
    error: preview.status === "error" ? preview.message : null,
    changeSettings,
    changeDimension: (axis: "width" | "height", value: string) =>
      changeSettings({ [axis]: value }),
    changeCrop: (crop: PercentCrop) => {
      cancelOperation();
      dispatch({ type: "crop", crop });
    },
    invalidate: () => {
      cancelOperation();
      setPreview({ status: "idle" });
    },
    reset: () => {
      cancelOperation();
      dispatch({ type: "reset", state: initialState(info, preset) });
    },
    setZoom: (zoom: number | null) => dispatch({ type: "zoom", zoom }),
    showResult: (showingResult: boolean) =>
      dispatch({ type: "view", showingResult }),
    process,
  };
}
