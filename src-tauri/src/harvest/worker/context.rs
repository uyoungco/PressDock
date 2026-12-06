use super::*;

#[derive(Clone, Copy)]
pub(super) enum Stop {
    None,
    Cancel,
    Session,
    Background,
}
pub(in crate::harvest) struct Context {
    pub id: String,
    pub(super) user_id: i64,
    pub generation: u64,
    pub(super) source_mode: SourceMode,
    pub source_interaction: watch::Sender<Option<SourceInteraction>>,
    pub selected_tab: watch::Sender<Option<String>>,
    pub cdp_client: Mutex<Option<Arc<cdp::Client>>>,
    pub cdp_target: Mutex<Option<cdp::Active>>,
    pub(super) developer_mode: bool,
    pub(super) attempt: i64,
    pub(super) cancelled: watch::Sender<Stop>,
    pub resume: Notify,
}
pub(crate) fn changed(app: &AppHandle) {
    let _ = app.emit_to("main", "harvest-changed", ());
}
impl Context {
    pub fn trace(
        &self,
        app: &AppHandle,
        step: &str,
        kind: &'static str,
        data: impl FnOnce() -> Value,
    ) {
        // 按任务快照输出，关闭设置不截断旧调试任务；正常任务不构建大正文日志对象。
        if self.developer_mode && !cfg!(target_os = "android") {
            let _ = app.emit_to(
                "main",
                "harvest-debug",
                DebugEvent {
                    user_id: self.user_id,
                    job_id: self.id.clone(),
                    attempt: self.attempt,
                    timestamp: store::now(),
                    step: step.into(),
                    kind,
                    data: crate::error::redact(data(), &[]),
                    diagnostic: None,
                },
            );
        }
    }

    pub fn error(
        &self,
        app: &AppHandle,
        step: &str,
        error: &HarvestError,
        data: impl FnOnce() -> Value,
    ) {
        if self.developer_mode && !cfg!(target_os = "android") {
            let _ = app.emit_to(
                "main",
                "harvest-debug",
                DebugEvent {
                    user_id: self.user_id,
                    job_id: self.id.clone(),
                    attempt: self.attempt,
                    timestamp: store::now(),
                    step: step.into(),
                    kind: "error",
                    data: crate::error::redact(
                        json!({"code":error.code,"message":error.message,"details":data()}),
                        &[],
                    ),
                    diagnostic: error
                        .diagnostic
                        .clone()
                        .map(crate::error::Diagnostic::sanitized),
                },
            );
        }
    }
    pub async fn progress(
        &self,
        app: &AppHandle,
        status: Status,
        stage: Stage,
    ) -> Result<(), HarvestError> {
        app.state::<Database>()
            .harvest_progress(&self.id, status, stage)
            .await?;
        self.trace(
            app,
            stage.as_str(),
            "state",
            || json!({"status":status,"stage":stage}),
        );
        changed(app);
        Ok(())
    }
    pub async fn title(&self, app: &AppHandle, title: &str) -> Result<(), HarvestError> {
        app.state::<Database>()
            .harvest_title(&self.id, title)
            .await?;
        changed(app);
        Ok(())
    }
    pub async fn warning(&self, app: &AppHandle, message: &str) -> Result<(), HarvestError> {
        app.state::<Database>()
            .harvest_warning(&self.id, message)
            .await?;
        self.trace(app, "warning", "error", || json!({"message":message}));
        changed(app);
        Ok(())
    }
}
