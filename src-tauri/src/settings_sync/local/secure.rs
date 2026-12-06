use super::*;
use aes_gcm::{
    Aes256Gcm, Nonce,
    aead::{Aead, AeadCore, KeyInit, OsRng, Payload},
};
use base64::{Engine, engine::general_purpose::STANDARD};
use sqlx::Row;
use std::collections::HashMap;

pub(in crate::settings_sync) struct Prepared {
    pub refs: HashMap<String, Option<String>>,
    created: Vec<String>,
}
pub(super) struct Sealed {
    pub(super) id: String,
    pub(super) key_ref: String,
    pub(super) nonce: Vec<u8>,
    pub(super) ciphertext: Vec<u8>,
}
fn credential_error() -> SyncError {
    SyncError::new("SYNC_CREDENTIAL_STORE", true)
}
impl LocalStore {
    pub(in crate::settings_sync) async fn credential_guard(
        db: &Database,
    ) -> SyncResult<std::fs::File> {
        let rows = sqlx::query("PRAGMA database_list")
            .fetch_all(&db.pool)
            .await?;
        let path = rows
            .iter()
            .find(|row| row.get::<String, _>("name") == "main")
            .map(|row| row.get::<String, _>("file"))
            .filter(|path| !path.is_empty())
            .ok_or(SyncError::new("SYNC_STORAGE", true))?;
        let mut path = std::ffi::OsString::from(path);
        path.push(".settings-sync.lock");
        // 操作系统锁随进程退出释放；避免另一个进程回收正在准备的凭据。
        tokio::task::spawn_blocking(move || {
            let file = std::fs::File::options()
                .read(true)
                .write(true)
                .create(true)
                .truncate(false)
                .open(path)?;
            file.lock()?;
            Ok::<_, std::io::Error>(file)
        })
        .await
        .map_err(|_| SyncError::new("SYNC_STORAGE", true))?
        .map_err(|_| SyncError::new("SYNC_STORAGE", true))
    }
    pub async fn load(&self, reference: &str) -> SyncResult<String> {
        let vault = self.vault.clone();
        let reference = reference.to_string();
        tokio::task::spawn_blocking(move || vault.load(&reference))
            .await
            .map_err(|_| credential_error())?
            .map_err(Into::into)
    }
    async fn save(&self, reference: &str, value: String) -> SyncResult<()> {
        let vault = self.vault.clone();
        let reference = reference.to_string();
        tokio::task::spawn_blocking(move || vault.save(&reference, &value))
            .await
            .map_err(|_| credential_error())?
            .map_err(Into::into)
    }
    pub async fn clear(&self, reference: &str) -> bool {
        let vault = self.vault.clone();
        let reference = reference.to_string();
        matches!(
            tokio::task::spawn_blocking(move || vault.clear(&reference)).await,
            Ok(Ok(()))
        )
    }
    pub async fn collect(&self, db: &Database) -> SyncResult<()> {
        let _credentials = Self::credential_guard(db).await?;
        self.collect_locked(db).await
    }
    pub(super) async fn collect_locked(&self, db: &Database) -> SyncResult<()> {
        let refs:Vec<String>=sqlx::query_scalar("SELECT credential_ref FROM sync_credential_gc WHERE credential_ref NOT IN (SELECT credential_ref FROM ai_providers WHERE credential_ref IS NOT NULL UNION SELECT credential_ref FROM sync_generation_secrets WHERE credential_ref IS NOT NULL UNION SELECT credential_ref FROM sync_recovery_credentials UNION SELECT credential_key_ref FROM sync_secure_payloads UNION SELECT json_extract(options,'$.metadataSnapshot.credentialRef') FROM harvest_jobs WHERE json_extract(options,'$.metadataSnapshot.credentialRef') IS NOT NULL UNION SELECT json_extract(options,'$.paginationSnapshot.execution.credentialRef') FROM harvest_jobs WHERE json_extract(options,'$.paginationSnapshot.execution.credentialRef') IS NOT NULL UNION SELECT json_extract(options,'$.organizationSnapshot.execution.credentialRef') FROM harvest_jobs WHERE json_extract(options,'$.organizationSnapshot.execution.credentialRef') IS NOT NULL)").fetch_all(&db.pool).await?;
        for reference in refs {
            if self.clear(&reference).await {
                sqlx::query("DELETE FROM sync_credential_gc WHERE credential_ref=?")
                    .bind(reference)
                    .execute(&db.pool)
                    .await?;
            }
        }
        Ok(())
    }
    pub(in crate::settings_sync) async fn prepare(
        &self,
        db: &Database,
        config: &Config,
        secrets: &[SecretValue],
    ) -> SyncResult<Prepared> {
        let mut prepared = Prepared {
            refs: HashMap::new(),
            created: Vec::new(),
        };
        for p in &config.providers {
            if let Some(s) = secrets.iter().find(|s| s.provider_id == p.id) {
                if let Some(value) = &s.value {
                    let reference = format!("sync-secret-{}", uuid::Uuid::new_v4());
                    if let Err(error) =
                        sqlx::query("INSERT OR IGNORE INTO sync_credential_gc VALUES(?)")
                            .bind(&reference)
                            .execute(&db.pool)
                            .await
                    {
                        self.discard(&prepared).await;
                        return Err(error.into());
                    }
                    if let Err(e) = self.save(&reference, value.clone()).await {
                        self.discard(&prepared).await;
                        return Err(e);
                    }
                    // 只有读回成功才允许切换生效版本。
                    if self.load(&reference).await.as_deref() != Ok(value.as_str()) {
                        self.clear(&reference).await;
                        self.discard(&prepared).await;
                        return Err(credential_error());
                    }
                    prepared.created.push(reference.clone());
                    prepared.refs.insert(p.id.clone(), Some(reference));
                } else {
                    prepared.refs.insert(p.id.clone(), None);
                }
            } else {
                prepared
                    .refs
                    .insert(p.id.clone(), db.ai_credential_ref(&p.id).await?);
            }
        }
        Ok(prepared)
    }
    pub(super) async fn discard(&self, prepared: &Prepared) {
        for r in &prepared.created {
            self.clear(r).await;
        }
    }
    pub(super) async fn seal(&self, db: &Database, id: &str, raw: &[u8]) -> SyncResult<Sealed> {
        let key = Aes256Gcm::generate_key(OsRng);
        let nonce = Aes256Gcm::generate_nonce(&mut OsRng);
        let ciphertext = Aes256Gcm::new(&key)
            .encrypt(
                &nonce,
                Payload {
                    msg: raw,
                    aad: id.as_bytes(),
                },
            )
            .map_err(|_| credential_error())?;
        let key_ref = format!("sync-payload-{id}");
        sqlx::query("INSERT OR IGNORE INTO sync_credential_gc VALUES(?)")
            .bind(&key_ref)
            .execute(&db.pool)
            .await?;
        self.save(&key_ref, STANDARD.encode(key)).await?;
        Ok(Sealed {
            id: id.to_string(),
            key_ref,
            nonce: nonce.to_vec(),
            ciphertext,
        })
    }
    pub async fn unseal(&self, db: &Database, id: &str) -> SyncResult<Vec<u8>> {
        let row=sqlx::query("SELECT credential_key_ref,nonce,ciphertext FROM sync_secure_payloads WHERE id=? AND encryption_version=1").bind(id).fetch_one(&db.pool).await?;
        let key = STANDARD
            .decode(self.load(row.try_get("credential_key_ref")?).await?)
            .map_err(|_| credential_error())?;
        let nonce: Vec<u8> = row.try_get("nonce")?;
        let ciphertext: Vec<u8> = row.try_get("ciphertext")?;
        if nonce.len() != 12 {
            return Err(credential_error());
        }
        Aes256Gcm::new_from_slice(&key)
            .map_err(|_| credential_error())?
            .decrypt(
                Nonce::from_slice(&nonce),
                Payload {
                    msg: &ciphertext,
                    aad: id.as_bytes(),
                },
            )
            .map_err(|_| credential_error())
    }
}
