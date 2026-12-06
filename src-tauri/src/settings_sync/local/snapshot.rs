use super::*;
use sqlx::SqliteConnection;
use std::collections::HashMap;

impl LocalStore {
    pub async fn install(&self, db: &Database, mut boot: Bootstrap) -> SyncResult<()> {
        let _credentials = Self::credential_guard(db).await?;
        let raw = serde_json::to_vec(&boot)?;
        validate_document(&raw, DocumentKind::Bootstrap, None, &[])?;
        let cloud = boot.snapshot.clone();
        let mut snapshot = boot.snapshot;
        for pending in self.pending(db).await? {
            let op = patch::parse_operation(&pending.raw)?;
            snapshot = op.apply(snapshot, &[])?;
            for c in op.changes {
                match c {
                    Change::SetSecret { provider_id, value } => {
                        boot.secrets.retain(|s| s.provider_id != provider_id);
                        boot.secrets.push(SecretValue {
                            provider_id,
                            value: Some(value),
                        });
                    }
                    Change::ClearSecret { provider_id } => {
                        boot.secrets.retain(|s| s.provider_id != provider_id);
                        boot.secrets.push(SecretValue {
                            provider_id,
                            value: None,
                        });
                    }
                    _ => {}
                }
            }
        }
        let config = snapshot.config;
        boot.secrets
            .retain(|s| config.providers.iter().any(|p| p.id == s.provider_id));
        // 本机新增而尚未上报的提供商可以没有密钥；其余云端条目已由 bootstrap 全量验证。
        for p in &config.providers {
            if !boot.secrets.iter().any(|s| s.provider_id == p.id) {
                boot.secrets.push(SecretValue {
                    provider_id: p.id.clone(),
                    value: None,
                });
            }
        }
        let prepared = self.prepare(db, &config, &boot.secrets).await?;
        let generation = uuid::Uuid::new_v4().to_string();
        let result:SyncResult<()>=async {
            let mut tx=db.pool.begin().await?;
            sqlx::query("INSERT OR IGNORE INTO sync_credential_gc SELECT credential_ref FROM ai_providers WHERE credential_ref IS NOT NULL UNION SELECT credential_ref FROM sync_generation_secrets WHERE credential_ref IS NOT NULL").execute(&mut *tx).await?;
            apply_business(&mut tx,&config,&prepared.refs,None).await?;
            sqlx::query("INSERT INTO sync_generations(id,cloud_revision,config_json,secrets_ready) VALUES(?,?,?,1)").bind(&generation).bind(cloud.revision as i64).bind(serde_json::to_string(&cloud.config)?).execute(&mut *tx).await?;
            for (provider,reference) in &prepared.refs {sqlx::query("INSERT INTO sync_generation_secrets VALUES(?,?,?)").bind(&generation).bind(provider).bind(reference).execute(&mut *tx).await?;}
            sqlx::query("UPDATE sync_state SET active_generation=?,pending_generation=NULL,last_observed_revision=? WHERE id=1").bind(&generation).bind(cloud.revision as i64).execute(&mut *tx).await?;
            sqlx::query("DELETE FROM sync_generations WHERE id<>?").bind(&generation).execute(&mut *tx).await?;
            tx.commit().await?;Ok(())
        }.await;
        if result.is_err() {
            self.discard(&prepared).await;
        } else {
            let _ = self.collect_locked(db).await;
        }
        result
    }
}
pub(crate) async fn export(db: &Database) -> SyncResult<Config> {
    let ai = db.ai_settings().await?;
    let harvest = db.harvest_settings().await?;
    let mut image_presets = Vec::new();
    for group in db.list_channel_image_presets().await? {
        for (field, preset) in [
            ("titlePic", group.title_pic),
            ("titlePic2", group.title_pic2),
        ] {
            if preset.size.is_some() || preset.max_bytes.is_some() || preset.format.is_some() {
                image_presets.push(ImagePreset {
                    channel: group.channel.clone(),
                    sub_channel: group.sub_channel.clone(),
                    field: field.into(),
                    size: preset.size,
                    max_bytes: preset.max_bytes.map(|v| v as u32),
                    format: preset.format,
                });
            }
        }
    }
    let default = |purpose| {
        ai.templates
            .iter()
            .find(|t| t.is_default && t.purpose == purpose)
            .map(|t| t.id.clone())
    };
    let defaults = Defaults {
        title_template_id: default(crate::ai::TemplatePurpose::Title),
        pagination_template_id: default(crate::ai::TemplatePurpose::Pagination),
        body_organization_template_id: default(crate::ai::TemplatePurpose::BodyOrganization),
    };
    let config = Config {
        providers: ai
            .providers
            .into_iter()
            .map(|p| Provider {
                id: p.id,
                display_name: p.display_name,
                base_url: p.base_url,
                protocol: p.protocol,
                compatibility: p.compatibility,
            })
            .collect(),
        models: ai.models,
        templates: ai
            .templates
            .into_iter()
            .map(|t| Template {
                id: t.id,
                purpose: t.purpose,
                name: t.name,
                system_prompt: t.system_prompt,
                user_prompt: t.user_prompt,
                model_config_id: t.model_config_id,
                candidate_count: t.candidate_count,
                max_length: t.max_length,
                pagination_options: t.pagination_options,
            })
            .collect(),
        image_presets,
        defaults,
        harvest: HarvestRules {
            auto_classify: harvest.options.auto_classify,
            auto_tags: harvest.options.auto_tags,
            auto_summary: harvest.options.auto_summary,
            ai_auto_paginate: harvest.options.ai_auto_paginate,
            ai_organize_body: harvest.options.ai_organize_body,
            model_config_id: harvest.options.model_config_id,
        },
    };
    config.validate()?;
    Ok(config)
}
pub(super) async fn apply_business(
    conn: &mut SqliteConnection,
    config: &Config,
    refs: &HashMap<String, Option<String>>,
    local: Option<&crate::harvest::Settings>,
) -> SyncResult<()> {
    // 唯一一次事务切换；任务、素材、草稿表均不更新。
    sqlx::query("UPDATE harvest_settings SET model_config_id=NULL WHERE id=1")
        .execute(&mut *conn)
        .await?;
    for sql in [
        "DELETE FROM ai_prompt_templates",
        "DELETE FROM ai_models",
        "DELETE FROM ai_providers",
        "DELETE FROM channel_image_presets",
    ] {
        sqlx::query(sql).execute(&mut *conn).await?;
    }
    for p in &config.providers {
        sqlx::query("INSERT INTO ai_providers VALUES(?,?,?,?,?,?)")
            .bind(&p.id)
            .bind(&p.display_name)
            .bind(&p.base_url)
            .bind(p.protocol.as_str())
            .bind(refs.get(&p.id).and_then(|r| r.as_deref()))
            .bind(serde_json::to_string(&p.compatibility)?)
            .execute(&mut *conn)
            .await?;
    }
    for m in &config.models {
        sqlx::query("INSERT INTO ai_models VALUES(?,?,?,?,?,?,?)")
            .bind(&m.id)
            .bind(&m.provider_id)
            .bind(&m.model_id)
            .bind(&m.display_name)
            .bind(m.context_window)
            .bind(m.max_output_tokens)
            .bind(&m.reasoning_effort)
            .execute(&mut *conn)
            .await?;
    }
    for t in &config.templates {
        let default = match t.purpose {
            crate::ai::TemplatePurpose::Title => &config.defaults.title_template_id,
            crate::ai::TemplatePurpose::Pagination => &config.defaults.pagination_template_id,
            crate::ai::TemplatePurpose::BodyOrganization => {
                &config.defaults.body_organization_template_id
            }
        };
        sqlx::query("INSERT INTO ai_prompt_templates(id,name,system_prompt,user_prompt,model_config_id,candidate_count,max_length,is_default,purpose,pagination_options) VALUES(?,?,?,?,?,?,?,?,?,?)").bind(&t.id).bind(&t.name).bind(&t.system_prompt).bind(&t.user_prompt).bind(&t.model_config_id).bind(t.candidate_count).bind(t.max_length).bind(default.as_deref()==Some(t.id.as_str())).bind(t.purpose.as_str()).bind(t.pagination_options.as_ref().map(serde_json::to_string).transpose()?).execute(&mut *conn).await?;
    }
    for p in &config.image_presets {
        sqlx::query("INSERT INTO channel_image_presets VALUES(?,?,?,?)")
            .bind(&p.channel)
            .bind(&p.sub_channel)
            .bind(&p.field)
            .bind(serde_json::to_string(
                &json!({"size":p.size,"maxBytes":p.max_bytes,"format":p.format}),
            )?)
            .execute(&mut *conn)
            .await?;
    }
    let mut options: Value = if let Some(local) = local {
        serde_json::to_value(&local.options)?
    } else {
        let s: String = sqlx::query_scalar("SELECT options FROM harvest_settings WHERE id=1")
            .fetch_one(&mut *conn)
            .await?;
        serde_json::from_str(&s)?
    };
    let shared = serde_json::to_value(&config.harvest)?;
    for (k, v) in shared
        .as_object()
        .ok_or(SyncError::new("INVALID_DOCUMENT", false))?
    {
        options[k] = v.clone();
    }
    sqlx::query("UPDATE harvest_settings SET options=?,model_config_id=? WHERE id=1")
        .bind(serde_json::to_string(&options)?)
        .bind(&config.harvest.model_config_id)
        .execute(&mut *conn)
        .await?;
    if let Some(local) = local {
        sqlx::query("UPDATE harvest_settings SET retention_days=? WHERE id=1")
            .bind(local.retention_days)
            .execute(&mut *conn)
            .await?;
    }
    Ok(())
}

/// 基于表单打开时的基线生成字段修改；调用方仅将实际变化的字段交给此函数。
pub(crate) fn diff(old: &Config, new: &Config) -> SyncResult<Vec<Change>> {
    Ok(patch::diff(old, new)?)
}
