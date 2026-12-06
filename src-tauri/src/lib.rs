pub mod ai;
pub mod cms;
mod commands;
mod database;
mod error;
mod harvest;
mod imaging;
mod photocraft;
mod platform;
pub mod settings_sync;
mod system;
mod window_policy;
use tauri::Manager;

// 统一封装 generate_context!()，确保整个 crate 只展开一次，避免 macOS 下 _EMBED_INFO_PLIST 符号重定义。
pub(crate) fn app_context<R: tauri::Runtime>() -> tauri::Context<R> {
    tauri::generate_context!()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default();
    // 独立协议直接提供内嵌资源，开发与安装包均不依赖额外 HTTP 服务。
    #[cfg(desktop)]
    let builder = builder.register_uri_scheme_protocol("photocraft", photocraft::resource);
    #[cfg(target_os = "android")]
    let builder = builder.plugin(platform::init());
    builder
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .manage(std::sync::Arc::new(imaging::ImageJobs::default()))
        .manage(commands::DraftGate::default())
        .setup(|app| {
            let directory = app.path().app_data_dir()?;
            // 合并前置数据库初始化、状态恢复与配置读取为单次 block_on；
            // 历史过期清理下沉到 harvest::start 异步执行，避免阻塞主窗口首屏渲染。
            #[cfg(feature = "android-demo")]
            let (database, developer_mode, demo) = tauri::async_runtime::block_on(async {
                tokio::fs::create_dir_all(&directory).await?;
                let database = database::Database::open(&directory.join("pressdock.db")).await?;
                // 先恢复不确定状态，禁止启动后重发上次未记账的 CMS 写入。
                database.harvest_recover().await?;
                let developer_mode = database.harvest_settings().await?.options.developer_mode;
                let demo = cms::demo::DemoCms::new(database.pool.clone()).await?;
                Ok::<_, Box<dyn std::error::Error>>((database, developer_mode, demo))
            })?;
            #[cfg(not(feature = "android-demo"))]
            let (database, developer_mode) = tauri::async_runtime::block_on(async {
                tokio::fs::create_dir_all(&directory).await?;
                let database = database::Database::open(&directory.join("pressdock.db")).await?;
                // 先恢复不确定状态，禁止启动后重发上次未记账的 CMS 写入。
                database.harvest_recover().await?;
                let developer_mode = database.harvest_settings().await?.options.developer_mode;
                Ok::<_, Box<dyn std::error::Error>>((database, developer_mode))
            })?;
            app.manage(window_policy::WindowPolicy(
                std::sync::atomic::AtomicBool::new(developer_mode),
            ));
            app.manage(database);
            app.manage(ai::AiService::new()?);
            app.manage(settings_sync::runtime::SettingsSync::new()?);
            let cms = cms::CmsService::new(&directory)?;
            #[cfg(feature = "android-demo")]
            let cms = cms.with_demo(demo);
            app.manage(cms);
            // 构造时即预置启动清理门控：早到的桥接或前端写请求会等待清理完成，
            // 同时允许主窗口先创建再派发后台清理任务，避免首屏初始化争抢资源。
            app.manage(harvest::HarvestService::new_pending_cleanup(None));
            #[cfg(target_os = "android")]
            platform::bind(app.handle());
            // 所有业务状态注册完成且清理门控就绪后再启动本机油猴桥接，杜绝启动窗口期的竞态；
            // 监听失败由设置页展示，不阻止桌面应用启动。
            #[cfg(desktop)]
            app.manage(tauri::async_runtime::block_on(
                harvest::bridge::Bridge::start(app.handle().clone()),
            ));
            // 手动沿用 main 配置创建窗口，以便在任何页面脚本之前安装全局右键规则。
            #[cfg(desktop)]
            {
                let config = app
                    .config()
                    .app
                    .windows
                    .iter()
                    .find(|window| window.label == "main")
                    .expect("主窗口配置");
                tauri::WebviewWindowBuilder::from_config(app, config)?
                    .initialization_script_for_all_frames(window_policy::main_script(
                        developer_mode,
                    ))
                    .on_page_load(|window, _| window_policy::apply(&window))
                    .build()?;
            }
            // 主窗口创建完成后再派发异步历史清理与采集后台循环，进一步降低首屏竞争。
            #[cfg(any(desktop, target_os = "android"))]
            harvest::start(app.handle().clone());
            #[cfg(not(feature = "android-demo"))]
            settings_sync::runtime::start_background(app.handle().clone());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::settings_sync_start,
            commands::settings_sync_manual,
            commands::settings_sync_status,
            commands::settings_sync_wake,
            commands::settings_sync_resolve,
            commands::ai_clear_provider_secret,
            commands::harvest_set_developer_mode,
            commands::harvest_open_devtools,
            commands::harvest_load_settings,
            commands::harvest_save_settings,
            commands::harvest_list_jobs,
            commands::harvest_enqueue,
            commands::harvest_bridge_status,
            commands::harvest_install_userscript,
            commands::harvest_job_action,
            commands::harvest_select_source_tab,
            commands::ai_load_settings,
            commands::ai_save_provider,
            commands::ai_save_model,
            commands::ai_save_template,
            commands::ai_delete_config,
            commands::ai_list_models,
            commands::ai_test_model,
            commands::ai_suggest_titles,
            commands::ai_suggest_pagination,
            commands::ai_cancel,
            commands::channel_draft_load,
            commands::channel_draft_save,
            commands::channel_draft_clear,
            commands::get_app_info,
            commands::open_photocraft,
            commands::health_check,
            commands::list_articles,
            commands::create_demo_article,
            commands::cms_list_articles,
            commands::cms_list_article_classes,
            commands::cms_get_article,
            commands::cms_update_article,
            commands::cms_review_article,
            commands::cms_review_articles,
            commands::cms_add_article_to_promote,
            commands::cms_login,
            commands::cms_restore_session,
            commands::cms_logout,
            commands::cms_list_promote_channels,
            commands::cms_list_promote_data,
            commands::cms_load_promote_image,
            commands::cms_get_promote_data,
            commands::cms_create_promote_data,
            commands::cms_update_promote_data,
            commands::cms_delete_promote_data,
            commands::cms_save_promote_order,
            commands::cms_upload_promote_image,
            commands::open_external_link,
            commands::image_inspect,
            commands::image_process,
            commands::image_cancel,
            commands::image_release,
            commands::image_export,
            commands::list_channel_image_presets,
            commands::save_channel_image_presets
        ])
        .build(app_context())
        .expect("error while building tauri application")
        .run(|app, event| {
            // 应用退出时释放本程序的 CDP 连接，用户浏览器及标签页继续保留。
            if matches!(event, tauri::RunEvent::Exit) {
                #[cfg(desktop)]
                app.state::<harvest::bridge::Bridge>().stop();
                app.state::<harvest::HarvestService>().stop();
            }
        });
}
