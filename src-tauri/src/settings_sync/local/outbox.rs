use super::{
    secure::{Prepared, Sealed},
    snapshot::apply_business,
    *,
};
use sqlx::Row;

pub(crate) struct Pending {
    pub operation_id: String,
    pub device_id: String,
    pub sequence: u64,
    pub raw: Vec<u8>,
    pub status: String,
    pub attempts: i64,
    pub retry_at: Option<String>,
}

impl LocalStore {
    pub(in crate::settings_sync) async fn freeze_initialization(
        &self,
        db: &Database,
        environment: &str,
        config: Config,
        secrets: Vec<SecretValue>,
    ) -> SyncResult<Vec<u8>> {
        let _credentials = Self::credential_guard(db).await?;
        Self::ensure_device(db).await?;
        let row =
            sqlx::query("SELECT device_id,last_allocated_sequence FROM sync_state WHERE id=1")
                .fetch_one(&db.pool)
                .await?;
        let sequence = row.try_get::<i64, _>("last_allocated_sequence")? + 1;
        let init = Initialize {
            schema_version: 2,
            operation_id: uuid::Uuid::new_v4().to_string(),
            device_id: row.try_get("device_id")?,
            sequence: sequence as u64,
            config,
            secrets,
        };
        let raw = serde_json::to_vec(&init)?;
        validate_document(&raw, DocumentKind::Initialize, None, &[])?;
        let sealed = self.seal(db, &init.operation_id, &raw).await?;
        let result: SyncResult<()> = async {
            let mut tx = db.pool.begin().await?;
            sqlx::query("INSERT INTO sync_secure_payloads VALUES(?,'request',1,?,?,?)")
                .bind(&sealed.id)
                .bind(&sealed.key_ref)
                .bind(&sealed.nonce)
                .bind(&sealed.ciphertext)
                .execute(&mut *tx)
                .await?;
            sqlx::query("INSERT INTO sync_initialization VALUES(?,?,?,NULL)")
                .bind(environment)
                .bind(&init.operation_id)
                .bind(&sealed.id)
                .execute(&mut *tx)
                .await?;
            sqlx::query("UPDATE sync_state SET last_allocated_sequence=? WHERE id=1")
                .bind(sequence)
                .execute(&mut *tx)
                .await?;
            tx.commit().await?;
            Ok(())
        }
        .await;
        if result.is_err() {
            self.clear(&sealed.key_ref).await;
        }
        result?;
        Ok(raw)
    }
    pub async fn ensure_device(db: &Database) -> SyncResult<()> {
        sqlx::query(
            "INSERT OR IGNORE INTO sync_state(id,device_id,last_allocated_sequence) VALUES(1,?,0)",
        )
        .bind(uuid::Uuid::new_v4().to_string())
        .execute(&db.pool)
        .await?;
        Ok(())
    }
    pub async fn pending(&self, db: &Database) -> SyncResult<Vec<Pending>> {
        let rows=sqlx::query("SELECT operation_id,device_id,sequence,wire_body,wire_body_payload_id,status,attempts,retry_at FROM sync_outbox ORDER BY sequence").fetch_all(&db.pool).await?;
        let mut result = Vec::with_capacity(rows.len());
        for r in rows {
            let body: Option<String> = r.try_get("wire_body")?;
            let bytes = if let Some(body) = body {
                body.into_bytes()
            } else {
                self.unseal(db, r.try_get::<&str, _>("wire_body_payload_id")?)
                    .await?
            };
            result.push(Pending {
                operation_id: r.try_get("operation_id")?,
                device_id: r.try_get("device_id")?,
                sequence: r.try_get::<i64, _>("sequence")? as u64,
                raw: bytes,
                status: r.try_get("status")?,
                attempts: r.try_get("attempts")?,
                retry_at: r.try_get("retry_at")?,
            });
        }
        Ok(result)
    }
    pub async fn archive_rejected(&self, db: &Database) -> SyncResult<()> {
        let _credentials = Self::credential_guard(db).await?;
        // 调用方持有上传、AI 和配置锁；业务配置、队列、凭据引用一起保留。
        let config = export(db).await?;
        let mut tx = db.pool.begin().await?;
        let head: Option<(String, Option<String>)> = sqlx::query_as(
            "SELECT status,last_error_code FROM sync_outbox ORDER BY sequence LIMIT 1",
        )
        .fetch_optional(&mut *tx)
        .await?;
        let Some((status, reason)) = head else {
            return Err(SyncError::new("RECOVERY_NOT_AVAILABLE", false));
        };
        if status != "failedValidation" {
            return Err(SyncError::new("RECOVERY_NOT_AVAILABLE", false));
        }
        let batch = uuid::Uuid::new_v4().to_string();
        sqlx::query("INSERT INTO sync_recovery_batches VALUES(?,?,?,?)")
            .bind(&batch)
            .bind(chrono::Utc::now().to_rfc3339())
            .bind(reason.as_deref().unwrap_or("VALIDATION_FAILED"))
            .bind(serde_json::to_string(&config)?)
            .execute(&mut *tx)
            .await?;
        sqlx::query("INSERT INTO sync_recovery_credentials SELECT ?,id,credential_ref FROM ai_providers WHERE credential_ref IS NOT NULL")
            .bind(&batch).execute(&mut *tx).await?;
        sqlx::query("INSERT INTO sync_recovery_operations SELECT operation_id,?,device_id,sequence,schema_version,safe_plan_json,wire_body,wire_body_payload_id,status,attempts,last_error_code FROM sync_outbox")
            .bind(&batch).execute(&mut *tx).await?;
        sqlx::query("DELETE FROM sync_outbox")
            .execute(&mut *tx)
            .await?;
        // 采用云端只能发生在下一进程冷启动；当前进程不再编辑或上传。
        sqlx::query(
            "UPDATE sync_state SET active_generation=NULL,pending_generation=NULL WHERE id=1",
        )
        .execute(&mut *tx)
        .await?;
        tx.commit().await?;
        Ok(())
    }
    pub async fn enqueue(
        &self,
        db: &Database,
        changes: Vec<Change>,
        local: Option<&crate::harvest::Settings>,
    ) -> SyncResult<bool> {
        let _credentials = Self::credential_guard(db).await?;
        Self::ensure_device(db).await?;
        if changes.is_empty() {
            if let Some(local) = local {
                db.harvest_save_settings(local).await?;
            }
            return Ok(false);
        }
        let state=sqlx::query("SELECT device_id,last_allocated_sequence,active_generation,last_observed_revision FROM sync_state WHERE id=1").fetch_one(&db.pool).await?;
        if !cfg!(feature = "android-demo")
            && state
                .try_get::<Option<String>, _>("active_generation")?
                .is_none()
        {
            return Err(SyncError::new("SYNC_NOT_READY", false));
        }
        let sequence = state.try_get::<i64, _>("last_allocated_sequence")? + 1;
        let op = Operation {
            schema_version: 2,
            operation_id: uuid::Uuid::new_v4().to_string(),
            device_id: state.try_get("device_id")?,
            sequence: sequence as u64,
            changes,
        };
        let base = Snapshot {
            schema_version: 2,
            revision: state.try_get::<i64, _>("last_observed_revision")?.max(1) as u64,
            config: export(db).await?,
        };
        let raw = serde_json::to_vec(&op)?;
        ensure(raw.len() <= MAX_DOCUMENT_BYTES, "PAYLOAD_TOO_LARGE")?;
        let config = op.apply(base, &[])?.config;
        if cfg!(feature = "android-demo") {
            if op
                .changes
                .iter()
                .any(|c| matches!(c, Change::SetSecret { .. }))
            {
                return Err(SyncError::new("DEMO_ONLY", false));
            }
            let refs = config
                .providers
                .iter()
                .map(|p| (p.id.clone(), None))
                .collect();
            let mut tx = db.pool.begin().await?;
            apply_business(&mut tx, &config, &refs, local).await?;
            tx.commit().await?;
            return Ok(false);
        }
        let secrets: Vec<SecretValue> = op
            .changes
            .iter()
            .filter_map(|c| match c {
                Change::SetSecret { provider_id, value } => Some(SecretValue {
                    provider_id: provider_id.clone(),
                    value: Some(value.clone()),
                }),
                Change::ClearSecret { provider_id } => Some(SecretValue {
                    provider_id: provider_id.clone(),
                    value: None,
                }),
                _ => None,
            })
            .collect();
        let prepared = self.prepare(db, &config, &secrets).await?;
        // 冻结原始字节，所有请求均加密持久化，safe_plan 只保留秘密操作的存在与位置。
        let sealed = match self.seal(db, &op.operation_id, &raw).await {
            Ok(s) => s,
            Err(e) => {
                self.discard(&prepared).await;
                return Err(e);
            }
        };
        let result = self
            .commit_edit(db, &config, &prepared, &op, &sealed, local)
            .await;
        if result.is_err() {
            self.discard(&prepared).await;
            self.clear(&sealed.key_ref).await;
        }
        result.map(|_| true)
    }
    async fn commit_edit(
        &self,
        db: &Database,
        config: &Config,
        prepared: &Prepared,
        op: &Operation,
        sealed: &Sealed,
        local: Option<&crate::harvest::Settings>,
    ) -> SyncResult<()> {
        let mut tx = db.pool.begin().await?;
        sqlx::query("INSERT OR IGNORE INTO sync_credential_gc SELECT credential_ref FROM ai_providers WHERE credential_ref IS NOT NULL").execute(&mut *tx).await?;
        apply_business(&mut tx, config, &prepared.refs, local).await?;
        sqlx::query("INSERT INTO sync_secure_payloads VALUES(?,'request',1,?,?,?)")
            .bind(&sealed.id)
            .bind(&sealed.key_ref)
            .bind(&sealed.nonce)
            .bind(&sealed.ciphertext)
            .execute(&mut *tx)
            .await?;
        let changes = op
            .changes
            .iter()
            .map(|change| match change {
                Change::SetSecret { provider_id, .. } => {
                    Ok(json!({"type":"setSecret","providerId":provider_id}))
                }
                change => serde_json::to_value(change),
            })
            .collect::<serde_json::Result<Vec<_>>>()?;
        let safe = json!({
            "schemaVersion": op.schema_version,
            "operationId": op.operation_id,
            "deviceId": op.device_id,
            "sequence": op.sequence,
            "changes": changes,
        });
        sqlx::query("INSERT INTO sync_outbox(operation_id,device_id,sequence,schema_version,safe_plan_json,wire_body_payload_id,status) VALUES(?,?,?,2,?,?,'queued')").bind(&op.operation_id).bind(&op.device_id).bind(op.sequence as i64).bind(serde_json::to_string(&safe)?).bind(&sealed.id).execute(&mut *tx).await?;
        sqlx::query("UPDATE sync_state SET last_allocated_sequence=? WHERE id=1 AND last_allocated_sequence<?").bind(op.sequence as i64).bind(op.sequence as i64).execute(&mut *tx).await?;
        tx.commit().await?;
        let _ = self.collect_locked(db).await;
        Ok(())
    }
}
