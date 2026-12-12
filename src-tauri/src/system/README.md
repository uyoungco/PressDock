# system

## Overview

定义应用基础元信息结构体 `AppInfo` 并提供纯只读查询函数，返回应用名称、编译期包版本号及目标操作系统名称。

## Interface

- `[mod.rs:AppInfo]`：公开结构体（派生 `serde::Serialize`），字段为 `name: &'static str`、`version: &'static str`、`platform: &'static str`。
- `[mod.rs:app_info]`：公开函数 `pub fn app_info() -> AppInfo`，返回包含当前应用静态元信息的 `AppInfo` 实例。

## Invariants

- `[mod.rs:AppInfo]`：全部字段均为 `&'static str`，仅承载编译期确定的静态只读元信息。
- `[mod.rs:app_info]`：`name` 固定为 `"PressDock"`，`version` 取自编译期宏 `env!("CARGO_PKG_VERSION")`，`platform` 取自 `std::env::consts::OS`。

## Side Effects

None

## Verification

在 `src-tauri` 目录下执行：

```bash
cargo test --locked
```
