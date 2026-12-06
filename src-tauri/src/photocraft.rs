#[cfg(desktop)]
use tauri::Manager;

#[cfg(desktop)]
const LABEL: &str = "photocraft";

// 使用上游实际偏好字段设置默认简体中文，仅替换“自动”或尚未配置的语言。
// 保留其他偏好及用户明确选择的语言；不修改原始发布包或主窗口浏览器配置。
#[cfg(desktop)]
const DEFAULT_LANGUAGE: &str = r#"(() => {
  try {
    const key = 'photocraft.preferences';
    const preferences = JSON.parse(localStorage.getItem(key) || '{}');
    if (preferences.interface?.language && preferences.interface.language !== 'auto') return;
    preferences.interface = {...preferences.interface, language: 'zh-hans'};
    localStorage.setItem(key, JSON.stringify(preferences));
  } catch {
    // 浏览器偏好不可用时交由上游按默认值启动，不阻断工具加载。
    console.warn('PhotoCraft 默认语言初始化失败');
  }
})()"#;

#[cfg(desktop)]
pub(crate) fn open(app: &tauri::AppHandle) -> tauri::Result<()> {
    use tauri::{WebviewUrl, WebviewWindowBuilder, webview::DownloadEvent};
    use tauri_plugin_dialog::DialogExt;

    if let Some(window) = app.get_webview_window(LABEL) {
        // 聚焦已有实例而不重新导航，保留未保存的编辑内容。
        window.unminimize()?;
        window.show()?;
        return window.set_focus();
    }

    let window = WebviewWindowBuilder::new(
        app,
        LABEL,
        WebviewUrl::CustomProtocol(
            "photocraft://localhost/"
                .parse()
                .expect("固定 PhotoCraft URL"),
        ),
    )
    .title("PhotoCraft")
    .inner_size(1280., 800.)
    .min_inner_size(900., 600.)
    .use_https_scheme(true)
    .initialization_script(DEFAULT_LANGUAGE)
    // 由网页接收图片拖放与剪贴板操作，不由 Tauri 拦截为应用事件。
    .disable_drag_drop_handler()
    .enable_clipboard_access()
    .on_download(|webview, event| match event {
        // 网页保存和导出生成 Blob，沿用系统下载目录与内核重名处理。
        DownloadEvent::Requested { url, .. } => url.scheme() == "blob",
        DownloadEvent::Finished { success: false, .. } => {
            webview
                .dialog()
                .message("文件下载失败，请检查系统下载目录后重新导出。")
                .title("PhotoCraft 导出失败")
                .kind(tauri_plugin_dialog::MessageDialogKind::Error)
                .show(|_| {});
            true
        }
        _ => true,
    })
    .build()?;
    window.set_focus()
}

#[cfg(desktop)]
fn asset_entry(path: &str) -> Option<(&'static str, &'static str)> {
    // 仅允许精确白名单路径，禁止路径拼接遍历读取任意磁盘文件。
    match path {
        "/" | "/index.html" => Some(("text/html; charset=utf-8", "index.html")),
        "/photocraft-web-boot-f1b57f4718fcff8.js" => {
            Some(("text/javascript", "photocraft-web-boot-f1b57f4718fcff8.js"))
        }
        "/photocraft-web-boot-f1b57f4718fcff8_bg.wasm" => Some((
            "application/wasm",
            "photocraft-web-boot-f1b57f4718fcff8_bg.wasm",
        )),
        "/app/photocraft-web.js" => Some(("text/javascript", "app/photocraft-web.js")),
        "/app/parts.txt" => Some(("text/plain", "app/parts.txt")),
        "/app/photocraft-web-caa57f60c12c8283.part-aa" => Some((
            "application/octet-stream",
            "app/photocraft-web-caa57f60c12c8283.part-aa",
        )),
        // 发布包脚本从 app/ 相对导入 snippets，但实际文件位于根目录。
        "/snippets/eframe-d31a8450ea12dfc1/inline0.js"
        | "/app/snippets/eframe-d31a8450ea12dfc1/inline0.js" => Some((
            "text/javascript",
            "snippets/eframe-d31a8450ea12dfc1/inline0.js",
        )),
        "/LICENSE-MIT" => Some(("text/plain; charset=utf-8", "LICENSE-MIT")),
        "/LICENSE-APACHE" => Some(("text/plain; charset=utf-8", "LICENSE-APACHE")),
        "/NOTICE" => Some(("text/plain; charset=utf-8", "NOTICE")),
        "/ATTRIBUTION.md" => Some(("text/plain; charset=utf-8", "ATTRIBUTION.md")),
        _ => None,
    }
}

#[cfg(desktop)]
fn read_asset(app: Option<&tauri::AppHandle>, relative: &str) -> Option<Vec<u8>> {
    // 优先读取随安装包分发的外部资源目录；仅开发/测试构建允许回退到仓库 vendor 目录，
    // 防止发布构建在构建机上掩盖资源漏打包并避免泄露构建机源码路径。
    if let Some(candidate) = app
        .and_then(|handle| handle.path().resource_dir().ok())
        .map(|dir| dir.join("photocraft").join(relative))
        && let Ok(bytes) = std::fs::read(&candidate)
    {
        return Some(bytes);
    }
    #[cfg(any(debug_assertions, test))]
    {
        let workspace = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("../vendor/photocraft-web-0.23.1")
            .join(relative);
        if let Ok(bytes) = std::fs::read(&workspace) {
            return Some(bytes);
        }
    }
    None
}

#[cfg(desktop)]
pub(crate) fn resource(
    context: tauri::UriSchemeContext<'_, tauri::Wry>,
    request: tauri::http::Request<Vec<u8>>,
) -> tauri::http::Response<std::borrow::Cow<'static, [u8]>> {
    use std::borrow::Cow;
    use tauri::http::{Method, Response, StatusCode};

    let (status, mime, body): (_, _, Cow<'static, [u8]>) = if context.webview_label() != LABEL {
        (
            StatusCode::FORBIDDEN,
            "text/plain",
            Cow::Borrowed(b"Forbidden"),
        )
    } else if !matches!(*request.method(), Method::GET | Method::HEAD) {
        (
            StatusCode::METHOD_NOT_ALLOWED,
            "text/plain",
            Cow::Borrowed(b"Method not allowed"),
        )
    } else if let Some((mime, relative)) = asset_entry(request.uri().path()) {
        match read_asset(Some(context.app_handle()), relative) {
            Some(bytes) => (StatusCode::OK, mime, Cow::Owned(bytes)),
            None => (
                StatusCode::NOT_FOUND,
                "text/plain",
                Cow::Borrowed(b"Not found"),
            ),
        }
    } else {
        (
            StatusCode::NOT_FOUND,
            "text/plain",
            Cow::Borrowed(b"Not found"),
        )
    };
    Response::builder()
        .status(status)
        .header("Content-Type", mime)
        .header("Content-Length", body.len())
        .header("Cache-Control", "no-cache")
        // 静态资源无业务数据；允许 WebKit 对自定义协议的模块和 fetch 请求。
        .header("Access-Control-Allow-Origin", "*")
        // 上游引导页使用内联模块与 WASM；此策略仅属于 PhotoCraft 协议。
        .header("Content-Security-Policy", "default-src 'self'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; connect-src 'self'; font-src 'self' data:; object-src 'none'; base-uri 'self'; frame-src 'none'")
        .body(if request.method() == Method::HEAD {
            Cow::Borrowed(&[][..])
        } else {
            body
        })
        .expect("固定 PhotoCraft 资源响应")
}

#[cfg(all(test, desktop))]
mod tests {
    use super::*;

    #[test]
    fn photocraft_whitelist_reads_vendor_assets_and_rejects_traversal() {
        let (mime, relative) = asset_entry("/").expect("根路径应在白名单中");
        assert_eq!(mime, "text/html; charset=utf-8");
        let html = read_asset(None, relative).expect("应从外部资源目录读取 index.html");
        assert!(!html.is_empty());

        assert!(asset_entry("/../Cargo.toml").is_none());
        assert!(asset_entry("/etc/passwd").is_none());

        for path in [
            "/",
            "/index.html",
            "/photocraft-web-boot-f1b57f4718fcff8.js",
            "/photocraft-web-boot-f1b57f4718fcff8_bg.wasm",
            "/app/photocraft-web.js",
            "/app/parts.txt",
            "/app/photocraft-web-caa57f60c12c8283.part-aa",
            "/snippets/eframe-d31a8450ea12dfc1/inline0.js",
            "/app/snippets/eframe-d31a8450ea12dfc1/inline0.js",
            "/LICENSE-MIT",
            "/LICENSE-APACHE",
            "/NOTICE",
            "/ATTRIBUTION.md",
        ] {
            let (_, rel) = asset_entry(path).expect("白名单路径应匹配");
            let bytes = read_asset(None, rel).expect("白名单资源必须存在于 vendor 目录");
            assert!(!bytes.is_empty(), "{rel} 不应为空");
        }
    }

    fn merge_patch(target: &mut serde_json::Value, patch: serde_json::Value) {
        match (target, patch) {
            (serde_json::Value::Object(base), serde_json::Value::Object(overlay)) => {
                for (key, value) in overlay {
                    if value.is_null() {
                        base.remove(&key);
                    } else if let Some(existing) = base.get_mut(&key) {
                        merge_patch(existing, value);
                    } else {
                        base.insert(key, value);
                    }
                }
            }
            (slot, replacement) => *slot = replacement,
        }
    }

    #[test]
    fn photocraft_resources_are_desktop_only_and_excluded_from_android_config() {
        let base: serde_json::Value =
            serde_json::from_str(include_str!("../tauri.conf.json")).unwrap();
        // 共享主配置不得包含桌面专属 PhotoCraft 资源，防止被 Android/iOS 继承。
        assert!(base["bundle"].get("resources").is_none());

        let mut android = base.clone();
        merge_patch(
            &mut android,
            serde_json::from_str(include_str!("../tauri.android.conf.json")).unwrap(),
        );
        assert!(android["bundle"].get("resources").is_none());

        for (name, raw) in [
            ("macos", include_str!("../tauri.macos.conf.json")),
            ("windows", include_str!("../tauri.windows.conf.json")),
            ("linux", include_str!("../tauri.linux.conf.json")),
        ] {
            let mut merged = base.clone();
            merge_patch(&mut merged, serde_json::from_str(raw).unwrap());
            assert_eq!(
                merged["bundle"]["resources"]["../vendor/photocraft-web-0.23.1"],
                serde_json::json!("photocraft"),
                "{name} 平台配置应包含 PhotoCraft 外部资源映射"
            );
        }
    }
}
