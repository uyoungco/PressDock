# scripts

## Overview

`scripts` 目录提供 PressDock 的跨平台构建包装、本地工具链环境配置及离线/隔离质量评测脚本，涵盖 Tauri CLI 封装、Android ARM64 调试/演示 APK 构建（含 Windows 符号链接受限回退）、本地 Rust/Android PowerShell 环境脚本、隔离图片处理浏览器验收桥接，以及 AI 正文组织与智能分页离线评估工具。

## Interface

- Tauri CLI 包装 `scripts/tauri.mjs <args...>`：透传参数至 `node_modules/@tauri-apps/cli/tauri.js`；首参为 `android` 时自动注入 `VITE_PRESSDOCK_PLATFORM=android`、`VITE_PRESSDOCK_DEMO`、`GRADLE_USER_HOME`、`JAVA_HOME`、`ANDROID_HOME`、`NDK_HOME`（`ndk/28.2.13676358`）；检测到 `.tools/cargo` 时补齐 `CARGO_HOME`、`RUSTUP_HOME` 与 `PATH` `[tauri.mjs:env]` `[tauri.mjs:cli]`。
- Android APK 构建脚本：
  - `node scripts/build-android.mjs [--demo]` 与导出函数 `buildAndroid({ root, platform, demo })`：触发 Android ARM64 构建并返回退出码，`--demo` 传递 `PRESSDOCK_DEMO=1` 并启用 `--features android-demo` `[build-android.mjs:buildAndroid]` `[build-android.mjs:args]`。
  - `scripts/build-android.ps1 [-Demo]`：Windows PowerShell 构建入口，配置 `GRADLE_USER_HOME`（`.tools/android/gradle`）与 `PRESSDOCK_DEMO`，依赖 `NDK_HOME` `[build-android.ps1:$Demo]` `[build-android.ps1:GRADLE_USER_HOME]`。
- 本地工具链 PowerShell 脚本：
  - `scripts/use-local-android.ps1`：点源注入 `JAVA_HOME`（`.tools\android\java` 首个子目录）、`ANDROID_HOME`（`.tools\android\sdk`）、`NDK_HOME`（`ndk\28.2.13676358`）、`Path` 并调用 `use-local-rust.ps1` `[use-local-android.ps1:$env:JAVA_HOME]` `[use-local-android.ps1:$env:NDK_HOME]`。
  - `scripts/use-local-rust.ps1`：点源注入 `CARGO_HOME`（`.tools\cargo`）、`RUSTUP_HOME`（`.tools\rustup`）并前置 `.tools\cargo\bin` 到 `PATH` `[use-local-rust.ps1:$env:CARGO_HOME]`。
- 隔离图片处理验收服务 `scripts/image-qa.mjs`：监听本机 `127.0.0.1:1431`，提供 `GET /image-qa`（注入模拟 `window.__TAURI_INTERNALS__.invoke` 与 5 个内置预设 `none`/`square`/`format`/`size`/`limit`）及 `POST /__image-qa`（校验 `x-image-qa` 与 `x-image-qa-command`）；通过环境变量 `PRESSDOCK_IMAGE_QA_COMMAND`、`PRESSDOCK_IMAGE_QA_INPUT`、`PRESSDOCK_IMAGE_QA_OUTPUT` 桥接 Rust 测试二进制 `[image-qa.mjs:server]` `[image-qa.mjs:env]` `[image-qa.mjs:entry]`。
- AI 正文组织汇总脚本 `node scripts/body-organization-report.mjs <root> <originalCmsPath>`：读取评测目录与原始文章详情 JSON，利用 `metrics(html)`、`normalize(value)` 与 SHA-256 `hash(value)` 生成不含正文的评估汇总 `[body-organization-report.mjs:root]` `[body-organization-report.mjs:metrics]`。
- AI 智能分页评估脚本 `scripts/pagination-eval.mjs`：
  - 导出函数 `allowedBoundaries(blocks)`、`baselinePlan(blocks, bindings)`、`evaluate(fixture, result)`、`runSuite(options)` `[pagination-eval.mjs:allowedBoundaries]` `[pagination-eval.mjs:baselinePlan]` `[pagination-eval.mjs:evaluate]` `[pagination-eval.mjs:runSuite]`。
  - CLI 参数：`--fixtures <JSON>`、`--prompt <TXT>`、`--output <目录>`（默认 `.tools/pagination-eval`）、`--splits <逗号分隔>`、`--mode breaks|bindings`（CLI 默认 `bindings`）、`--thinking enabled|disabled`（默认 `disabled`）；密钥仅来自环境变量 `DEEPSEEK_API_KEY` `[pagination-eval.mjs:args]` `[pagination-eval.mjs:DEEPSEEK_API_KEY]`。

## Invariants

- `build-android.mjs` 拒绝除 `--demo` 外的未知参数；Windows 始终委托 `build-android.ps1`；非 Windows 构建前先删除旧 `app-arm64-debug.apk`，失败时输出 `.tools/android/build.log` 末尾 70 行并抛错 `[build-android.mjs:buildAndroid]` `[build-android.mjs:args]`。
- `build-android.ps1` 启用 `$ErrorActionPreference = 'Stop'`；仅当 `build.log` 出现 `'Creation symbolic link is not allowed for this system'` 时回退到复制 `.so` + `llvm-strip.exe` + `gradlew.bat -x rustBuildArm64Debug` 流程，并校验 APK 存在后才复制至 `artifacts/` `[build-android.ps1:$ErrorActionPreference]` `[build-android.ps1:$taskBuildCode]` `[build-android.ps1:$taskApk]`。
- `tauri.mjs` 仅在环境变量未定义且本地目录存在时补全工具链路径（兼容 macOS `Contents/Home`），并将子进程退出码透传至 `process.exitCode`；`use-local-android.ps1` 在 `.tools\android\java` 无子目录时抛错，`use-local-rust.ps1` 仅在 `.tools\cargo\bin\cargo.exe` 存在时修改环境 `[tauri.mjs:env]` `[use-local-android.ps1:$taskJava]` `[use-local-rust.ps1:$pressdockCargo]`。
- `image-qa.mjs` 仅绑定 `127.0.0.1:1431`（`strictPort: true`）；`/__image-qa` 强制 `POST`、单次随机 UUID `x-image-qa` token（否则 403）、白名单命令（`image_release`/`image_cancel`/`image_inspect`/`image_process`）、请求体 `<= 24 MiB`、二进制帧头 `>= 4` 字节及并发 Rust worker 上限 `4`；结束时 `finally` 必须清理 worker 与临时文件 `[image-qa.mjs:server]` `[image-qa.mjs:workers]`。
- `body-organization-report.mjs` 缺少位置参数立即抛错，过滤排除 `demo` 样本，永不输出业务正文（仅输出统计指标与 SHA-256 指纹）；每次 `metrics()` 必须 `doc.defaultView.close()`；轮次目录仅匹配 `/^v[1-6](?:-|$)/` 且含 `results.json` `[body-organization-report.mjs:root]` `[body-organization-report.mjs:metrics]` `[body-organization-report.mjs:rounds]`。
- `pagination-eval.mjs` 中 `allowedBoundaries` 禁止在末块、`keep_with_next`、`heading`/`source` 之后或 `caption` 之前切分，且要求前后累计字数均 `>= 100` 且中文双引号嵌套深度为 `0`；`baselinePlan` 要求每页含 `text`/`caption`、目标 240 字并对 `<100` 或 `>400` 字加罚 `1_000_000`；`evaluate` 仅接受唯一键 `break_after` 的严格递增有效索引并检测 `bound_content`/`expected_single_page`/`no_body`/`short_page`/`long_page`/`short_tail`；`runSuite` 要求 `apiKey` 非空且用例数 `1..32`，请求 DeepSeek 启用 `60000ms` 超时与 `redirect: "error"`，`bindings` 模式严格校验仅含无重叠递增的 `bind_after`/`prefer_after`，错误落盘仅写安全错误码且永不落盘密钥或远端原始文本 `[pagination-eval.mjs:allowedBoundaries]` `[pagination-eval.mjs:baselinePlan]` `[pagination-eval.mjs:evaluate]` `[pagination-eval.mjs:runSuite]`。

## Side Effects

- `build-android.mjs` 与 `build-android.ps1` 创建 `.tools/android` 与 `artifacts` 目录、删除旧 APK、覆写 `.tools/android/build.log`、拉起构建子进程（及回退分支中的 `llvm-strip.exe` / `gradlew.bat`），并将产物 APK 复制到 `artifacts/PressDock-android-{demo|debug}-arm64.apk` `[build-android.mjs:buildAndroid]` `[build-android.ps1:$taskArtifact]`。
- `tauri.mjs` 探测 `.tools` 路径并通过 `spawn` 启动 `@tauri-apps/cli` 子进程；`use-local-android.ps1` 与 `use-local-rust.ps1` 修改当前 PowerShell 会话的工具链环境变量 `[tauri.mjs:child]` `[use-local-android.ps1:$env:Path]` `[use-local-rust.ps1:$env:PATH]`。
- `image-qa.mjs` 写入 `.tools/image-qa/entry.tsx`，调用 `cargo test --locked --lib --no-run` 编译测试二进制，启动本机 Vite 服务，针对每次命令读写临时二进制/错误文件并 `spawn` 执行 `imaging::tests::qa_bridge`，收到 `SIGINT`/`SIGTERM` 时终止全部 worker 并关闭服务器 `[image-qa.mjs:built]` `[image-qa.mjs:server]` `[image-qa.mjs:workers]`。
- `body-organization-report.mjs` 读取评测目录下多个 JSON 与 `docs/ai-body-organization/prompts/v6.txt`，覆写 `docs/ai-body-organization/evaluation-summary.json` 并输出摘要到 stdout `[body-organization-report.mjs:output]`。
- `pagination-eval.mjs` 并发调用 `https://api.deepseek.com/chat/completions`，创建输出目录并写入 `<runLabel>.json` `[pagination-eval.mjs:runSuite]`。

## Verification

```bash
node --test scripts/pagination-eval.test.mjs
node --test scripts/build-android.test.mjs
```
