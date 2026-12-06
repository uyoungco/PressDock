use crate::{
    cms::CmsService,
    error::CommandError,
    imaging::{self, ExportMeta, Format, ImageJobs, InspectMeta, ProcessMeta},
};
use serde::{Serialize, de::DeserializeOwned};
use std::sync::Arc;
use tauri::{
    State,
    ipc::{InvokeBody, Request, Response},
};
use tauri_plugin_dialog::DialogExt;

fn decode_request_meta<'a, T: DeserializeOwned>(
    request: &'a Request<'a>,
) -> Result<imaging::RawImageRequest<'a, T>, CommandError> {
    match request.body() {
        InvokeBody::Raw(bytes) => Ok(imaging::decode_frame_request::<T>(bytes.as_slice())?),
        InvokeBody::Json(value) => Ok(imaging::decode_json_meta::<T>(value)?),
    }
}

fn encode_non_empty_frame<T: Serialize>(meta: &T, payload: &[u8]) -> Result<Vec<u8>, CommandError> {
    if payload.is_empty() {
        return Err(imaging::invalid("图片处理结果为空").into());
    }
    Ok(imaging::encode_frame(meta, payload)?)
}

#[tauri::command]
pub async fn image_inspect(
    request: Request<'_>,
    jobs: State<'_, Arc<ImageJobs>>,
    cms: State<'_, CmsService>,
) -> Result<Response, CommandError> {
    let generation = cms.authorize().await?;
    let parsed = decode_request_meta::<InspectMeta>(&request)?;
    // 先解析轻量元数据并登记任务，取得并发许可后再把大载荷拷贝/解码移出异步线程。
    let guard = jobs.begin(parsed.meta.job_id.clone())?;
    let permit = jobs.permit(&guard.cancel).await?;
    let (meta, bytes) = imaging::decode_parts_blocking(parsed, &guard.flag)?;
    let mime_type = meta.mime_type;
    let (mut result_meta, preview_bytes, decoded) = jobs
        .run_with_permit(&guard, permit, move |cancel| {
            imaging::inspect_bytes(&bytes, &mime_type, cancel)
        })
        .await?;
    // 在会话锁内原子校验代际与取消标记后再写原图缓存，杜绝登出或关窗取消把旧图写回缓存。
    let source_id = cms
        .run_if_generation(generation, || {
            imaging::check(&guard.flag)?;
            Ok::<_, imaging::ImageError>(jobs.cache_source(generation, decoded))
        })
        .await??;
    result_meta.source_id = Some(source_id);
    let frame = encode_non_empty_frame(&result_meta, &preview_bytes)?;
    Ok(Response::new(frame))
}

#[tauri::command]
pub async fn image_process(
    request: Request<'_>,
    jobs: State<'_, Arc<ImageJobs>>,
    cms: State<'_, CmsService>,
) -> Result<Response, CommandError> {
    let generation = cms.authorize().await?;
    let parsed = decode_request_meta::<ProcessMeta>(&request)?;
    let guard = jobs.begin(parsed.meta.job_id.clone())?;
    let cached = parsed
        .meta
        .source_id
        .as_deref()
        .and_then(|id| jobs.get_source(generation, id));
    let has_payload = !parsed.is_empty();
    if cached.is_none() && !has_payload {
        return Err(imaging::cache_miss().into());
    }
    let permit = jobs.permit(&guard.cancel).await?;
    let (meta, raw_bytes) = if has_payload {
        let (meta, bytes) = imaging::decode_parts_blocking(parsed, &guard.flag)?;
        (meta, Some(bytes))
    } else {
        (parsed.meta, None)
    };
    let (mut output_meta, encoded, newly_decoded) = jobs
        .run_with_permit(&guard, permit, move |cancel| {
            imaging::process_bytes(meta, raw_bytes, cached, cancel)
        })
        .await?;
    // 缓存失效重传解码后自动回填原图缓存并返回新 sourceId，后续调参直接复用。
    if let Some(decoded) = newly_decoded {
        let source_id = cms
            .run_if_generation(generation, || {
                imaging::check(&guard.flag)?;
                Ok::<_, imaging::ImageError>(jobs.cache_source(generation, decoded))
            })
            .await??;
        output_meta.source_id = Some(source_id);
    } else {
        cms.ensure_generation(generation).await?;
        imaging::check(&guard.flag)?;
    }
    let frame = encode_non_empty_frame(&output_meta, &encoded)?;
    Ok(Response::new(frame))
}

#[tauri::command]
pub fn image_cancel(job_id: String, jobs: State<'_, Arc<ImageJobs>>) {
    jobs.cancel(&job_id);
}

#[tauri::command]
pub fn image_release(source_id: Option<String>, jobs: State<'_, Arc<ImageJobs>>) {
    match source_id {
        Some(id) => jobs.release_source(&id),
        None => jobs.clear_sources(),
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportResult {
    saved: bool,
    file_name: Option<String>,
}

#[tauri::command]
pub async fn image_export(
    request: Request<'_>,
    app: tauri::AppHandle,
    cms: State<'_, CmsService>,
    jobs: State<'_, Arc<ImageJobs>>,
) -> Result<ExportResult, CommandError> {
    let generation = cms.authorize().await?;
    let parsed = decode_request_meta::<ExportMeta>(&request)?;
    let ExportMeta {
        job_id,
        mime_type,
        format,
        file_name,
    } = parsed.meta.clone();
    if file_name.is_empty() || file_name.len() > 255 || file_name.contains(['/', '\\', ':', '\0']) {
        return Err(imaging::invalid("导出文件名无效").into());
    }
    // 在解码载荷与打开系统保存对话框前登记任务并取得并发许可，提前取消直接中止且不阻塞异步线程。
    let guard = jobs.begin(job_id)?;
    let permit = jobs.permit(&guard.cancel).await?;
    let (_, bytes) = imaging::decode_parts_blocking(parsed, &guard.flag)?;
    let bytes = jobs
        .run_with_permit(&guard, permit, move |cancel| {
            imaging::validate_export_bytes(&bytes, &mime_type, format, cancel)?;
            Ok(bytes)
        })
        .await?;
    cms.ensure_generation(generation).await?;
    imaging::check(&guard.flag)?;
    let selected = tauri::async_runtime::spawn_blocking(move || {
        app.dialog()
            .file()
            .set_title("图片另存为")
            .set_file_name(file_name)
            .add_filter("图片", &[format.extension()])
            .blocking_save_file()
    })
    .await
    .map_err(|_| imaging::invalid("无法打开保存对话框"))?;
    let Some(selected) = selected else {
        return Ok(ExportResult {
            saved: false,
            file_name: None,
        });
    };
    imaging::check(&guard.flag)?;
    cms.ensure_generation(generation).await?;
    #[cfg(target_os = "android")]
    {
        use base64::Engine;
        let uri = match selected {
            tauri_plugin_dialog::FilePath::Url(uri) if uri.scheme() == "content" => uri.to_string(),
            _ => return Err(imaging::invalid("保存位置无效").into()),
        };
        let data = base64::engine::general_purpose::STANDARD.encode(bytes);
        #[derive(serde::Deserialize)]
        #[serde(rename_all = "camelCase")]
        struct Saved {
            file_name: String,
        }
        let saved = tauri::async_runtime::spawn_blocking(move || {
            crate::platform::call::<Saved>(
                "writeDocument",
                serde_json::json!({"uri":uri,"data":data}),
            )
        })
        .await
        .map_err(|_| imaging::invalid("图片保存失败"))?
        .map_err(|_| imaging::invalid("图片保存失败"))?;
        return Ok(ExportResult {
            saved: true,
            file_name: Some(saved.file_name),
        });
    }
    #[cfg(not(target_os = "android"))]
    {
        let mut path = selected
            .into_path()
            .map_err(|_| imaging::invalid("保存位置无效"))?;
        if path.extension().is_none() {
            path.set_extension(format.extension());
        }
        let extension = path
            .extension()
            .and_then(|v| v.to_str())
            .unwrap_or_default()
            .to_ascii_lowercase();
        if extension != format.extension() && !(format == Format::Jpeg && extension == "jpeg") {
            return Err(imaging::invalid("文件扩展名必须与输出图片格式一致").into());
        }
        let file_name = path
            .file_name()
            .map(|name| name.to_string_lossy().into_owned());
        let flag = guard.flag.clone();
        tauri::async_runtime::spawn_blocking(move || {
            imaging::check(&flag)?;
            imaging::write_new(&path, &bytes, &flag)
        })
        .await
        .map_err(|_| imaging::invalid("图片保存失败"))??;
        Ok(ExportResult {
            saved: true,
            file_name,
        })
    }
}
