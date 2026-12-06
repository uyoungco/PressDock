use crate::{
    cms::{
        AuthSession, ChannelGroup, CmsError, CmsService, LoginRequest, LogoutResult,
        MutationResult, PromoteImageMeta, PromoteInput, PromotePage, PromoteQuery, PromoteRecord,
        UploadImage, UploadedImage,
    },
    error::CommandError,
};
use tauri::{State, ipc::Response};
use tauri_plugin_opener::OpenerExt;

#[tauri::command]
pub async fn cms_login(
    request: LoginRequest,
    cms: State<'_, CmsService>,
    harvest: State<'_, crate::harvest::HarvestService>,
) -> Result<AuthSession, CommandError> {
    // 认证切换立即停止旧任务；新会话仅唤醒所属账号的持久队列。
    harvest.stop();
    let session = cms.login(request).await?;
    harvest.wake.notify_one();
    Ok(session)
}
#[tauri::command]
pub async fn cms_restore_session(
    cms: State<'_, CmsService>,
) -> Result<Option<AuthSession>, CommandError> {
    Ok(cms.restore_session().await?)
}
#[tauri::command]
pub async fn cms_logout(
    cms: State<'_, CmsService>,
    harvest: State<'_, crate::harvest::HarvestService>,
    jobs: State<'_, std::sync::Arc<crate::imaging::ImageJobs>>,
    database: State<'_, crate::database::Database>,
    gate: State<'_, super::DraftGate>,
) -> Result<LogoutResult, CommandError> {
    let _guard = gate.0.lock().await;
    harvest.stop();
    // 内存会话代际递增后立即释放图片缓存，不等待远端注销 HTTP 请求完成。
    let result = cms.logout_with_cleanup(|| jobs.clear_sources()).await;
    // 明确退出清除此设备的素材草稿，即使会话已过期也可完成清理。
    {
        sqlx::query("DELETE FROM channel_edit_drafts")
            .execute(&database.pool)
            .await
            .map_err(|_| CmsError::new("DRAFT_STORAGE", "已退出登录，但本机草稿清理失败"))?;
    }
    Ok(result)
}
#[tauri::command]
pub async fn cms_list_promote_channels(
    cms: State<'_, CmsService>,
) -> Result<Vec<ChannelGroup>, CommandError> {
    Ok(cms.list_channels().await?)
}
#[tauri::command]
pub async fn cms_list_promote_data(
    query: PromoteQuery,
    cms: State<'_, CmsService>,
) -> Result<PromotePage, CommandError> {
    Ok(cms.list_data(query).await?)
}

#[tauri::command]
pub async fn cms_load_promote_image(
    url: String,
    cms: State<'_, CmsService>,
) -> Result<Response, CommandError> {
    let image = cms.load_image(url).await?;
    if image.bytes.is_empty() {
        return Err(CmsError::new("IMAGE_LOAD", "图片内容为空").into());
    }
    let meta = PromoteImageMeta {
        mime_type: image.mime_type,
        byte_size: image.byte_size,
    };
    let frame = crate::imaging::encode_frame(&meta, &image.bytes)?;
    Ok(Response::new(frame))
}

#[tauri::command]
pub async fn cms_get_promote_data(
    id: i64,
    cms: State<'_, CmsService>,
) -> Result<PromoteRecord, CommandError> {
    Ok(cms.get_data(id).await?)
}
#[tauri::command]
pub async fn cms_create_promote_data(
    input: PromoteInput,
    cms: State<'_, CmsService>,
) -> Result<MutationResult, CommandError> {
    Ok(cms.create_data(input).await?)
}
#[tauri::command]
pub async fn cms_update_promote_data(
    record: PromoteRecord,
    cms: State<'_, CmsService>,
) -> Result<MutationResult, CommandError> {
    Ok(cms.update_data(record).await?)
}
#[tauri::command]
pub async fn cms_delete_promote_data(
    id: i64,
    cms: State<'_, CmsService>,
) -> Result<MutationResult, CommandError> {
    Ok(cms.delete_data(id).await?)
}
#[tauri::command]
pub async fn cms_save_promote_order(
    query: PromoteQuery,
    ids: Vec<i64>,
    cms: State<'_, CmsService>,
) -> Result<MutationResult, CommandError> {
    Ok(cms.save_order(query, ids).await?)
}
#[tauri::command]
pub async fn cms_upload_promote_image(
    file_name: String,
    mime_type: String,
    data_base64: String,
    cms: State<'_, CmsService>,
) -> Result<UploadedImage, CommandError> {
    Ok(cms
        .upload_image(UploadImage {
            file_name,
            mime_type,
            data_base64,
        })
        .await?)
}
#[tauri::command]
pub async fn open_external_link(
    url: String,
    cms: State<'_, CmsService>,
    app: tauri::AppHandle,
) -> Result<(), CommandError> {
    let generation = cms.authorize().await?;
    let url = CmsService::external_link(&url)?;
    app.opener()
        .open_url(url, None::<&str>)
        .map_err(|_| CmsError::new("OPEN_LINK", "无法打开系统浏览器，请复制链接后打开"))?;
    cms.ensure_generation(generation).await?;
    Ok(())
}

// 后台文章命令始终通过 CmsService 使用原生会话，令牌不返回前端。
#[tauri::command]
pub async fn cms_list_articles(
    query: crate::cms::ArticleQuery,
    cms: State<'_, CmsService>,
) -> Result<crate::cms::CmsArticlePage, CommandError> {
    Ok(cms.list_cms_articles(query).await?)
}
#[tauri::command]
pub async fn cms_list_article_classes(
    cms: State<'_, CmsService>,
) -> Result<Vec<crate::cms::ArticleClass>, CommandError> {
    Ok(cms.list_article_classes().await?)
}
#[tauri::command]
pub async fn cms_get_article(
    id: i64,
    cms: State<'_, CmsService>,
) -> Result<crate::cms::CmsArticleDetail, CommandError> {
    Ok(cms.get_cms_article(id).await?)
}
#[tauri::command]
pub async fn cms_update_article(
    request: crate::cms::ArticleUpdate,
    cms: State<'_, CmsService>,
) -> Result<MutationResult, CommandError> {
    Ok(cms.update_cms_article(request).await?)
}
#[tauri::command]
pub async fn cms_review_article(
    request: crate::cms::ArticleReviewInput,
    cms: State<'_, CmsService>,
) -> Result<crate::cms::ArticleReviewSummary, CommandError> {
    Ok(cms.review_article(request).await?)
}
#[tauri::command]
pub async fn cms_review_articles(
    request: crate::cms::ArticlesReviewInput,
    cms: State<'_, CmsService>,
) -> Result<crate::cms::ArticleReviewSummary, CommandError> {
    Ok(cms.review_articles(request).await?)
}
#[tauri::command]
pub async fn cms_add_article_to_promote(
    request: crate::cms::ArticlePromoteInput,
    cms: State<'_, CmsService>,
) -> Result<MutationResult, CommandError> {
    Ok(cms.add_article_to_promote(request).await?)
}
