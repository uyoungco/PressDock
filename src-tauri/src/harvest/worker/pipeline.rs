use super::*;

// 调试完成与 CMS 创建成功使用不同返回值，禁止用 Ok(None) 冒充远端成功。
pub(super) enum Outcome {
    Created(Option<String>),
    DebugCompleted,
}

pub(super) async fn process(
    app: &AppHandle,
    context: &Context,
    stored: StoredJob,
) -> Result<Outcome, HarvestError> {
    if cfg!(feature = "android-demo") {
        return Err(HarvestError::new(
            "DEMO_ONLY",
            "演示版禁止访问真实采集、CMS 和 AI 接口",
        ));
    }
    let db = app.state::<Database>();
    let cms = app.state::<CmsService>();
    let options = &stored.options.processing;
    #[cfg(target_os = "android")]
    ensure_mobile_source(options)?;
    context.trace(
        app,
        "start",
        "input",
        // 调试地址可能携带连接凭据，不随任务配置写入 Console 日志。
        || json!({"job":stored.job,"options":{"sourceMode":options.source_mode,"cdpBrowser":options.cdp_browser,"developerMode":options.developer_mode,"autoClassify":options.auto_classify,"autoTags":options.auto_tags,"autoSummary":options.auto_summary,"aiOrganizeBody":options.ai_organize_body,"aiAutoPaginate":options.ai_auto_paginate,"modelConfigId":options.model_config_id}}),
    );
    let article = if let Some(prepared) = stored.prepared {
        context.trace(
            app,
            "checkpoint",
            "output",
            || json!({"raw":stored.raw,"formatted":stored.formatted,"prepared":prepared}),
        );
        for step in [
            "collecting",
            "formatting",
            "metadata",
            "organizing",
            "paginating",
        ] {
            context.trace(
                app,
                step,
                "skip",
                || json!({"reason":"复用已持久化的最终结果"}),
            );
        }
        prepared
    } else {
        let raw = if let Some(raw) = stored.raw {
            context.trace(
                app,
                "collecting",
                "skip",
                || json!({"reason":"复用不可变原文","raw":raw}),
            );
            raw
        } else {
            let (raw, final_url) = source::collect(app, context, &stored.job.url, options).await?;
            db.harvest_save_raw(&context.id, &raw, &final_url).await?;
            context.trace(
                app,
                "collecting",
                "output",
                || json!({"raw":raw,"finalUrl":final_url}),
            );
            raw
        };
        let mut article = if let Some(formatted) = stored.formatted {
            context.trace(
                app,
                "formatting",
                "skip",
                || json!({"reason":"复用后台格式化检查点","article":formatted}),
            );
            formatted
        } else {
            context
                .progress(app, Status::Running, Stage::Formatting)
                .await?;
            let html = content::clean_html(&raw.news_html);
            context.trace(
                app,
                "html.clean",
                "output",
                || json!({"input":raw.news_html,"output":html}),
            );
            context.trace(
                app,
                "formatting",
                "input",
                || json!({"endpoint":"/api/Util/FormatContent","content":html}),
            );
            let mut formatted = cms.harvest_format(&raw, &html, context.generation).await?;
            context.trace(app, "formatting", "output", || json!({"article":formatted}));
            formatted.news_text = content::with_breaks(&formatted.news_text);
            context.trace(
                app,
                "html.breaks",
                "output",
                || json!({"content":formatted.news_text}),
            );
            db.harvest_save_result(&context.id, &formatted, false)
                .await?;
            formatted
        };
        // 检查点保存整篇处理状态和精确输入，用于重启后校验；原文及 formatted 保持独立。
        let organization_input = article.news_text.clone();
        let checkpoint = stored.organized.filter(|c| {
            options.ai_organize_body
                && stored
                    .options
                    .organization_snapshot
                    .as_ref()
                    .is_some_and(|s| s.contract_version == 2)
                && c.input_html == organization_input
                && c.contract_version == 2
        });
        if let Some(checkpoint) = checkpoint {
            article = checkpoint.article;
            if let Some(warning) = &checkpoint.warning
                && !stored.job.warnings.contains(warning)
            {
                context.warning(app, warning).await?;
            }
            for step in ["metadata", "organizing"] {
                context.trace(
                    app,
                    step,
                    "skip",
                    || json!({"reason":"复用正文整理检查点","warning":checkpoint.warning}),
                );
            }
        } else {
            let needs_ai = options.auto_classify || options.auto_summary || options.auto_tags;
            let model = if needs_ai {
                if let Some(snapshot) = &stored.options.metadata_snapshot {
                    Some(snapshot.clone())
                } else if let Some(id) = &options.model_config_id {
                    db.ai_execution_snapshot(id).await?
                } else {
                    None
                }
            } else {
                None
            };
            if needs_ai && model.is_none() {
                context
                    .warning(app, "未配置元数据处理模型，元数据步骤已跳过，保留后台结果")
                    .await?;
            }
            if let Some(model) = &model
                && (options.auto_classify || options.auto_tags || options.auto_summary)
            {
                context
                    .progress(app, Status::Running, Stage::Metadata)
                    .await?;
                if let Err(error) =
                    content::metadata(app, context, options, &raw, &mut article, model).await
                {
                    if matches!(
                        error.code,
                        "AUTH_EXPIRED" | "SESSION_CHANGED" | "HARVEST_STORAGE"
                    ) {
                        return Err(error);
                    }
                    context.error(
                        app,
                        "metadata.fallback",
                        &error,
                        || json!({"article":article}),
                    );
                    context
                        .warning(app, &format!("AI 元数据已回退：{}", error.message))
                        .await?;
                }
            } else {
                context.trace(app, "metadata", "skip", || json!({"reason":if model.is_none() && needs_ai {"未配置模型"} else {"元数据开关均关闭"},"article":article}));
            }
            if options.ai_organize_body {
                if let Some(snapshot) = &stored.options.organization_snapshot {
                    context
                        .progress(app, Status::Running, Stage::Organizing)
                        .await?;
                    context.trace(
                        app,
                        "organizing",
                        "input",
                        || json!({"html":article.news_text,"configuration":snapshot}),
                    );
                    let ai = app.state::<AiService>();
                    let mut warning = None;
                    match organization::organize(&ai, snapshot, &article.title, &article.news_text)
                        .await
                    {
                        Ok(html) => {
                            cms.ensure_generation(context.generation).await?;
                            context.trace(app, "organizing", "output", || json!({"html":html}));
                            article.news_text = html;
                        }
                        Err(error) => {
                            if matches!(
                                error.code,
                                "AUTH_EXPIRED"
                                    | "SESSION_CHANGED"
                                    | "HARVEST_STORAGE"
                                    | "AI_STORAGE"
                                    | "AI_CREDENTIAL_STORE"
                                    | "HARVEST_CANCELLED"
                                    | "AI_CANCELLED"
                            ) {
                                return Err(error);
                            }
                            context.error(
                                app,
                                "organizing.fallback",
                                &error,
                                || json!({"article":article}),
                            );
                            let message = format!("正文整理已回退，保留原排版：{}", error.message);
                            context.warning(app, &message).await?;
                            warning = Some(message);
                        }
                    }
                    cms.ensure_generation(context.generation).await?;
                    db.harvest_save_organized(
                        &context.id,
                        &OrganizationCheckpoint {
                            input_html: organization_input,
                            contract_version: 2,
                            article: article.clone(),
                            warning,
                        },
                    )
                    .await?;
                } else {
                    context
                        .warning(
                            app,
                            "历史任务缺少正文整理快照，已跳过；新任务请检查正文整理模板配置",
                        )
                        .await?;
                }
            } else {
                context.trace(
                    app,
                    "organizing",
                    "skip",
                    || json!({"reason":"正文内容整理开关关闭"}),
                );
            }
        }
        if options.ai_auto_paginate {
            context
                .progress(app, Status::Running, Stage::Paginating)
                .await?;
            context.trace(app, "paginating", "input", || json!({"html":article.news_text,"configuration":stored.options.pagination_snapshot}));
            let ai = app.state::<AiService>();
            match pagination::paginate(
                &ai,
                &db,
                stored.options.pagination_snapshot.as_ref(),
                &article.title,
                &article.news_text,
            )
            .await
            {
                Ok(html) => {
                    cms.ensure_generation(context.generation).await?;
                    context.trace(app, "paginating", "output", || json!({"html":html}));
                    article.news_text = html;
                }
                Err(error) => {
                    if matches!(
                        error.code,
                        "AUTH_EXPIRED"
                            | "SESSION_CHANGED"
                            | "HARVEST_STORAGE"
                            | "AI_STORAGE"
                            | "HARVEST_CANCELLED"
                            | "AI_CANCELLED"
                    ) {
                        return Err(error);
                    }
                    context.error(
                        app,
                        "paginating.fallback",
                        &error,
                        || json!({"article":article}),
                    );
                    context
                        .warning(
                            app,
                            &format!("AI 自动分页已回退，保留原排版：{}", error.message),
                        )
                        .await?;
                }
            }
        } else {
            context.trace(
                app,
                "paginating",
                "skip",
                || json!({"reason":"AI 自动分页开关关闭"}),
            );
        }
        db.harvest_save_result(&context.id, &article, true).await?;
        article
    };
    cms.ensure_generation(context.generation).await?;
    context.trace(app, "payload", "output", || article.payload());
    // 调试分支在写提交意图之前结束；绝不调用 Article，也不留下 submitting/未知状态。
    if options.developer_mode {
        context.trace(
            app,
            "submitting",
            "skip",
            || json!({"reason":"开发者模式：仅保存本地结果，不创建 CMS 文章"}),
        );
        return Ok(Outcome::DebugCompleted);
    }
    db.harvest_submitting(&context.id).await?;
    changed(app);
    Ok(Outcome::Created(
        cms.harvest_submit(&article, context.generation).await?,
    ))
}
