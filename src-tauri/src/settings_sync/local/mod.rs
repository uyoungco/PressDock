mod outbox;
mod secure;
mod snapshot;

pub(crate) use outbox::Pending;
pub(crate) use snapshot::{diff, export};

use super::*;
use crate::{
    ai::credentials::{AiVault, NativeAiVault},
    database::Database,
};
use std::sync::Arc;

#[derive(Clone, Debug, PartialEq, Eq)]
pub(crate) struct SyncError {
    pub code: &'static str,
    pub retryable: bool,
}
impl SyncError {
    pub fn new(code: &'static str, retryable: bool) -> Self {
        Self { code, retryable }
    }
}
impl From<sqlx::Error> for SyncError {
    fn from(_: sqlx::Error) -> Self {
        Self::new("SYNC_STORAGE", true)
    }
}
impl From<serde_json::Error> for SyncError {
    fn from(_: serde_json::Error) -> Self {
        Self::new("INVALID_DOCUMENT", false)
    }
}
impl From<ProtocolError> for SyncError {
    fn from(e: ProtocolError) -> Self {
        Self::new(e.code, false)
    }
}
impl From<crate::ai::AiError> for SyncError {
    fn from(_: crate::ai::AiError) -> Self {
        Self::new("SYNC_CREDENTIAL_STORE", true)
    }
}
impl From<crate::harvest::HarvestError> for SyncError {
    fn from(_: crate::harvest::HarvestError) -> Self {
        Self::new("SYNC_STORAGE", true)
    }
}
impl From<crate::error::AppError> for SyncError {
    fn from(_: crate::error::AppError) -> Self {
        Self::new("SYNC_STORAGE", true)
    }
}
pub(crate) type SyncResult<T> = std::result::Result<T, SyncError>;
pub(crate) struct LocalStore {
    pub vault: Arc<dyn AiVault>,
}
impl Default for LocalStore {
    fn default() -> Self {
        Self {
            vault: Arc::new(NativeAiVault),
        }
    }
}
