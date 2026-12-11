use super::*;
use crate::{
    ai::{PaginationOptions, Protocol},
    imaging::{Format, Size},
};
use std::collections::HashMap;

#[derive(Clone, Serialize, Deserialize)]
#[serde(
    tag = "entity",
    rename_all = "camelCase",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
enum Target {
    Provider {
        id: String,
    },
    Model {
        id: String,
    },
    Template {
        id: String,
    },
    ImagePreset {
        channel: String,
        sub_channel: String,
        field: String,
    },
    Defaults,
    Harvest,
}

impl Target {
    fn decode(value: Value) -> Result<Self> {
        let fields: &[&str] = match object(&value)?.get("entity").and_then(Value::as_str) {
            Some("provider" | "model" | "template") => &["entity", "id"],
            Some("imagePreset") => &["entity", "channel", "subChannel", "field"],
            Some("defaults" | "harvest") => &["entity"],
            _ => return Err(UNKNOWN_FIELD),
        };
        keys(&value, fields)?;
        let target: Self = decode(value)?;
        match &target {
            Self::Provider { id } => text(id, 64)?,
            Self::Model { id } | Self::Template { id } => text(id, 100)?,
            Self::ImagePreset {
                channel,
                sub_channel,
                field,
            } => {
                text(channel, 1024)?;
                text(sub_channel, 1024)?;
                valid(matches!(field.as_str(), "titlePic" | "titlePic2"))?;
            }
            Self::Defaults | Self::Harvest => (),
        }
        Ok(target)
    }

    fn key(&self) -> String {
        match self {
            Self::Provider { id } => json!(["provider", id]).to_string(),
            Self::Model { id } => json!(["model", id]).to_string(),
            Self::Template { id } => json!(["template", id]).to_string(),
            Self::ImagePreset {
                channel,
                sub_channel,
                field,
            } => json!(["imagePreset", channel, sub_channel, field]).to_string(),
            Self::Defaults => "defaults".into(),
            Self::Harvest => "harvest".into(),
        }
    }
}

// Each row declares its writable wire paths once, for both applying and generating patches.
macro_rules! patch_fields {
    ($fields:ident for $row:ty { $($variant:ident($value:ty) => $wire:literal : $($member:ident).+),+ $(,)? }) => {
        enum $fields { $($variant($value)),+ }
        impl $fields {
            fn has_field(field: &str) -> bool {
                matches!(field, $($wire)|+)
            }
            fn decode(field: &str, value: Value) -> Result<Self> {
                match field {
                    $($wire => {
                        // v2 字段只接受标量、对象或 null，拒绝 Serde 支持的结构体数组表示。
                        valid(!value.is_array())?;
                        decode(value).map(Self::$variant)
                    },)+
                    _ => Err(UNKNOWN_FIELD),
                }
            }
            fn apply(self, row: &mut $row) {
                match self { $(Self::$variant(value) => row.$($member).+ = value,)+ }
            }
            fn diff(before: &$row, after: &$row, target: &Value, changes: &mut Vec<Change>) -> serde_json::Result<()> {
                $(
                    let value = serde_json::to_value(&after.$($member).+)?;
                    if serde_json::to_value(&before.$($member).+)? != value {
                        changes.push(Change::Set { target: target.clone(), field: $wire.into(), value });
                    }
                )+
                Ok(())
            }
        }
    };
}

patch_fields!(ProviderField for Provider {
    BaseUrl(String) => "baseUrl": base_url,
    MaxTokensField(String) => "compatibility.maxTokensField": compatibility.max_tokens_field,
    SendStore(bool) => "compatibility.sendStore": compatibility.send_store,
    SystemRole(String) => "compatibility.systemRole": compatibility.system_role,
    DisplayName(String) => "displayName": display_name,
    Protocol(Protocol) => "protocol": protocol,
});
patch_fields!(ModelField for AiModelConfig {
    ContextWindow(Option<u32>) => "contextWindow": context_window,
    DisplayName(String) => "displayName": display_name,
    MaxOutputTokens(Option<u32>) => "maxOutputTokens": max_output_tokens,
    ModelId(String) => "modelId": model_id,
    ReasoningEffort(Option<String>) => "reasoningEffort": reasoning_effort,
});
patch_fields!(TemplateField for Template {
    CandidateCount(u8) => "candidateCount": candidate_count,
    MaxLength(u16) => "maxLength": max_length,
    ModelConfigId(Option<String>) => "modelConfigId": model_config_id,
    Name(String) => "name": name,
    PaginationOptions(Option<PaginationOptions>) => "paginationOptions": pagination_options,
    SystemPrompt(String) => "systemPrompt": system_prompt,
    UserPrompt(String) => "userPrompt": user_prompt,
});
patch_fields!(ImagePresetField for ImagePreset {
    Format(Option<Format>) => "format": format,
    MaxBytes(Option<u32>) => "maxBytes": max_bytes,
    Size(Option<Size>) => "size": size,
});
patch_fields!(DefaultsField for Defaults {
    BodyOrganization(Option<String>) => "bodyOrganizationTemplateId": body_organization_template_id,
    Pagination(Option<String>) => "paginationTemplateId": pagination_template_id,
    Title(Option<String>) => "titleTemplateId": title_template_id,
});
patch_fields!(HarvestField for HarvestRules {
    AiAutoPaginate(bool) => "aiAutoPaginate": ai_auto_paginate,
    AiOrganizeBody(bool) => "aiOrganizeBody": ai_organize_body,
    AutoClassify(bool) => "autoClassify": auto_classify,
    AutoSummary(bool) => "autoSummary": auto_summary,
    AutoTags(bool) => "autoTags": auto_tags,
    ModelConfigId(Option<String>) => "modelConfigId": model_config_id,
});

enum Entity {
    Provider(Provider),
    Model(AiModelConfig),
    Template(Template),
    ImagePreset(ImagePreset),
}

impl Entity {
    fn decode(entity: &str, value: Value) -> Result<Self> {
        match entity {
            "provider" => {
                record_shape(&value, PROVIDER_KEYS, Some("compatibility"))?;
                let row: Provider = decode(value)?;
                row.validate()?;
                Ok(Self::Provider(row))
            }
            "model" => {
                keys(&value, MODEL_KEYS)?;
                let row: AiModelConfig = decode(value)?;
                valid(row.validate().is_ok())?;
                Ok(Self::Model(row))
            }
            "template" => {
                record_shape(&value, TEMPLATE_KEYS, Some("paginationOptions"))?;
                let row: Template = decode(value)?;
                row.validate()?;
                Ok(Self::Template(row))
            }
            "imagePreset" => {
                record_shape(&value, PRESET_KEYS, Some("size"))?;
                let row: ImagePreset = decode(value)?;
                row.validate()?;
                Ok(Self::ImagePreset(row))
            }
            _ => Err(UNKNOWN_FIELD),
        }
    }

    fn target(&self) -> Target {
        match self {
            Self::Provider(row) => provider_target(row),
            Self::Model(row) => model_target(row),
            Self::Template(row) => template_target(row),
            Self::ImagePreset(row) => preset_target(row),
        }
    }

    fn insert(self, config: &mut Config) -> Result<()> {
        match self {
            Self::Provider(row) => insert(&mut config.providers, row, |a, b| a.id == b.id),
            Self::Model(row) => insert(&mut config.models, row, |a, b| a.id == b.id),
            Self::Template(row) => insert(&mut config.templates, row, |a, b| a.id == b.id),
            Self::ImagePreset(row) => insert(&mut config.image_presets, row, same_preset),
        }
    }
}

fn insert<T>(list: &mut Vec<T>, row: T, same: impl Fn(&T, &T) -> bool) -> Result<()> {
    ensure(
        !list.iter().any(|existing| same(existing, &row)),
        "DUPLICATE_ENTITY",
    )?;
    list.push(row);
    Ok(())
}

fn same_preset(a: &ImagePreset, b: &ImagePreset) -> bool {
    a.channel == b.channel && a.sub_channel == b.sub_channel && a.field == b.field
}

fn position<T>(rows: &[T], matches: impl FnMut(&T) -> bool) -> Result<usize> {
    rows.iter().position(matches).ok_or(ProtocolError {
        code: "ENTITY_NOT_FOUND",
    })
}

enum ChangeOp {
    Create(Entity),
    Set {
        target: Target,
        field: String,
        value: Value,
    },
    Delete(Target),
    SetSecret {
        provider_id: String,
        value: String,
    },
    ClearSecret {
        provider_id: String,
    },
}

impl TryFrom<Change> for ChangeOp {
    type Error = ProtocolError;

    fn try_from(change: Change) -> Result<Self> {
        Ok(match change {
            Change::Create { entity, value } => Self::Create(Entity::decode(&entity, value)?),
            Change::Set {
                target,
                field,
                value,
            } => Self::Set {
                target: Target::decode(target)?,
                field,
                value,
            },
            Change::Delete { target } => Self::Delete(Target::decode(target)?),
            Change::SetSecret { provider_id, value } => Self::SetSecret { provider_id, value },
            Change::ClearSecret { provider_id } => Self::ClearSecret { provider_id },
        })
    }
}

fn touch(touched: &mut HashMap<String, Vec<String>>, key: String, field: &str) -> Result<()> {
    let old = touched.entry(key).or_default();
    ensure(
        !old.iter().any(|s| s == field || s == "*") && (field != "*" || old.is_empty()),
        "DUPLICATE_CHANGE",
    )?;
    old.push(field.to_owned());
    Ok(())
}

impl Target {
    fn set(
        self,
        field: &str,
        value: Value,
        config: &mut Config,
        touched: &mut HashMap<String, Vec<String>>,
    ) -> Result<()> {
        let key = self.key();
        macro_rules! apply {
            ($fields:ident, $row:expr) => {{
                // 与 Worker 校验顺序保持一致：字段白名单 -> 重复变更 -> 目标存在 -> 字段值类型。
                ensure($fields::has_field(field), UNKNOWN_FIELD.code)?;
                touch(touched, key, field)?;
                let row = $row;
                let field_value = $fields::decode(field, value)?;
                field_value.apply(row);
            }};
        }
        match self {
            Self::Provider { id } => apply!(ProviderField, {
                let i = position(&config.providers, |row| row.id == id)?;
                &mut config.providers[i]
            }),
            Self::Model { id } => apply!(ModelField, {
                let i = position(&config.models, |row| row.id == id)?;
                &mut config.models[i]
            }),
            Self::Template { id } => apply!(TemplateField, {
                let i = position(&config.templates, |row| row.id == id)?;
                &mut config.templates[i]
            }),
            Self::ImagePreset {
                channel,
                sub_channel,
                field: image_field,
            } => apply!(ImagePresetField, {
                let i = position(&config.image_presets, |p| {
                    p.channel == channel && p.sub_channel == sub_channel && p.field == image_field
                })?;
                &mut config.image_presets[i]
            }),
            Self::Defaults => apply!(DefaultsField, &mut config.defaults),
            Self::Harvest => apply!(HarvestField, &mut config.harvest),
        }
        Ok(())
    }

    fn delete(self, config: &mut Config, touched: &mut HashMap<String, Vec<String>>) -> Result<()> {
        ensure(
            !matches!(self, Self::Defaults | Self::Harvest),
            UNKNOWN_FIELD.code,
        )?;
        touch(touched, self.key(), "*")?;
        match self {
            Self::Provider { id } => {
                config
                    .providers
                    .remove(position(&config.providers, |p| p.id == id)?);
            }
            Self::Model { id } => {
                config
                    .models
                    .remove(position(&config.models, |m| m.id == id)?);
            }
            Self::Template { id } => {
                config
                    .templates
                    .remove(position(&config.templates, |t| t.id == id)?);
            }
            Self::ImagePreset {
                channel,
                sub_channel,
                field,
            } => {
                config
                    .image_presets
                    .remove(position(&config.image_presets, |p| {
                        p.channel == channel && p.sub_channel == sub_channel && p.field == field
                    })?);
            }
            Self::Defaults | Self::Harvest => return Err(UNKNOWN_FIELD),
        }
        Ok(())
    }
}

fn change_shape(value: &Value) -> Result<()> {
    let o = object(value)?;
    let fields: &[&str] = match o.get("type").and_then(Value::as_str) {
        Some("create") => &["type", "entity", "value"],
        Some("set") => &["type", "target", "field", "value"],
        Some("delete") => &["type", "target"],
        Some("setSecret") => &["type", "providerId", "value"],
        Some("clearSecret") => &["type", "providerId"],
        _ => return Err(UNKNOWN_FIELD),
    };
    keys(value, fields)?;
    for name in ["entity", "field"] {
        if let Some(value) = o.get(name) {
            ensure(value.is_string(), UNKNOWN_FIELD.code)?;
        }
    }
    Ok(())
}

pub(super) fn operation_from_value(value: Value) -> Result<Operation> {
    let o = keys(
        &value,
        &[
            "schemaVersion",
            "operationId",
            "deviceId",
            "sequence",
            "changes",
        ],
    )?;
    version(o)?;
    // Validate the envelope before classifying changes so protocol mismatches win over patch errors.
    envelope(
        2,
        o.get("operationId")
            .and_then(Value::as_str)
            .ok_or(INVALID)?,
        o.get("deviceId").and_then(Value::as_str).ok_or(INVALID)?,
        o.get("sequence").and_then(Value::as_u64).ok_or(INVALID)?,
    )?;
    let changes = o.get("changes").and_then(Value::as_array).ok_or(INVALID)?;
    valid((1..=128).contains(&changes.len()))?;
    for change in changes {
        change_shape(change)?;
    }
    decode(value)
}

pub(super) fn parse_operation(raw: &[u8]) -> Result<Operation> {
    operation_from_value(parsed_document(raw)?)
}

impl Operation {
    pub(super) fn apply(
        &self,
        mut snapshot: Snapshot,
        deleted_keys: &[String],
    ) -> Result<Snapshot> {
        ensure(snapshot.schema_version == 2, "UNSUPPORTED_VERSION")?;
        counter(snapshot.revision)?;
        snapshot.config.validate()?;
        envelope(
            self.schema_version,
            &self.operation_id,
            &self.device_id,
            self.sequence,
        )?;
        valid((1..=128).contains(&self.changes.len()))?;
        let mut touched = HashMap::new();
        let mut secret_ids = HashSet::new();
        let config = &mut snapshot.config;
        for change in &self.changes {
            match ChangeOp::try_from(change.clone())? {
                ChangeOp::Create(entity) => {
                    let key = entity.target().key();
                    touch(&mut touched, key.clone(), "*")?;
                    ensure(!deleted_keys.contains(&key), "ENTITY_DELETED")?;
                    entity.insert(config)?;
                }
                ChangeOp::Set {
                    target,
                    field,
                    value,
                } => target.set(&field, value, config, &mut touched)?,
                ChangeOp::Delete(target) => target.delete(config, &mut touched)?,
                ChangeOp::SetSecret { provider_id, value } => {
                    text(&provider_id, 64)?;
                    ensure(secret_ids.insert(provider_id), "DUPLICATE_CHANGE")?;
                    secret(&value)?;
                }
                ChangeOp::ClearSecret { provider_id } => {
                    text(&provider_id, 64)?;
                    ensure(secret_ids.insert(provider_id), "DUPLICATE_CHANGE")?;
                }
            }
        }
        config.validate()?;
        for id in secret_ids {
            ensure(
                config.providers.iter().any(|p| p.id == id),
                "REFERENCE_NOT_FOUND",
            )?;
        }
        counter(snapshot.revision + 1)?;
        snapshot.revision += 1;
        Ok(snapshot)
    }
}

fn provider_target(row: &Provider) -> Target {
    Target::Provider { id: row.id.clone() }
}
fn model_target(row: &AiModelConfig) -> Target {
    Target::Model { id: row.id.clone() }
}
fn template_target(row: &Template) -> Target {
    Target::Template { id: row.id.clone() }
}
fn preset_target(row: &ImagePreset) -> Target {
    Target::ImagePreset {
        channel: row.channel.clone(),
        sub_channel: row.sub_channel.clone(),
        field: row.field.clone(),
    }
}

fn diff_rows<T: Serialize>(
    before: &[T],
    after: &[T],
    entity: &str,
    same: impl Fn(&T, &T) -> bool,
    target: impl Fn(&T) -> Target,
    diff: impl Fn(&T, &T, &Value, &mut Vec<Change>) -> serde_json::Result<()>,
    changes: &mut Vec<Change>,
) -> serde_json::Result<()> {
    for row in before {
        if !after.iter().any(|item| same(row, item)) {
            changes.push(Change::Delete {
                target: serde_json::to_value(target(row))?,
            });
        }
    }
    for row in after {
        if let Some(previous) = before.iter().find(|item| same(item, row)) {
            diff(previous, row, &serde_json::to_value(target(row))?, changes)?;
        } else {
            changes.push(Change::Create {
                entity: entity.into(),
                value: serde_json::to_value(row)?,
            });
        }
    }
    Ok(())
}

pub(super) fn diff(before: &Config, after: &Config) -> serde_json::Result<Vec<Change>> {
    let mut changes = Vec::new();
    diff_rows(
        &before.providers,
        &after.providers,
        "provider",
        |a, b| a.id == b.id,
        provider_target,
        ProviderField::diff,
        &mut changes,
    )?;
    diff_rows(
        &before.models,
        &after.models,
        "model",
        |a, b| a.id == b.id,
        model_target,
        ModelField::diff,
        &mut changes,
    )?;
    diff_rows(
        &before.templates,
        &after.templates,
        "template",
        |a, b| a.id == b.id,
        template_target,
        TemplateField::diff,
        &mut changes,
    )?;
    diff_rows(
        &before.image_presets,
        &after.image_presets,
        "imagePreset",
        same_preset,
        preset_target,
        ImagePresetField::diff,
        &mut changes,
    )?;
    DefaultsField::diff(
        &before.defaults,
        &after.defaults,
        &serde_json::to_value(Target::Defaults)?,
        &mut changes,
    )?;
    HarvestField::diff(
        &before.harvest,
        &after.harvest,
        &serde_json::to_value(Target::Harvest)?,
        &mut changes,
    )?;
    Ok(changes)
}
