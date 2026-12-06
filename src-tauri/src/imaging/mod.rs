//! Local image processing. Originals and encoded results never enter persistent storage.
mod codec;
#[cfg(test)]
mod tests;

use base64::{Engine, engine::general_purpose::STANDARD};
use serde::{Deserialize, Serialize, de::DeserializeOwned};
use std::{
    collections::{HashMap, HashSet, VecDeque},
    sync::{
        Arc, Mutex,
        atomic::{AtomicBool, Ordering},
    },
};
use tokio::sync::{Notify, Semaphore};

pub const MAX_BYTES: usize = 20 * 1024 * 1024;
pub const MAX_PIXELS: u64 = 24_000_000;
pub const MAX_SIDE: u32 = 16_384;
const MAX_FRAME_META_BYTES: usize = 64 * 1024;
pub type Result<T> = std::result::Result<T, ImageError>;

/// 将轻量 JSON 元数据与原始图片字节编码为二进制帧：`[4B big-endian meta_len][meta_json][payload]`。
pub fn encode_frame<T: Serialize>(meta: &T, payload: &[u8]) -> Result<Vec<u8>> {
    let meta_bytes = serde_json::to_vec(meta).map_err(|_| invalid("图片元数据序列化失败"))?;
    if meta_bytes.len() > MAX_FRAME_META_BYTES {
        return Err(invalid("图片元数据超出限制"));
    }
    let mut frame = Vec::with_capacity(4 + meta_bytes.len() + payload.len());
    frame.extend_from_slice(&(meta_bytes.len() as u32).to_be_bytes());
    frame.extend_from_slice(&meta_bytes);
    frame.extend_from_slice(payload);
    Ok(frame)
}

/// 解码前端发来的二进制帧并校验元数据与图片字节上限。
pub fn decode_frame<T: DeserializeOwned>(raw: &[u8]) -> Result<(T, &[u8])> {
    if raw.len() < 4 {
        return Err(invalid("图片请求数据不完整"));
    }
    let meta_len = u32::from_be_bytes([raw[0], raw[1], raw[2], raw[3]]) as usize;
    if meta_len == 0 || meta_len > MAX_FRAME_META_BYTES || raw.len() < 4 + meta_len {
        return Err(invalid("图片请求元数据无效"));
    }
    let payload = &raw[4 + meta_len..];
    if payload.len() > MAX_BYTES {
        return Err(invalid("请选择不超过 20 MiB 的图片"));
    }
    let meta: T =
        serde_json::from_slice(&raw[4..4 + meta_len]).map_err(|_| invalid("图片请求参数无效"))?;
    Ok((meta, payload))
}

/// 延迟解码的图片请求载荷：先快速解析轻量元数据并登记任务，再在取消检查保护下拷贝或解码大字节体。
pub enum DeferredPayload<'a> {
    Empty,
    RawSlice(&'a [u8]),
    Base64(&'a str),
    JsonByteArray(&'a [serde_json::Value]),
}

pub struct RawImageRequest<'a, T> {
    pub meta: T,
    payload: DeferredPayload<'a>,
}

impl<'a, T> RawImageRequest<'a, T> {
    pub fn is_empty(&self) -> bool {
        match &self.payload {
            DeferredPayload::Empty => true,
            DeferredPayload::RawSlice(bytes) => bytes.is_empty(),
            DeferredPayload::Base64(data) => data.is_empty(),
            DeferredPayload::JsonByteArray(items) => items.is_empty(),
        }
    }

    pub fn into_parts(self, cancel: &AtomicBool) -> Result<(T, Vec<u8>)> {
        let meta = self.meta;
        let bytes = RawImageRequest {
            meta: (),
            payload: self.payload,
        }
        .into_bytes(cancel)?;
        Ok((meta, bytes))
    }

    pub fn into_bytes(self, cancel: &AtomicBool) -> Result<Vec<u8>> {
        check(cancel)?;
        let bytes = match self.payload {
            DeferredPayload::Empty => Vec::new(),
            DeferredPayload::RawSlice(slice) => {
                if slice.len() > MAX_BYTES {
                    return Err(invalid("请选择不超过 20 MiB 的图片"));
                }
                slice.to_vec()
            }
            DeferredPayload::Base64(data) => {
                if data.is_empty() {
                    Vec::new()
                } else {
                    if data.len() > 4 * MAX_BYTES.div_ceil(3) {
                        return Err(invalid("请选择不超过 20 MiB 的图片"));
                    }
                    let decoded = STANDARD
                        .decode(data)
                        .map_err(|_| invalid("图片数据不完整"))?;
                    if decoded.len() > MAX_BYTES {
                        return Err(invalid("请选择不超过 20 MiB 的图片"));
                    }
                    decoded
                }
            }
            DeferredPayload::JsonByteArray(items) => {
                if items.len() > MAX_BYTES {
                    return Err(invalid("请选择不超过 20 MiB 的图片"));
                }
                let mut raw = Vec::with_capacity(items.len());
                for (index, item) in items.iter().enumerate() {
                    if index & 0x3fff == 0 {
                        check(cancel)?;
                    }
                    let byte = item
                        .as_u64()
                        .and_then(|v| u8::try_from(v).ok())
                        .ok_or_else(|| invalid("图片请求数据无效"))?;
                    raw.push(byte);
                }
                raw
            }
        };
        check(cancel)?;
        Ok(bytes)
    }
}

/// 在取得并发许可后执行大载荷拷贝或 Base64 解码：多线程运行时移出异步工作线程，不阻塞其他 IPC。
pub fn decode_parts_blocking<T>(
    request: RawImageRequest<'_, T>,
    cancel: &AtomicBool,
) -> Result<(T, Vec<u8>)> {
    check(cancel)?;
    if tokio::runtime::Handle::try_current()
        .is_ok_and(|handle| handle.runtime_flavor() == tokio::runtime::RuntimeFlavor::MultiThread)
    {
        tokio::task::block_in_place(|| request.into_parts(cancel))
    } else {
        request.into_parts(cancel)
    }
}

/// 解析二进制帧元数据，延迟载荷拷贝到任务登记之后。
pub fn decode_frame_request<'a, T: DeserializeOwned>(
    raw: &'a [u8],
) -> Result<RawImageRequest<'a, T>> {
    let (meta, payload) = decode_frame::<T>(raw)?;
    Ok(RawImageRequest {
        meta,
        payload: if payload.is_empty() {
            DeferredPayload::Empty
        } else {
            DeferredPayload::RawSlice(payload)
        },
    })
}

/// 解析 JSON 请求元数据（兼容 Android postMessage 对象与降级字节数组），延迟载荷解码到任务登记之后。
pub fn decode_json_meta<'a, T: DeserializeOwned>(
    value: &'a serde_json::Value,
) -> Result<RawImageRequest<'a, T>> {
    match value {
        serde_json::Value::Object(map) => {
            for key in map.keys() {
                if key != "meta" && key != "dataBase64" {
                    return Err(invalid("图片请求参数无效"));
                }
            }
            let meta_value = map.get("meta").ok_or_else(|| invalid("图片请求参数无效"))?;
            let meta: T = serde_json::from_value(meta_value.clone())
                .map_err(|_| invalid("图片请求参数无效"))?;
            let payload = match map.get("dataBase64") {
                None | Some(serde_json::Value::Null) => DeferredPayload::Empty,
                Some(serde_json::Value::String(data)) if data.is_empty() => DeferredPayload::Empty,
                Some(serde_json::Value::String(data)) => DeferredPayload::Base64(data.as_str()),
                Some(_) => return Err(invalid("图片请求参数无效")),
            };
            Ok(RawImageRequest { meta, payload })
        }
        serde_json::Value::Array(items) => {
            if items.len() < 4 {
                return Err(invalid("图片请求数据不完整"));
            }
            if items.len() > 4 + MAX_FRAME_META_BYTES + MAX_BYTES {
                return Err(invalid("请选择不超过 20 MiB 的图片"));
            }
            let mut header = [0u8; 4];
            for (slot, item) in header.iter_mut().zip(items.iter().take(4)) {
                *slot = item
                    .as_u64()
                    .and_then(|v| u8::try_from(v).ok())
                    .ok_or_else(|| invalid("图片请求数据无效"))?;
            }
            let meta_len = u32::from_be_bytes(header) as usize;
            if meta_len == 0 || meta_len > MAX_FRAME_META_BYTES || items.len() < 4 + meta_len {
                return Err(invalid("图片请求元数据无效"));
            }
            let payload_items = &items[4 + meta_len..];
            if payload_items.len() > MAX_BYTES {
                return Err(invalid("请选择不超过 20 MiB 的图片"));
            }
            let mut meta_bytes = Vec::with_capacity(meta_len);
            for item in &items[4..4 + meta_len] {
                let byte = item
                    .as_u64()
                    .and_then(|v| u8::try_from(v).ok())
                    .ok_or_else(|| invalid("图片请求数据无效"))?;
                meta_bytes.push(byte);
            }
            let meta: T =
                serde_json::from_slice(&meta_bytes).map_err(|_| invalid("图片请求参数无效"))?;
            Ok(RawImageRequest {
                meta,
                payload: if payload_items.is_empty() {
                    DeferredPayload::Empty
                } else {
                    DeferredPayload::JsonByteArray(payload_items)
                },
            })
        }
        _ => Err(invalid("图片请求参数无效")),
    }
}

/// 兼容 Android postMessage JSON 通道及桌面 custom-protocol 降级后的字节数组。
#[cfg(test)]
pub fn decode_json_request<T: DeserializeOwned>(value: &serde_json::Value) -> Result<(T, Vec<u8>)> {
    let request = decode_json_meta::<T>(value)?;
    let flag = AtomicBool::new(false);
    let meta = request.meta;
    let payload = request.payload;
    let bytes = RawImageRequest { meta: (), payload }.into_bytes(&flag)?;
    Ok((meta, bytes))
}

pub fn validate_input_bytes(bytes: &[u8], mime_type: &str) -> Result<Format> {
    if bytes.is_empty() || bytes.len() > MAX_BYTES {
        return Err(invalid("请选择不超过 20 MiB 的图片"));
    }
    let format = codec::identify(bytes)?;
    if !mime_type.is_empty() && mime_type != format.mime() {
        return Err(invalid("图片 MIME 与实际文件格式不一致"));
    }
    Ok(format)
}

#[derive(Debug, thiserror::Error)]
#[error("{message}")]
pub struct ImageError {
    pub code: &'static str,
    pub message: String,
}
pub fn invalid(message: impl Into<String>) -> ImageError {
    ImageError {
        code: "IMAGE_INVALID",
        message: message.into(),
    }
}
pub fn cache_miss() -> ImageError {
    ImageError {
        code: "IMAGE_CACHE_MISS",
        message: "原图缓存已失效，正在重新读取原图".into(),
    }
}
pub fn cancelled() -> ImageError {
    ImageError {
        code: "IMAGE_CANCELLED",
        message: "图片处理已取消".into(),
    }
}
pub fn check(cancel: &AtomicBool) -> Result<()> {
    if cancel.load(Ordering::Relaxed) {
        Err(cancelled())
    } else {
        Ok(())
    }
}

#[derive(Clone, Copy, Debug, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Format {
    Jpeg,
    Png,
    Webp,
}
impl Format {
    pub fn mime(self) -> &'static str {
        match self {
            Self::Jpeg => "image/jpeg",
            Self::Png => "image/png",
            Self::Webp => "image/webp",
        }
    }
    pub fn extension(self) -> &'static str {
        match self {
            Self::Jpeg => "jpg",
            Self::Png => "png",
            Self::Webp => "webp",
        }
    }
    pub fn image_format(self) -> image::ImageFormat {
        match self {
            Self::Jpeg => image::ImageFormat::Jpeg,
            Self::Png => image::ImageFormat::Png,
            Self::Webp => image::ImageFormat::WebP,
        }
    }
}

#[cfg(any(test, feature = "android-demo"))]
#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Input {
    pub data_base64: String,
    pub mime_type: String,
}
#[cfg(any(test, feature = "android-demo"))]
impl Input {
    pub fn bytes(&self) -> Result<Vec<u8>> {
        if self.data_base64.len() > 4 * MAX_BYTES.div_ceil(3) {
            return Err(invalid("请选择不超过 20 MiB 的图片"));
        }
        let bytes = STANDARD
            .decode(&self.data_base64)
            .map_err(|_| invalid("图片数据不完整"))?;
        validate_input_bytes(&bytes, &self.mime_type)?;
        Ok(bytes)
    }
}

#[derive(Clone, Copy, Debug, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct Size {
    pub width: u32,
    pub height: u32,
}
impl Size {
    pub fn validate(self) -> Result<Self> {
        if self.width == 0
            || self.height == 0
            || self.width > MAX_SIDE
            || self.height > MAX_SIDE
            || u64::from(self.width) * u64::from(self.height) > MAX_PIXELS
        {
            return Err(invalid(
                "图片宽高需为正整数，单边不超过 16384 像素，总像素不超过 2400 万",
            ));
        }
        Ok(self)
    }
}
#[derive(Clone, Copy, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Crop {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}
impl Crop {
    pub fn pixels(self, size: Size) -> Result<(u32, u32, u32, u32)> {
        if ![self.x, self.y, self.width, self.height]
            .iter()
            .all(|v| v.is_finite())
            || self.x < 0.0
            || self.y < 0.0
            || self.width <= 0.0
            || self.height <= 0.0
            || self.x + self.width > 1.000001
            || self.y + self.height > 1.000001
        {
            return Err(invalid("裁剪区域必须位于图片内且宽高大于零"));
        }
        let x = (self.x * f64::from(size.width)).round() as u32;
        let y = (self.y * f64::from(size.height)).round() as u32;
        let right = ((self.x + self.width) * f64::from(size.width)).round() as u32;
        let bottom = ((self.y + self.height) * f64::from(size.height)).round() as u32;
        let w = right.min(size.width).saturating_sub(x);
        let h = bottom.min(size.height).saturating_sub(y);
        if w == 0 || h == 0 {
            return Err(invalid("裁剪区域至少需要一个原图像素"));
        }
        Ok((x, y, w, h))
    }
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct InspectMeta {
    pub job_id: String,
    #[serde(default)]
    pub mime_type: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ProcessMeta {
    pub job_id: String,
    #[serde(default)]
    pub source_id: Option<String>,
    #[serde(default)]
    pub mime_type: String,
    pub crop: Crop,
    pub size: Option<Size>,
    pub format: Format,
    pub max_bytes: Option<usize>,
    pub quality: u8,
}

#[derive(Clone, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ExportMeta {
    pub job_id: String,
    #[serde(default)]
    pub mime_type: String,
    pub format: Format,
    pub file_name: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct InspectionMeta {
    pub width: u32,
    pub height: u32,
    pub format: Format,
    pub byte_size: usize,
    pub preview_mime_type: &'static str,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub source_id: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OutputMeta {
    pub width: u32,
    pub height: u32,
    pub format: Format,
    pub mime_type: &'static str,
    pub byte_size: usize,
    pub quality: Option<u8>,
    pub lossy: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub source_id: Option<String>,
}

#[cfg(test)]
#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ProcessRequest {
    pub job_id: String,
    #[serde(default)]
    pub source_id: Option<String>,
    #[serde(default)]
    pub input: Option<Input>,
    pub crop: Crop,
    pub size: Option<Size>,
    pub format: Format,
    pub max_bytes: Option<usize>,
    pub quality: u8,
}
#[cfg(test)]
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Inspection {
    pub width: u32,
    pub height: u32,
    pub format: Format,
    pub byte_size: usize,
    pub preview_base64: String,
    pub preview_mime_type: &'static str,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub source_id: Option<String>,
}
#[cfg(test)]
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Output {
    pub width: u32,
    pub height: u32,
    pub format: Format,
    pub mime_type: &'static str,
    pub byte_size: usize,
    pub data_base64: String,
    pub quality: Option<u8>,
    pub lossy: bool,
}

// 仅在进程内存中保留最近已解码原图，按登录代际隔离，避免调整参数时反复传输和解码 20 MiB 原图。
const MAX_CACHED_SOURCES: usize = 2;

#[derive(Default)]
struct SourceCache {
    generation: u64,
    entries: HashMap<String, Arc<image::DynamicImage>>,
    order: VecDeque<String>,
}
impl SourceCache {
    fn put(&mut self, generation: u64, image: image::DynamicImage) -> String {
        if self.generation != generation {
            self.entries.clear();
            self.order.clear();
            self.generation = generation;
        }
        let id = uuid::Uuid::new_v4().to_string();
        self.entries.insert(id.clone(), Arc::new(image));
        self.order.push_back(id.clone());
        while self.entries.len() > MAX_CACHED_SOURCES {
            let Some(oldest) = self.order.pop_front() else {
                break;
            };
            self.entries.remove(&oldest);
        }
        id
    }
    fn get(&self, generation: u64, id: &str) -> Option<Arc<image::DynamicImage>> {
        if self.generation != generation {
            return None;
        }
        self.entries.get(id).cloned()
    }
    fn remove(&mut self, id: &str) {
        if self.entries.remove(id).is_some() {
            self.order.retain(|item| item != id);
        }
    }
    fn clear(&mut self) {
        self.entries.clear();
        self.order.clear();
    }
    #[cfg(test)]
    fn len(&self) -> usize {
        self.entries.len()
    }
}

pub struct JobCancel {
    pub flag: Arc<AtomicBool>,
    notify: Arc<Notify>,
}
impl JobCancel {
    fn new() -> Self {
        Self {
            flag: Arc::new(AtomicBool::new(false)),
            notify: Arc::new(Notify::new()),
        }
    }
    fn trigger(&self) {
        self.flag.store(true, Ordering::Relaxed);
        self.notify.notify_waiters();
    }
}

const MAX_EARLY_CANCELS: usize = 128;

#[derive(Default)]
struct JobRegistry {
    active: HashMap<String, Arc<JobCancel>>,
    early_cancelled: HashSet<String>,
    early_order: VecDeque<String>,
}
impl JobRegistry {
    fn cancel(&mut self, id: &str) {
        if let Some(cancel) = self.active.get(id) {
            cancel.trigger();
            return;
        }
        // 任务尚未登记就收到取消时记录有界墓碑，防止后续 begin 忽略本次取消。
        if uuid::Uuid::parse_str(id).is_ok() && self.early_cancelled.insert(id.to_string()) {
            self.early_order.push_back(id.to_string());
            while self.early_order.len() > MAX_EARLY_CANCELS {
                if let Some(oldest) = self.early_order.pop_front() {
                    self.early_cancelled.remove(&oldest);
                }
            }
        }
    }
    fn begin(&mut self, id: &str) -> Result<Arc<JobCancel>> {
        if uuid::Uuid::parse_str(id).is_err() {
            return Err(invalid("图片任务标识无效"));
        }
        if self.early_cancelled.remove(id) {
            self.early_order.retain(|item| item != id);
            return Err(cancelled());
        }
        if self.active.contains_key(id) || self.active.len() >= 8 {
            return Err(invalid("图片任务繁忙，请稍后重试"));
        }
        let cancel = Arc::new(JobCancel::new());
        self.active.insert(id.to_string(), cancel.clone());
        Ok(cancel)
    }
    fn remove(&mut self, id: &str) {
        self.active.remove(id);
    }
}

pub struct ImageJobs {
    jobs: Mutex<JobRegistry>,
    permits: Arc<Semaphore>,
    sources: Mutex<SourceCache>,
}
pub struct JobGuard {
    id: String,
    jobs: Arc<ImageJobs>,
    pub flag: Arc<AtomicBool>,
    pub cancel: Arc<JobCancel>,
}
impl Drop for JobGuard {
    fn drop(&mut self) {
        self.cancel.trigger();
        self.jobs
            .jobs
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .remove(&self.id);
    }
}
impl Default for ImageJobs {
    fn default() -> Self {
        Self {
            jobs: Mutex::new(JobRegistry::default()),
            permits: Arc::new(Semaphore::new(1)),
            sources: Mutex::new(SourceCache::default()),
        }
    }
}
impl ImageJobs {
    pub fn cancel(&self, id: &str) {
        self.jobs
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .cancel(id);
    }
    pub fn cache_source(&self, generation: u64, image: image::DynamicImage) -> String {
        self.sources
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .put(generation, image)
    }
    pub fn get_source(&self, generation: u64, id: &str) -> Option<Arc<image::DynamicImage>> {
        self.sources
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .get(generation, id)
    }
    pub fn release_source(&self, id: &str) {
        self.sources
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .remove(id);
    }
    pub fn clear_sources(&self) {
        self.sources
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .clear();
    }
    #[cfg(test)]
    pub fn cached_source_count(&self) -> usize {
        self.sources.lock().unwrap_or_else(|e| e.into_inner()).len()
    }
    pub fn begin(self: &Arc<Self>, id: String) -> Result<JobGuard> {
        let cancel = self
            .jobs
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .begin(&id)?;
        Ok(JobGuard {
            id,
            jobs: self.clone(),
            flag: cancel.flag.clone(),
            cancel,
        })
    }
    pub async fn permit(&self, cancel: &JobCancel) -> Result<tokio::sync::OwnedSemaphorePermit> {
        check(&cancel.flag)?;
        let notified = cancel.notify.notified();
        tokio::pin!(notified);
        notified.as_mut().enable();
        check(&cancel.flag)?;
        tokio::select! {
            biased;
            () = &mut notified => Err(cancelled()),
            permit = self.permits.clone().acquire_owned() => {
                let permit = permit.map_err(|_| cancelled())?;
                check(&cancel.flag)?;
                Ok(permit)
            }
        }
    }
    pub async fn run_with_permit<T: Send + 'static>(
        &self,
        guard: &JobGuard,
        permit: tokio::sync::OwnedSemaphorePermit,
        work: impl FnOnce(&AtomicBool) -> Result<T> + Send + 'static,
    ) -> Result<T> {
        let flag = guard.flag.clone();
        let output = tauri::async_runtime::spawn_blocking(move || {
            let _permit = permit;
            check(&flag)?;
            let result = work(&flag)?;
            check(&flag)?;
            Ok(result)
        })
        .await
        .map_err(|_| invalid("图片处理失败，请尝试其他图片"))??;
        Ok(output)
    }
    #[cfg(test)]
    pub async fn run_guarded<T: Send + 'static>(
        self: &Arc<Self>,
        guard: &JobGuard,
        work: impl FnOnce(&AtomicBool) -> Result<T> + Send + 'static,
    ) -> Result<T> {
        let permit = self.permit(&guard.cancel).await?;
        self.run_with_permit(guard, permit, work).await
    }
    #[cfg(test)]
    pub async fn run_with_guard<T: Send + 'static>(
        self: &Arc<Self>,
        id: String,
        work: impl FnOnce(&AtomicBool) -> Result<T> + Send + 'static,
    ) -> Result<(T, JobGuard)> {
        let guard = self.begin(id)?;
        let output = self.run_guarded(&guard, work).await?;
        Ok((output, guard))
    }
    #[cfg(test)]
    pub async fn run<T: Send + 'static>(
        self: &Arc<Self>,
        id: String,
        work: impl FnOnce(&AtomicBool) -> Result<T> + Send + 'static,
    ) -> Result<T> {
        self.run_with_guard(id, work)
            .await
            .map(|(output, _guard)| output)
    }
}

pub fn inspect_bytes(
    bytes: &[u8],
    mime_type: &str,
    cancel: &AtomicBool,
) -> Result<(InspectionMeta, Vec<u8>, image::DynamicImage)> {
    let format = validate_input_bytes(bytes, mime_type)?;
    let image = codec::decode(bytes, cancel)?;
    let (width, height) = (image.width(), image.height());
    let scale = (1600.0 / f64::from(width.max(height))).min(1.0);
    let preview = codec::resize(
        image.clone(),
        Size {
            width: (f64::from(width) * scale).round().max(1.0) as u32,
            height: (f64::from(height) * scale).round().max(1.0) as u32,
        },
        cancel,
    )?;
    // 预览图采用 WebP 编码并通过二进制帧直接回传，消除 Base64 膨胀与主线程 atob 开销。
    let encoded = codec::webp_preview_bytes(&preview.to_rgba8())?;
    check(cancel)?;
    Ok((
        InspectionMeta {
            width,
            height,
            format,
            byte_size: bytes.len(),
            preview_mime_type: "image/webp",
            source_id: None,
        },
        encoded,
        image,
    ))
}

pub fn process_bytes(
    meta: ProcessMeta,
    raw_bytes: Option<Vec<u8>>,
    cached: Option<Arc<image::DynamicImage>>,
    cancel: &AtomicBool,
) -> Result<(OutputMeta, Vec<u8>, Option<image::DynamicImage>)> {
    if !(60..=100).contains(&meta.quality) {
        return Err(invalid("图片质量需在 60–100 之间"));
    }
    if meta
        .max_bytes
        .is_some_and(|limit| limit == 0 || limit > MAX_BYTES)
    {
        return Err(invalid("文件体积上限需大于零且不超过 20 MiB"));
    }
    if let Some(size) = meta.size {
        size.validate()?;
    }
    let mut newly_decoded: Option<image::DynamicImage> = None;
    let (crop_rect, mut cropped) = if let Some(cached) = cached.as_deref() {
        let rect = meta.crop.pixels(Size {
            width: cached.width(),
            height: cached.height(),
        })?;
        let cropped = cached.crop_imm(rect.0, rect.1, rect.2, rect.3);
        (rect, cropped)
    } else if let Some(bytes) = raw_bytes.filter(|bytes| !bytes.is_empty()) {
        validate_input_bytes(&bytes, &meta.mime_type)?;
        let decoded = codec::decode(&bytes, cancel)?;
        let rect = meta.crop.pixels(Size {
            width: decoded.width(),
            height: decoded.height(),
        })?;
        let cropped = decoded.crop_imm(rect.0, rect.1, rect.2, rect.3);
        newly_decoded = Some(decoded);
        (rect, cropped)
    } else {
        return Err(cache_miss());
    };
    let _ = crop_rect;
    drop(cached);
    check(cancel)?;
    if let Some(size) = meta.size {
        cropped = codec::resize(cropped, size, cancel)?;
    }
    check(cancel)?;
    let (encoded, quality, lossy) = codec::encode(
        &cropped.to_rgba8(),
        meta.format,
        meta.quality,
        meta.max_bytes.unwrap_or(MAX_BYTES),
        cancel,
    )?;
    let dimensions = image::ImageReader::new(std::io::Cursor::new(&encoded))
        .with_guessed_format()
        .map_err(|_| invalid("输出图片校验失败"))?
        .into_dimensions()
        .map_err(|_| invalid("输出图片校验失败"))?;
    if dimensions != (cropped.width(), cropped.height())
        || codec::identify(&encoded)? != meta.format
    {
        return Err(invalid("输出图片尺寸或格式不符合要求"));
    }
    Ok((
        OutputMeta {
            width: cropped.width(),
            height: cropped.height(),
            format: meta.format,
            mime_type: meta.format.mime(),
            byte_size: encoded.len(),
            quality,
            lossy,
            source_id: None,
        },
        encoded,
        newly_decoded,
    ))
}

#[cfg(test)]
pub fn inspect_with_decoded(
    input: Input,
    cancel: &AtomicBool,
) -> Result<(Inspection, image::DynamicImage)> {
    let bytes = input.bytes()?;
    let (meta, encoded, image) = inspect_bytes(&bytes, &input.mime_type, cancel)?;
    Ok((
        Inspection {
            width: meta.width,
            height: meta.height,
            format: meta.format,
            byte_size: meta.byte_size,
            preview_base64: STANDARD.encode(encoded),
            preview_mime_type: meta.preview_mime_type,
            source_id: meta.source_id,
        },
        image,
    ))
}

#[cfg(test)]
pub fn inspect(input: Input, cancel: &AtomicBool) -> Result<Inspection> {
    inspect_with_decoded(input, cancel).map(|(inspection, _)| inspection)
}

#[cfg(test)]
pub fn process(request: ProcessRequest, cancel: &AtomicBool) -> Result<Output> {
    process_with_cached(request, None, cancel)
}

#[cfg(test)]
pub fn process_with_cached(
    request: ProcessRequest,
    cached: Option<Arc<image::DynamicImage>>,
    cancel: &AtomicBool,
) -> Result<Output> {
    let (raw_bytes, mime_type) = match request.input {
        Some(input) => (Some(input.bytes()?), input.mime_type),
        None => (None, String::new()),
    };
    let meta = ProcessMeta {
        job_id: request.job_id,
        source_id: request.source_id,
        mime_type,
        crop: request.crop,
        size: request.size,
        format: request.format,
        max_bytes: request.max_bytes,
        quality: request.quality,
    };
    let (out_meta, encoded, _) = process_bytes(meta, raw_bytes, cached, cancel)?;
    Ok(Output {
        width: out_meta.width,
        height: out_meta.height,
        format: out_meta.format,
        mime_type: out_meta.mime_type,
        byte_size: out_meta.byte_size,
        data_base64: STANDARD.encode(encoded),
        quality: out_meta.quality,
        lossy: out_meta.lossy,
    })
}

pub fn write_new(path: &std::path::Path, bytes: &[u8], cancel: &AtomicBool) -> Result<()> {
    use std::io::Write;
    check(cancel)?;
    let mut file = std::fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(path)
        .map_err(|error| {
            if error.kind() == std::io::ErrorKind::AlreadyExists {
                invalid("文件已存在，请使用新文件名，原图不会被覆盖")
            } else {
                invalid("无法创建图片文件，请检查保存位置和权限")
            }
        })?;
    if file.write_all(bytes).and_then(|_| file.sync_all()).is_err() {
        drop(file);
        let _ = std::fs::remove_file(path);
        return Err(invalid("图片保存失败，请检查磁盘空间和权限"));
    }
    if let Err(error) = check(cancel) {
        drop(file);
        let _ = std::fs::remove_file(path);
        return Err(error);
    }
    Ok(())
}

pub fn validate_export_bytes(
    bytes: &[u8],
    mime_type: &str,
    format: Format,
    cancel: &AtomicBool,
) -> Result<()> {
    let actual = validate_input_bytes(bytes, mime_type)?;
    if actual != format {
        return Err(invalid("导出格式与图片内容不一致"));
    }
    codec::decode(bytes, cancel)?;
    Ok(())
}
