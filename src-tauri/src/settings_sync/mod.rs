//! 全局配置协议 v2 与原生同步服务。秘密值不通过普通读取 IPC 返回。
pub mod admin;
mod edits;
#[cfg(all(test, target_os = "windows"))]
mod live_harvest_test;
#[cfg(all(test, target_os = "windows"))]
mod live_native_tests;
pub(crate) mod local;
#[cfg(test)]
mod local_tests;
mod patch;
pub(crate) mod runtime;
#[cfg(all(test, target_os = "windows"))]
mod windows_process_test;
use crate::ai::{AiModelConfig, PromptTemplate, SaveProviderRequest};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::collections::HashSet;

pub const MAX_DOCUMENT_BYTES: usize = 2 * 1024 * 1024;
pub const MAX_CONFIG_BYTES: usize = 1024 * 1024;
const MAX_SAFE_INTEGER: u64 = 9_007_199_254_740_991;

#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Snapshot {
    pub schema_version: u32,
    pub revision: u64,
    pub config: Config,
}
#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Config {
    pub providers: Vec<Provider>,
    pub models: Vec<AiModelConfig>,
    pub templates: Vec<Template>,
    pub image_presets: Vec<ImagePreset>,
    pub defaults: Defaults,
    pub harvest: HarvestRules,
}
#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Provider {
    pub id: String,
    pub display_name: String,
    pub base_url: String,
    pub protocol: crate::ai::Protocol,
    pub compatibility: crate::ai::Compatibility,
}
#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Template {
    pub id: String,
    pub purpose: crate::ai::TemplatePurpose,
    pub name: String,
    pub system_prompt: String,
    pub user_prompt: String,
    pub model_config_id: Option<String>,
    pub candidate_count: u8,
    pub max_length: u16,
    pub pagination_options: Option<crate::ai::PaginationOptions>,
}
#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ImagePreset {
    pub channel: String,
    pub sub_channel: String,
    pub field: String,
    pub size: Option<crate::imaging::Size>,
    pub max_bytes: Option<u32>,
    pub format: Option<crate::imaging::Format>,
}
#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Defaults {
    pub title_template_id: Option<String>,
    pub pagination_template_id: Option<String>,
    #[serde(default)]
    pub body_organization_template_id: Option<String>,
}
#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct HarvestRules {
    pub auto_classify: bool,
    pub auto_tags: bool,
    pub auto_summary: bool,
    pub ai_auto_paginate: bool,
    #[serde(default)]
    pub ai_organize_body: bool,
    pub model_config_id: Option<String>,
}
// 不派生 Debug：网络请求可能含 API 密钥，只允许固定错误码进入日志。
#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Operation {
    pub schema_version: u32,
    pub operation_id: String,
    pub device_id: String,
    pub sequence: u64,
    pub changes: Vec<Change>,
}
#[derive(Clone, Deserialize, Serialize)]
#[serde(
    tag = "type",
    rename_all = "camelCase",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum Change {
    Create {
        entity: String,
        value: Value,
    },
    Set {
        target: Value,
        field: String,
        value: Value,
    },
    Delete {
        target: Value,
    },
    SetSecret {
        provider_id: String,
        value: String,
    },
    ClearSecret {
        provider_id: String,
    },
}
#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct SecretValue {
    pub provider_id: String,
    pub value: Option<String>,
}
#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Initialize {
    pub schema_version: u32,
    pub operation_id: String,
    pub device_id: String,
    pub sequence: u64,
    pub config: Config,
    pub secrets: Vec<SecretValue>,
}
#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Bootstrap {
    pub snapshot: Snapshot,
    pub secrets: Vec<SecretValue>,
}
#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Receipt {
    pub schema_version: u32,
    pub operation_id: String,
    pub device_id: String,
    pub sequence: u64,
    pub revision: u64,
}

#[derive(Debug, PartialEq, Eq)]
pub struct ProtocolError {
    pub code: &'static str,
}
type Result<T> = std::result::Result<T, ProtocolError>;
fn ensure(ok: bool, code: &'static str) -> Result<()> {
    if ok {
        Ok(())
    } else {
        Err(ProtocolError { code })
    }
}
const INVALID: ProtocolError = ProtocolError {
    code: "VALIDATION_FAILED",
};
const INVALID_DOCUMENT: ProtocolError = ProtocolError {
    code: "INVALID_DOCUMENT",
};
const UNKNOWN_FIELD: ProtocolError = ProtocolError {
    code: "UNKNOWN_FIELD",
};

fn valid(ok: bool) -> Result<()> {
    ensure(ok, INVALID.code)
}

fn object(v: &Value) -> Result<&serde_json::Map<String, Value>> {
    v.as_object().ok_or(INVALID)
}

fn keys<'a>(v: &'a Value, names: &[&str]) -> Result<&'a serde_json::Map<String, Value>> {
    let o = object(v)?;
    valid(o.len() == names.len() && names.iter().all(|n| o.contains_key(*n)))?;
    Ok(o)
}

fn decode<T: serde::de::DeserializeOwned>(value: Value) -> Result<T> {
    serde_json::from_value(value).map_err(|_| INVALID)
}

fn text(s: &str, max: usize) -> Result<()> {
    valid(!s.trim().is_empty() && s.chars().count() <= max)
}

fn counter(value: u64) -> Result<()> {
    valid((1..=MAX_SAFE_INTEGER).contains(&value))
}

fn size(v: &impl Serialize) -> usize {
    serde_json::to_vec(v).map_or(usize::MAX, |bytes| bytes.len())
}

impl Provider {
    fn validate(&self) -> Result<()> {
        let request = SaveProviderRequest {
            id: self.id.clone(),
            display_name: self.display_name.clone(),
            base_url: self.base_url.clone(),
            protocol: self.protocol,
            compatibility: self.compatibility.clone(),
            api_key: None,
            create_only: false,
        };
        valid(request.validate().is_ok() && !self.base_url.contains(['?', '#']))
    }
}

impl Template {
    fn validate(&self) -> Result<()> {
        let template = PromptTemplate {
            id: self.id.clone(),
            purpose: self.purpose,
            name: self.name.clone(),
            system_prompt: self.system_prompt.clone(),
            user_prompt: self.user_prompt.clone(),
            model_config_id: self.model_config_id.clone(),
            candidate_count: self.candidate_count,
            max_length: self.max_length,
            pagination_options: self.pagination_options.clone(),
            is_default: false,
        };
        if let Some(id) = &self.model_config_id {
            text(id, 100)?;
        }
        valid(
            template.validate().is_ok()
                && self
                    .pagination_options
                    .as_ref()
                    .is_none_or(|p| p.validate().is_ok()),
        )
    }
}

impl ImagePreset {
    fn validate(&self) -> Result<()> {
        text(&self.channel, 1024)?;
        text(&self.sub_channel, 1024)?;
        valid(matches!(self.field.as_str(), "titlePic" | "titlePic2"))?;
        valid(self.max_bytes.is_none_or(|n| (1..=20_971_520).contains(&n)))?;
        valid(self.size.is_none_or(|s| s.validate().is_ok()))
    }
}

fn unique<'a, T, K: Eq + std::hash::Hash>(
    rows: &'a [T],
    max: usize,
    key: impl Fn(&'a T) -> K,
    validate: impl Fn(&T) -> Result<()>,
) -> Result<HashSet<K>> {
    valid(rows.len() <= max)?;
    let mut seen = HashSet::new();
    for row in rows {
        validate(row)?;
        ensure(seen.insert(key(row)), "DUPLICATE_ENTITY")?;
    }
    Ok(seen)
}

impl Config {
    fn validate(&self) -> Result<()> {
        ensure(size(self) <= MAX_CONFIG_BYTES, "PAYLOAD_TOO_LARGE")?;
        let providers = unique(&self.providers, 64, |p| p.id.as_str(), Provider::validate)?;
        let models = unique(
            &self.models,
            1024,
            |m| m.id.as_str(),
            |m| valid(m.validate().is_ok()),
        )?;
        unique(&self.templates, 128, |t| t.id.as_str(), Template::validate)?;
        unique(
            &self.image_presets,
            2048,
            |p| (&p.channel, &p.sub_channel, &p.field),
            ImagePreset::validate,
        )?;
        let mut pairs = HashSet::new();
        for model in &self.models {
            ensure(
                providers.contains(model.provider_id.as_str()),
                "REFERENCE_NOT_FOUND",
            )?;
            ensure(
                pairs.insert((&model.provider_id, &model.model_id)),
                "DUPLICATE_ENTITY",
            )?;
        }
        for template in &self.templates {
            ensure(
                template
                    .model_config_id
                    .as_deref()
                    .is_none_or(|id| models.contains(id)),
                "REFERENCE_NOT_FOUND",
            )?;
        }
        use crate::ai::TemplatePurpose::*;
        for (id, purpose) in [
            (&self.defaults.title_template_id, Title),
            (&self.defaults.pagination_template_id, Pagination),
            (
                &self.defaults.body_organization_template_id,
                BodyOrganization,
            ),
        ] {
            if let Some(id) = id {
                text(id, 100)?;
                ensure(
                    self.templates
                        .iter()
                        .any(|t| t.id == *id && t.purpose == purpose),
                    "REFERENCE_NOT_FOUND",
                )?;
            }
        }
        if let Some(id) = &self.harvest.model_config_id {
            text(id, 100)?;
            valid(id.len() <= 100)?;
            ensure(models.contains(id.as_str()), "REFERENCE_NOT_FOUND")?;
        }
        Ok(())
    }
}

const PROVIDER_KEYS: &[&str] = &["id", "displayName", "baseUrl", "protocol", "compatibility"];
const MODEL_KEYS: &[&str] = &[
    "id",
    "providerId",
    "modelId",
    "displayName",
    "contextWindow",
    "maxOutputTokens",
    "reasoningEffort",
];
const TEMPLATE_KEYS: &[&str] = &[
    "id",
    "purpose",
    "name",
    "systemPrompt",
    "userPrompt",
    "modelConfigId",
    "candidateCount",
    "maxLength",
    "paginationOptions",
];
const PRESET_KEYS: &[&str] = &[
    "channel",
    "subChannel",
    "field",
    "size",
    "maxBytes",
    "format",
];

fn record_shape(v: &Value, fields: &[&str], nested: Option<&str>) -> Result<()> {
    let row = keys(v, fields)?;
    if let Some(value) = nested
        .and_then(|key| row.get(key))
        .filter(|value| !value.is_null())
    {
        object(value)?;
    }
    Ok(())
}

// Serde treats absent Option fields as None. The wire contract requires explicit nulls.
fn config_shape(v: &Value) -> Result<()> {
    let c = keys(
        v,
        &[
            "providers",
            "models",
            "templates",
            "imagePresets",
            "defaults",
            "harvest",
        ],
    )?;
    ensure(size(v) <= MAX_CONFIG_BYTES, "PAYLOAD_TOO_LARGE")?;
    for (name, fields, nested) in [
        ("providers", PROVIDER_KEYS, Some("compatibility")),
        ("models", MODEL_KEYS, None),
        ("templates", TEMPLATE_KEYS, Some("paginationOptions")),
        ("imagePresets", PRESET_KEYS, Some("size")),
    ] {
        for item in c.get(name).and_then(Value::as_array).ok_or(INVALID)? {
            record_shape(item, fields, nested)?;
        }
    }
    keys(
        c.get("defaults").ok_or(INVALID)?,
        &[
            "titleTemplateId",
            "paginationTemplateId",
            "bodyOrganizationTemplateId",
        ],
    )?;
    keys(
        c.get("harvest").ok_or(INVALID)?,
        &[
            "autoClassify",
            "autoTags",
            "autoSummary",
            "aiAutoPaginate",
            "aiOrganizeBody",
            "modelConfigId",
        ],
    )?;
    Ok(())
}

fn snapshot_from_value(value: Value) -> Result<Snapshot> {
    let object = keys(&value, &["schemaVersion", "revision", "config"])?;
    version(object)?;
    config_shape(object.get("config").ok_or(INVALID)?)?;
    let snapshot: Snapshot = decode(value)?;
    counter(snapshot.revision)?;
    snapshot.config.validate()?;
    Ok(snapshot)
}

#[cfg(test)]
fn validate_snapshot(v: &Value) -> Result<()> {
    snapshot_from_value(v.clone()).map(|_| ())
}

fn version(o: &serde_json::Map<String, Value>) -> Result<()> {
    ensure(
        o.get("schemaVersion") == Some(&json!(2)),
        "UNSUPPORTED_VERSION",
    )
}

fn envelope(version: u32, operation_id: &str, device_id: &str, sequence: u64) -> Result<()> {
    ensure(version == 2, "UNSUPPORTED_VERSION")?;
    for id in [operation_id, device_id] {
        let uuid = uuid::Uuid::parse_str(id).map_err(|_| INVALID)?;
        valid(
            uuid.get_version_num() == 4
                && uuid.get_variant() == uuid::Variant::RFC4122
                && uuid.to_string() == id,
        )?;
    }
    counter(sequence)
}

fn secret(value: &str) -> Result<()> {
    text(value, 8192)?;
    valid(value.len() <= 8192 && !value.chars().any(char::is_control))
}

fn secrets_shape(v: &Value) -> Result<()> {
    for row in v.as_array().ok_or(INVALID)? {
        keys(row, &["providerId", "value"])?;
    }
    Ok(())
}

fn secrets(values: &[SecretValue], config: &Config) -> Result<()> {
    let ids: HashSet<_> = config.providers.iter().map(|p| p.id.as_str()).collect();
    let mut seen = HashSet::new();
    for entry in values {
        ensure(
            ids.contains(entry.provider_id.as_str()),
            "REFERENCE_NOT_FOUND",
        )?;
        ensure(seen.insert(entry.provider_id.as_str()), "DUPLICATE_ENTITY")?;
        if let Some(value) = &entry.value {
            secret(value)?;
        }
    }
    valid(seen.len() == ids.len())
}

fn parsed_document(raw: &[u8]) -> Result<Value> {
    ensure(raw.len() <= MAX_DOCUMENT_BYTES, "PAYLOAD_TOO_LARGE")?;
    let mut value = serde_json::from_slice(raw).map_err(|_| INVALID_DOCUMENT)?;
    depth(&value, 0)?;
    normalize(&mut value);
    Ok(value)
}

fn bootstrap_from_value(value: Value) -> Result<Bootstrap> {
    let o = keys(&value, &["snapshot", "secrets"])?;
    let snapshot = snapshot_from_value(o.get("snapshot").ok_or(INVALID)?.clone())?;
    let values = o.get("secrets").ok_or(INVALID)?;
    secrets_shape(values)?;
    let secrets_values: Vec<SecretValue> = decode(values.clone())?;
    secrets(&secrets_values, &snapshot.config)?;
    Ok(Bootstrap {
        snapshot,
        secrets: secrets_values,
    })
}

fn parse_bootstrap(raw: &[u8]) -> Result<Bootstrap> {
    bootstrap_from_value(parsed_document(raw)?)
}

fn receipt_from_value(value: Value) -> Result<Receipt> {
    let o = keys(
        &value,
        &[
            "schemaVersion",
            "operationId",
            "deviceId",
            "sequence",
            "revision",
        ],
    )?;
    version(o)?;
    let receipt: Receipt = decode(value)?;
    envelope(
        receipt.schema_version,
        &receipt.operation_id,
        &receipt.device_id,
        receipt.sequence,
    )?;
    counter(receipt.revision)?;
    Ok(receipt)
}

fn parse_receipt(raw: &[u8]) -> Result<Receipt> {
    receipt_from_value(parsed_document(raw)?)
}

fn initialize_from_value(value: Value) -> Result<Initialize> {
    let o = keys(
        &value,
        &[
            "schemaVersion",
            "operationId",
            "deviceId",
            "sequence",
            "config",
            "secrets",
        ],
    )?;
    version(o)?;
    config_shape(o.get("config").ok_or(INVALID)?)?;
    secrets_shape(o.get("secrets").ok_or(INVALID)?)?;
    let init: Initialize = decode(value)?;
    envelope(
        init.schema_version,
        &init.operation_id,
        &init.device_id,
        init.sequence,
    )?;
    init.config.validate()?;
    secrets(&init.secrets, &init.config)?;
    Ok(init)
}

pub fn validate_document(
    raw: &[u8],
    kind: DocumentKind,
    current: Option<&Value>,
    deleted_keys: &[String],
) -> Result<Value> {
    let value = parsed_document(raw)?;
    match kind {
        DocumentKind::Snapshot => snapshot_from_value(value.clone()).map(|_| value),
        DocumentKind::Operation => {
            let snapshot = snapshot_from_value(current.ok_or(INVALID_DOCUMENT)?.clone())?;
            let operation = patch::operation_from_value(value)?;
            serde_json::to_value(operation.apply(snapshot, deleted_keys)?)
                .map_err(|_| INVALID_DOCUMENT)
        }
        DocumentKind::Initialize => initialize_from_value(value.clone()).map(|_| value),
        DocumentKind::Bootstrap => bootstrap_from_value(value.clone()).map(|_| value),
        DocumentKind::Receipt => receipt_from_value(value.clone()).map(|_| value),
    }
}

fn normalize(v: &mut Value) {
    match v {
        Value::Number(n) => {
            if let Some(x) = n.as_f64()
                && x >= 0.0
                && x <= MAX_SAFE_INTEGER as f64
                && x.fract() == 0.0
            {
                *v = json!(x as u64);
            }
        }
        Value::Array(a) => a.iter_mut().for_each(normalize),
        Value::Object(o) => o.values_mut().for_each(normalize),
        _ => (),
    }
}
fn depth(v: &Value, level: u32) -> Result<()> {
    ensure(level <= 32, "INVALID_DOCUMENT")?;
    match v {
        Value::Array(a) => {
            for v in a {
                depth(v, level + 1)?;
            }
        }
        Value::Object(o) => {
            for v in o.values() {
                depth(v, level + 1)?;
            }
        }
        _ => (),
    }
    Ok(())
}
#[derive(Clone, Copy, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum DocumentKind {
    Snapshot,
    Operation,
    Initialize,
    Bootstrap,
    Receipt,
}
#[cfg(test)]
mod tests;
