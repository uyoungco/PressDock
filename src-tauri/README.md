# src-tauri

## Overview

PressDock 的 Tauri 2 跨平台原生后端工程根目录，定义 `pressdock` / `pressdock_lib` Rust crate 的依赖矩阵与跨平台条件编译、构建期 61 个 ACL 命令清单生成与校验、基础及分平台 Tauri 打包配置（桌面端内置 PhotoCraft 静态资源，Android 启用自动主窗口与裁剪权限集），以及桌面端与 Android 主窗口的最小权限能力清单（`capabilities/`）。

下属目录文档：

- [./src/README.md](./src/README.md)：Rust 后端应用入口、`pressdock_lib` 装配层、PhotoCraft/Android 平台桥接与 8 个业务子模块。
- [./migrations/README.md](./migrations/README.md)：14 个按序号执行的 SQLite/SQLx 数据库迁移脚本（`0001`–`0014`）。
- [./android/README.md](./android/README.md)：Android 原生 Tauri 插件（`AndroidKeyStore` 加密存储、独立采集 WebView、前后台/返回键桥接、SAF 文档写入）。
- [./examples/README.md](./examples/README.md)：3 个 `settings-sync` 运维管理与实网探针 CLI 示例。

## Interface

- `[Cargo.toml:package]` / `[Cargo.toml:lib]` / `[Cargo.toml:features]`：定义 `pressdock` v0.1.0（Rust 2024）、库目标 `pressdock_lib`（`crate-type = ["staticlib", "cdylib", "rlib"]`）及 `android-demo` 编译特性开关。
- `[Cargo.toml:dependencies]` / `[Cargo.toml:target]` / `[Cargo.toml:profile.release]`：声明 Tauri 2（含 `devtools`、`opener`、`dialog`）、SQLx 0.9（`sqlite-bundled` + `migrate`）、Tokio 1、Reqwest 0.13.5、Hyper 1 / `tokio-tungstenite`、AES-GCM 0.10.3、HTML 解析与图像处理链；非 Android 启用 `keyring` + `native-tls`/`system-proxy`，Android 启用 `rustls` + `rustls-platform-verifier` + `jni`；release 开启 `lto`、`codegen-units = 1`、`panic = "abort"`、`strip = true`。
- `[build.rs:main]`：通过 `tauri_build::try_build` 注册 `AppManifest::commands` 共 61 个应用命令用于生成 ACL 权限定义。
- `[tauri.conf.json:build]` / `[tauri.conf.json:app.windows]` / `[tauri.conf.json:app.security]`：衔接前端 `npm run dev` / `npm run build`（`../dist`），声明应用标识 `com.example.pressdock`、主窗口默认配置（`create: false`、`dragDropEnabled: false`、1280x800 / 最小 900x600）与生产/开发 CSP。
- `[tauri.android.conf.json:app]`：覆盖 Android 主窗口为 `create: true` 并显式限定 `app.security.capabilities = ["android"]`。
- `[tauri.linux.conf.json:bundle.resources]` / `[tauri.macos.conf.json:bundle.resources]` / `[tauri.windows.conf.json:bundle.resources]`：桌面三平台将 `../vendor/photocraft-web-0.23.1` 打包进资源目录 `photocraft`。
- `[capabilities/default.json:permissions]`：为 `windows`/`linux`/`macOS` 的 `main` 窗口授予 63 项权限（事件监听/取消监听 + 全部 61 个应用命令）。
- `[capabilities/android.json:permissions]`：为 `android` 的 `main` 窗口授予 56 项权限（事件监听/取消监听 + 54 个命令，裁剪 7 项桌面专属命令权限）。

## Invariants

- `[build.rs:main]`：Android 目标下 `CARGO_FEATURE_ANDROID_DEMO` 与环境变量 `PRESSDOCK_DEMO == "1"` 必须严格一致，否则构建期 `assert_eq!` 失败。
- `[build.rs:main]`：禁用 `tauri-build` 默认 Windows 清单，统一通过链接器嵌入 `Microsoft.Windows.Common-Controls` v6.0.0.0 清单，保证主程序与 Webview 测试宿主均可用 `TaskDialogIndirect`。
- `[capabilities/default.json:windows]` / `[capabilities/android.json:windows]`：所有能力集仅绑定 `["main"]` 窗口，PhotoCraft 独立窗口与来源采集窗口均不获得任何业务 IPC 权限。
- `[tauri.conf.json:app.security]`：生产 CSP 强制 `object-src 'none'; frame-src 'none'` 且 `connect-src` 仅允许 `ipc:` 与 `http://ipc.localhost`，阻断前端直连外部业务 HTTP 服务。
- `[tauri.conf.json:app.windows]` / `[tauri.android.conf.json:app]`：桌面端主窗口 `create: false` 以便后端受控注入初始化脚本，Android 覆写为 `create: true`。
- `[capabilities/android.json:permissions]`：Android 裁剪 7 项桌面专属权限（`allow-harvest-open-devtools`、`allow-harvest-bridge-status`、`allow-harvest-install-userscript`、`allow-harvest-select-source-tab`、`allow-open-photocraft`、`allow-list-articles`、`allow-create-demo-article`）。
- `[Cargo.toml:dependencies]`：SQLite 由 `sqlite-bundled` 静态内置；Android 禁用 `keyring` 与 `native-tls`，强制 `rustls` + `rustls-platform-verifier`。

## Side Effects

- `[build.rs:main]`：输出 `cargo:rerun-if-env-changed=PRESSDOCK_DEMO` 与 `cargo:rerun-if-changed=migrations`；调用 `tauri_build::try_build` 生成 ACL 权限元数据；Windows 目标注入 `/MANIFEST:EMBED` 与 Common Controls v6 链接参数。
- `[tauri.conf.json:build]`：开发与打包时触发 `npm run dev` / `npm run build` 并读取 `../dist`。
- `[tauri.linux.conf.json:bundle.resources]` / `[tauri.macos.conf.json:bundle.resources]` / `[tauri.windows.conf.json:bundle.resources]`：桌面打包阶段将 `../vendor/photocraft-web-0.23.1` 复制至安装包 `photocraft` 资源目录。

## Verification

在 `src-tauri` 目录下执行：

```bash
cargo test --locked
```
