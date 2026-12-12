# src/features

## Overview

前端业务特性模块层（Intermediate Blueprint），按领域划分为 13 个高内聚特性包。所有特性模块严格遵守 `UI -> 业务服务 -> 类型化 IPC -> Rust -> SQLx` 分层约束，不直接调用 Tauri `invoke` 或操作底层 SQLite；认证会话、业务查询缓存、全局配置同步写锁与跨端（桌面 / Android）交互差异均在本层统一收敛。

## Subdirectories & Boundaries

### 内容采编与工作区核心域

- [articles](./articles/README.md) - 本地文章状态汇总模型与带演示标识的静态文章数据集（原始素材与草稿分离）。
- [publishing](./publishing/README.md) - 发布任务领域模型与仅呈现失败态的演示占位数据（不模拟真实发布成功）。
- [dashboard](./dashboard/README.md) - 工作台首页汇总逻辑、当日正式采集统计、CMS 三审待办查询编排与近期采集记录卡片。
- [import](./import/README.md) - 素材导入与网页采集契约、串行防抖自动保存设置仓库、采集事件同步与桌面开发者调试工具。
- [channels](./channels/README.md) - CMS 渠道素材管理、双端草稿留存、LRU 字节上限代理图片缓存、当前页排序与桌面/移动端视图。
- [cms-articles](./cms-articles/README.md) - CMS 文章筛选、单篇/批量三级审核、转素材、TipTap 保护模式富文本编辑、配图/正文上传与手动/AI 语义分页。

### 平台能力、AI、图片与系统配置域

- [auth](./auth/README.md) - 桌面/原生端认证状态机服务、安全回跳路径校验及路由级会话恢复与守卫组件。
- [ai](./ai/README.md) - AI 提供商/模型目录与三类提示词模板管理、AI 标题优化弹窗及语义分页边界校验。
- [image-presets](./image-presets/README.md) - 按渠道/子渠道维度管理素材图片预设（`titlePic`/`titlePic2`）及上传前一致性门禁。
- [images](./images/README.md) - 本地静态图片检视、裁剪、缩放、格式转换、体积压缩与导出组件（页面与紧凑弹窗双形态）。
- [photocraft](./photocraft/README.md) - 独立离线工具 PhotoCraft 的前端原生启动入口组件与 IPC 映射。
- [settings](./settings/README.md) - 七大系统设置模块清单、桌面/移动端脏/忙状态上下文、离开拦截与编辑弹框容器。
- [settings-sync](./settings-sync/README.md) - 全局配置云同步状态机、写锁守卫 `guardSettingsWrite`、根级配置就绪门禁与异常恢复面板。
