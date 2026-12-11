mod context;
mod pipeline;

pub(super) use context::Context;
use context::Stop;
pub(crate) use context::changed;
use pipeline::{Outcome, process};

use super::*;
use crate::{ai::AiService, cms::CmsService, database::Database};
use serde_json::{Value, json};
use std::{
    sync::{Arc, Mutex},
    time::Duration,
};
use tauri::{AppHandle, Emitter, Manager};
use tokio::sync::{Notify, watch};

pub struct HarvestService {
    pub(super) started: std::sync::atomic::AtomicBool,
    pub(super) cleanup_done: watch::Sender<bool>,
    background_epoch: std::sync::atomic::AtomicU64,
    pub(crate) foreground: watch::Sender<bool>,
    pub(crate) wake: Notify,
    active: Mutex<Option<Arc<Context>>>,
    maintenance_warning: Mutex<Option<String>>,
    #[cfg(not(target_os = "android"))]
    pub(super) source_ready: watch::Sender<webview::Readiness>,
    pub(super) cdp: tokio::sync::Mutex<Option<cdp::Browser>>,
}
impl HarvestService {
    // 桌面 IPC 与油猴 HTTP 共用入口，确保设置快照、去重、日志及通知保持一致。
    pub(crate) async fn enqueue(
        &self,
        app: &AppHandle,
        request: &EnqueueRequest,
    ) -> Result<Job, HarvestError> {
        if cfg!(feature = "android-demo") {
            return Err(HarvestError::new(
                "DEMO_ONLY",
                "演示版不访问来源网站、CMS 或 AI，请在隔离演示页演练导入",
            ));
        }
        let database = app.state::<Database>();
        let cms = app.state::<CmsService>();
        let ai = app.state::<AiService>();
        let (user, generation) = cms.harvest_identity().await?;
        // 启动后的异步历史清理完成前禁止读写任务表，并在清理结束后复验会话代际。
        self.wait_cleanup_for_session(&cms, generation).await?;
        #[cfg(target_os = "android")]
        {
            if source_url(&request.url)?.scheme() != "https" {
                return Err(HarvestError::invalid("Android 采集请使用 HTTPS 文章链接"));
            }
            ensure_mobile_source(&database.harvest_settings().await?.options)?;
        }
        let _lock = ai.operations.lock().await;
        let (job, mut options) = cms
            .run_async_if_generation(generation, || database.harvest_enqueue(user, request))
            .await??;
        if job.developer_mode && !cfg!(target_os = "android") {
            options.cdp_address = None;
            // 返回已有记录时也使用它的原模式/设置，不把当前开关套到历史任务上。
            let _ = app.emit_to(
                "main",
                "harvest-debug",
                DebugEvent {
                    user_id: user,
                    job_id: job.id.clone(),
                    attempt: job.attempts,
                    timestamp: chrono::Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Millis, true),
                    step: "enqueue".into(),
                    kind: "output",
                    data: crate::error::redact(serde_json::json!({"requestId":request.id,"job":job,"options":options,"reused":job.id != request.id,"reason":if job.id != request.id {"定位已有记录；失败任务请点击重试"} else {"新任务入队"}}), &[]),
                    diagnostic: None,
                },
            );
        }
        self.wake.notify_one();
        changed(app);
        Ok(job)
    }
    // 油猴桥接在启动清理尚未完成时立即返回可重试状态，避免等待超过油猴 10 秒超时。
    #[cfg(any(desktop, test))]
    pub(crate) async fn enqueue_if_ready(
        &self,
        app: &AppHandle,
        request: &EnqueueRequest,
    ) -> Result<Job, HarvestError> {
        if !self.is_cleanup_done() {
            return Err(HarvestError::new(
                "BRIDGE_STARTING",
                "PressDock 正在启动，请稍后重试",
            ));
        }
        self.enqueue(app, request).await
    }
    pub(crate) fn is_cleanup_done(&self) -> bool {
        *self.cleanup_done.borrow()
    }
    #[cfg(test)]
    pub(crate) fn new(maintenance_warning: Option<String>) -> Self {
        Self::with_cleanup_gate(maintenance_warning, true)
    }
    pub(crate) fn new_pending_cleanup(maintenance_warning: Option<String>) -> Self {
        Self::with_cleanup_gate(maintenance_warning, false)
    }
    fn with_cleanup_gate(maintenance_warning: Option<String>, cleanup_done: bool) -> Self {
        Self {
            started: std::sync::atomic::AtomicBool::new(false),
            cleanup_done: watch::channel(cleanup_done).0,
            background_epoch: std::sync::atomic::AtomicU64::new(0),
            foreground: watch::channel(!cfg!(target_os = "android")).0,
            wake: Notify::new(),
            active: Mutex::new(None),
            maintenance_warning: Mutex::new(maintenance_warning),
            #[cfg(not(target_os = "android"))]
            source_ready: watch::channel(webview::Readiness::Loading).0,
            cdp: tokio::sync::Mutex::new(None),
        }
    }
    pub(crate) async fn wait_cleanup(&self) {
        let mut rx = self.cleanup_done.subscribe();
        let _ = rx.wait_for(|done| *done).await;
    }
    pub(crate) async fn wait_cleanup_for_session(
        &self,
        cms: &CmsService,
        generation: u64,
    ) -> Result<(), HarvestError> {
        self.wait_cleanup().await;
        cms.ensure_generation(generation).await?;
        Ok(())
    }
    pub(crate) fn maintenance_warning(&self) -> Option<String> {
        self.maintenance_warning
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .clone()
    }
    pub(crate) fn set_maintenance_warning(&self, message: String) {
        *self
            .maintenance_warning
            .lock()
            .unwrap_or_else(|e| e.into_inner()) = Some(message);
    }
    #[cfg(any(target_os = "android", test))]
    pub(crate) fn set_foreground(&self, foreground: bool) {
        if !foreground {
            self.background_epoch
                .fetch_add(1, std::sync::atomic::Ordering::SeqCst);
            if let Ok(active) = self.active.lock()
                && let Some(active) = active.as_ref()
            {
                // 即使快速返回前台，也不能丢失这次中断。
                active.cancelled.send_replace(Stop::Background);
            }
        }
        self.foreground.send_replace(foreground);
    }
    pub(super) fn source_event(&self, app: &AppHandle, step: &str, data: Value) {
        let active = self.active.lock().ok().and_then(|active| active.clone());
        if let Some(context) = active.filter(|context| context.source_mode == SourceMode::Webview) {
            context.trace(app, step, "state", || data);
            // 真实销毁也唤醒等待验证的任务，使其报告关闭，而不是无限等待继续按钮。
            if step == "source.window.destroyed" {
                context.resume.notify_one();
            }
        }
    }
    pub(crate) fn stop(&self) {
        #[cfg(target_os = "android")]
        crate::harvest::webview::close();
        if let Ok(active) = self.active.lock()
            && let Some(active) = active.as_ref()
        {
            active.cancelled.send_replace(Stop::Session);
            if let Some(client) = active
                .cdp_client
                .lock()
                .unwrap_or_else(|e| e.into_inner())
                .as_ref()
            {
                client.close();
            }
        }
        if let Ok(mut cached) = self.cdp.try_lock()
            && let Some(browser) = cached.take()
        {
            browser.close();
        }
    }
    pub(crate) fn decorate_jobs(&self, jobs: &mut [Job], user: i64) {
        if let Ok(active) = self.active.lock()
            && let Some(context) = active.as_ref().filter(|context| context.user_id == user)
        {
            for job in jobs
                .iter_mut()
                .filter(|job| job.id == context.id && job.status == Status::WaitingUser)
            {
                job.source_interaction = context.source_interaction.borrow().clone();
            }
        }
    }
    pub(crate) async fn select_source_tab(
        &self,
        app: &AppHandle,
        id: &str,
        user: i64,
        generation: u64,
        target_id: &str,
    ) -> Result<(), HarvestError> {
        let cms = app.state::<CmsService>();
        self.wait_cleanup_for_session(&cms, generation).await?;
        let job = app.state::<Database>().harvest_view(id, user).await?;
        cms.ensure_generation(generation).await?;
        let context = self
            .active
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .clone()
            .filter(|context| context.id == id && context.user_id == user)
            .ok_or_else(|| HarvestError::invalid("采集任务已中断，请重试"))?;
        if job.status != Status::WaitingUser || job.source_mode != SourceMode::Cdp {
            return Err(HarvestError::invalid("当前任务没有等待选择浏览器标签页"));
        }
        cdp::select_tab(app, &context, target_id).await
    }
    pub(crate) async fn action(
        &self,
        app: &AppHandle,
        id: &str,
        user: i64,
        generation: u64,
        action: Action,
    ) -> Result<(), HarvestError> {
        let cms = app.state::<CmsService>();
        // 等待历史清理期间可能发生退出或切换账号，写数据库前必须重新校验会话代际。
        self.wait_cleanup_for_session(&cms, generation).await?;
        let db = app.state::<Database>();
        #[cfg(target_os = "android")]
        if matches!(action, Action::Retry) {
            ensure_mobile_source(&db.harvest_settings().await?.options)?;
            cms.ensure_generation(generation).await?;
        }
        let job = db.harvest_view(id, user).await?;
        if matches!(action, Action::Cancel) {
            // 在会话锁内原子校验代际并提交 SQLite 取消，杜绝提交后才发现会话切换。
            cms.run_async_if_generation(generation, || async {
                db.harvest_cancel(id, user).await?;
                // 持久取消完成后再找活动任务，覆盖 queued→running 尚未登记控制器的窗口。
                if let Ok(active) = self.active.lock()
                    && let Some(context) = active
                        .as_ref()
                        .filter(|context| context.id == id && context.user_id == user)
                {
                    context.cancelled.send_replace(Stop::Cancel);
                }
                Ok::<_, HarvestError>(())
            })
            .await??;
            // 排队任务取消后不会再被 worker 领取，也要输出 SQLite 中的最终状态。
            if job.developer_mode
                && !cfg!(target_os = "android")
                && let Ok(saved) = db.harvest_view(id, user).await
            {
                let _ = app.emit_to(
                    "main",
                    "harvest-debug",
                    DebugEvent {
                        user_id: user,
                        job_id: saved.id.clone(),
                        attempt: saved.attempts,
                        timestamp: store::now(),
                        step: "finished".into(),
                        kind: "state",
                        data: crate::error::redact(json!({"job":saved,"reason":"用户取消"}), &[]),
                        diagnostic: None,
                    },
                );
            }
            changed(app);
            self.wake.notify_one();
            return Ok(());
        }
        match action {
            Action::Delete => {
                cms.run_async_if_generation(generation, || async {
                    let active = self
                        .active
                        .lock()
                        .map_err(|_| HarvestError::new("HARVEST_BUSY", "采集服务暂不可用"))?
                        .clone()
                        .filter(|context| context.id == id && context.user_id == user);
                    if active.is_some() {
                        return Err(HarvestError::invalid("任务正在结束，请稍后刷新后删除"));
                    }
                    db.harvest_delete(id, user).await
                })
                .await??;
            }
            Action::Show if job.status == Status::WaitingUser => {
                cms.ensure_generation(generation).await?;
                let active = self
                    .active
                    .lock()
                    .map_err(|_| HarvestError::new("HARVEST_BUSY", "采集服务暂不可用"))?
                    .clone()
                    .filter(|context| context.id == id && context.user_id == user);
                if job.source_mode == SourceMode::Cdp {
                    let target = active
                        .as_ref()
                        .and_then(|context| {
                            context
                                .cdp_target
                                .lock()
                                .unwrap_or_else(|e| e.into_inner())
                                .clone()
                        })
                        .ok_or_else(|| HarvestError::invalid("请先选择采集标签页"))?;
                    target.show().await?;
                } else {
                    webview::show(app)?;
                }
            }
            Action::Resume if job.status == Status::WaitingUser => {
                cms.run_if_generation(generation, || {
                    let active = self
                        .active
                        .lock()
                        .map_err(|_| HarvestError::new("HARVEST_BUSY", "采集服务暂不可用"))?
                        .clone()
                        .filter(|context| context.id == id && context.user_id == user);
                    let context =
                        active.ok_or_else(|| HarvestError::invalid("采集任务已中断，请重试"))?;
                    if matches!(
                        *context.source_interaction.borrow(),
                        Some(SourceInteraction::SelectTab { .. })
                    ) {
                        return Err(HarvestError::invalid("请先选择采集标签页"));
                    }
                    context.resume.notify_one();
                    Ok::<_, HarvestError>(())
                })
                .await??;
            }
            _ => {
                cms.run_async_if_generation(generation, || db.harvest_action(id, user, &action))
                    .await??;
            }
        }
        changed(app);
        self.wake.notify_one();
        Ok(())
    }
}
fn outcome_status(result: &Result<Outcome, HarvestError>, stage: Option<Stage>) -> Status {
    match result {
        Ok(Outcome::Created(_)) => Status::Succeeded,
        Ok(Outcome::DebugCompleted) => Status::DebugCompleted,
        Err(error)
            if stage == Some(Stage::Submitting)
                && !matches!(error.code, "CMS_REMOTE" | "CMS_FORBIDDEN" | "AUTH_EXPIRED") =>
        {
            Status::SubmissionUnknown
        }
        Err(error) if matches!(error.code, "AUTH_EXPIRED" | "SESSION_CHANGED") => {
            Status::WaitingLogin
        }
        Err(error) if error.code == "HARVEST_CANCELLED" => Status::Cancelled,
        Err(error) if error.code == "HARVEST_BACKGROUND" => Status::Interrupted,
        _ => Status::Failed,
    }
}
pub fn start(app: AppHandle) {
    if app
        .state::<HarvestService>()
        .started
        .swap(true, std::sync::atomic::Ordering::SeqCst)
    {
        return;
    }
    tauri::async_runtime::spawn(async move {
        let service = app.state::<HarvestService>();
        let db = app.state::<Database>();
        let cms = app.state::<CmsService>();
        // 在消费队列及允许读写任务表前先异步执行历史过期清理，不阻塞桌面主窗口首屏展示。
        if let Err(error) = db.harvest_cleanup().await {
            service.set_maintenance_warning(error.message);
        }
        service.cleanup_done.send_replace(true);
        changed(&app);
        let mut foreground = service.foreground.subscribe();
        loop {
            if foreground.wait_for(|active| *active).await.is_err() {
                return;
            }
            let background_epoch = service
                .background_epoch
                .load(std::sync::atomic::Ordering::SeqCst);
            let identity = cms.harvest_identity().await;
            let stored = match identity {
                Ok((user, _)) => db.harvest_claim(user).await,
                Err(_) => Ok(None),
            };
            let job = match stored {
                Ok(Some(job)) => job,
                Ok(None) => {
                    tokio::select! {_=service.wake.notified()=>{},_=tokio::time::sleep(Duration::from_secs(2))=>{}}
                    continue;
                }
                Err(error) => {
                    eprintln!("PressDock harvest: {}", error.code);
                    tokio::time::sleep(Duration::from_secs(2)).await;
                    continue;
                }
            };
            let Ok((user, generation)) = cms.harvest_identity().await else {
                let _ = db
                    .harvest_finish(
                        &job.job.id,
                        Status::WaitingLogin,
                        Some("请使用原账号重新登录后重试"),
                        None,
                    )
                    .await;
                changed(&app);
                continue;
            };
            if user != job.user_id {
                let _ = db
                    .harvest_finish(
                        &job.job.id,
                        Status::Interrupted,
                        Some("账号已变化，请用原账号重试"),
                        None,
                    )
                    .await;
                changed(&app);
                continue;
            }
            let (cancelled, mut cancellation) = watch::channel(Stop::None);
            let context = Arc::new(Context {
                id: job.job.id.clone(),
                user_id: user,
                generation,
                source_mode: job.options.processing.source_mode,
                source_interaction: watch::channel(None).0,
                selected_tab: watch::channel(None).0,
                cdp_client: Mutex::new(None),
                cdp_target: Mutex::new(None),
                developer_mode: job.options.processing.developer_mode,
                attempt: job.job.attempts,
                cancelled,
                resume: Notify::new(),
            });
            if let Ok(mut active) = service.active.lock() {
                *active = Some(context.clone());
            }
            if background_epoch
                != service
                    .background_epoch
                    .load(std::sync::atomic::Ordering::SeqCst)
                || !*foreground.borrow()
            {
                context.cancelled.send_replace(Stop::Background);
            }
            // 领取后、控制器登记前可能已被取消；必须先复核持久状态再执行任何步骤。
            if !matches!(db.harvest_view(&context.id,user).await,Ok(job) if job.status==Status::Running)
            {
                if let Ok(mut active) = service.active.lock() {
                    *active = None;
                }
                changed(&app);
                continue;
            }
            changed(&app);
            let auth_guard = async {
                loop {
                    tokio::time::sleep(Duration::from_millis(250)).await;
                    cms.ensure_generation(generation).await?;
                }
                #[allow(unreachable_code)]
                Ok::<(), crate::cms::CmsError>(())
            };
            let result = tokio::select! {biased;
                _=cancellation.changed()=>Err(match *cancellation.borrow() { Stop::Session=>HarvestError::new("SESSION_CHANGED","账号已退出或变化，请用原账号重新登录"), Stop::Background=>HarvestError::new("HARVEST_BACKGROUND","应用退到后台，任务已中断；返回后可手动重试"), _=>HarvestError::new("HARVEST_CANCELLED","任务已取消") }),
                _=foreground.wait_for(|active| !*active)=>Err(HarvestError::new("HARVEST_BACKGROUND","应用退到后台，任务已中断；返回后可手动重试")),
                result=auth_guard=>Err(result.err().map(HarvestError::from).unwrap_or_else(||HarvestError::new("SESSION_CHANGED","登录状态已变化"))),
                result=process(&app,&context,job)=>result,
            };
            if let Err(error) = &result {
                context.error(&app, "processing.failed", error, || json!({}));
            }
            let saved = db.harvest_view(&context.id, user).await;
            let status = outcome_status(&result, saved.as_ref().ok().and_then(|job| job.stage));
            let message = result.as_ref().err().map(|error| error.message.as_str());
            let cms_id = match &result {
                Ok(Outcome::Created(id)) => id.as_deref(),
                _ => None,
            };
            if let Err(error) = db
                .harvest_finish(&context.id, status, message, cms_id)
                .await
            {
                context.error(&app, "finished.save", &error, || json!({"status":status}));
                eprintln!("PressDock harvest finish: {}", error.code);
            }
            if let Ok(saved) = db.harvest_view(&context.id, user).await {
                context.trace(&app, "finished", if result.is_ok() { "output" } else { "error" }, || json!({"job":saved,"error":result.as_ref().err().map(|error|json!({"code":error.code,"message":error.message}))}));
            }
            if let Ok(mut active) = service.active.lock() {
                *active = None;
            }
            webview::release(&app);
            changed(&app);
        }
    });
}

#[cfg(test)]
mod foreground_tests {
    use super::*;

    #[tokio::test]
    async fn background_gate_waits_for_foreground_and_interrupts_active_work() {
        let service = HarvestService::new(None);
        service.set_foreground(false);
        let mut receiver = service.foreground.subscribe();
        assert!(
            tokio::time::timeout(
                Duration::from_millis(10),
                receiver.wait_for(|active| *active)
            )
            .await
            .is_err()
        );
        service.set_foreground(true);
        assert!(*receiver.wait_for(|active| *active).await.unwrap());
        service.set_foreground(false);
        let result: Result<Outcome, HarvestError> = tokio::select! {
            _=receiver.wait_for(|active| !*active)=>Err(HarvestError::new("HARVEST_BACKGROUND", "演示退后台")),
            _=std::future::pending::<()>()=>unreachable!(),
        };
        assert!(outcome_status(&result, Some(Stage::Metadata)) == Status::Interrupted);
        assert!(outcome_status(&result, Some(Stage::Submitting)) == Status::SubmissionUnknown);
        assert!(
            outcome_status(
                &Err(HarvestError::new("SESSION_CHANGED", "演示换号")),
                Some(Stage::Metadata)
            ) == Status::WaitingLogin
        );
        assert!(
            outcome_status(
                &Err(HarvestError::new("HARVEST_CANCELLED", "演示取消")),
                Some(Stage::Submitting)
            ) == Status::SubmissionUnknown
        );
        assert!(
            outcome_status(&Ok(Outcome::Created(None)), Some(Stage::Submitting))
                == Status::Succeeded
        );
        let before = service
            .background_epoch
            .load(std::sync::atomic::Ordering::SeqCst);
        service.set_foreground(true);
        service.set_foreground(false);
        service.set_foreground(true);
        assert!(*receiver.borrow());
        assert_ne!(
            before,
            service
                .background_epoch
                .load(std::sync::atomic::Ordering::SeqCst)
        );
    }
}
