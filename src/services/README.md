# services

## Overview

`src/services` 构成 PressDock 前端的数据访问与后端通信服务层，承接上层 UI/Hooks 与底层 Rust/Tauri 命令之间的类型化边界：统一封装文章适配器抽象、本地仓储实现与全部按业务域划分的 Tauri IPC 客户端，隔离组件层与底层 `invoke` 及存储细节。

## Subdirectories & Boundaries

- [./cms/README.md](./cms/README.md)：本地文章 `CmsAdapter` 契约、内存演示适配器 `MockCmsAdapter` 及基于运行环境的 `articleService` 工厂选择。
- [./storage/README.md](./storage/README.md)：Tauri 环境下的本地文章仓储 `LocalArticleRepository`，将 `CmsAdapter` 方法映射到类型化 IPC 命令。
- [./tauri/README.md](./tauri/README.md)：唯一前端 ↔ Rust/Tauri 类型化 IPC 通道，提供会话纪元防串读、错误与认证过期统一处理、二进制帧编解码、Android 传输降级及 AI/文章/CMS/采集/图片/设置同步/系统等全部域客户端。
