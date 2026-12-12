# workers

## Overview

`workers` 目录承载 PressDock 部署在 Cloudflare Workers 边缘平台上的独立服务端工作负载，与桌面/移动端 Tauri 客户端通过受鉴权的 HTTPS API 协作。

## Subdirectories & Boundaries

- [./settings-sync/README.md](./settings-sync/README.md)：PressDock 全局配置同步 Cloudflare Worker（D1 持久化、CMS Bearer 鉴权、协议 v2 差量同步与加密密钥管理）。
