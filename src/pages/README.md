# src/pages

## Overview

`src/pages` 是 PressDock 前端路由页面层根目录（不含直接业务源码），按业务域拆分各页面模块。所有页面均严格遵循 `UI → 业务服务 → 类型化 IPC → Rust → SQLx` 分层约束，不直接调用 Tauri `invoke` 或 SQL，并通过 URL 参数、Jotai 状态与平台分支适配桌面端与 Android 移动端交互。

## Subdirectories & Boundaries

- **[`Articles`](./Articles/README.md)**：CMS 文章管理与三级待审核工作台，按平台与演示态切换 Android 演示降级提示、桌面端表格工作台与移动端懒加载卡片列表，承载筛选校验、审核、编辑、转渠道素材与原图预览。
- **[`Channels`](./Channels/README.md)**：渠道素材管理页面，负责 URL 查询参数初始化与记忆恢复、桌面端表格与懒加载移动端视图切换、筛选、当前页排序、素材详情查看及增删改编排。
- **[`Dashboard`](./Dashboard/README.md)**：工作台首页，在演示模式下显式隔离真实统计，在正式模式下展示当日采集指标、CMS 三级待审核概览、异常提醒与近期采集任务。
- **[`Images`](./Images/README.md)**：本地静态图片处理页，校验 JPG/PNG/WebP 文件与体积，集成 `ImageProcessor` 执行裁剪/压缩，并通过 `imageService` 支持可取消的另存导出与 Android 回显适配。
- **[`Import`](./Import/README.md)**：新闻素材采集页面，按桌面与 Android 分流渲染工作区与表格模型，管理链接校验、幂等入队、按日查询、候选标签页选择及删除/CMS 核对二次确认弹窗。
- **[`Login`](./Login/README.md)**：登录认证页面，按会话恢复态处理加载、失败提示与 `safeReturnPath` 回跳；演示模式提供带显式 Mock 标识的一键入口，正式模式提供桌面端表单校验与提交后内存密码清理。
- **[`Publish`](./Publish/README.md)**：发布管理页面，显式声明外部 CMS 发布接口未接入，筛选待发布（`review`）稿件并展示仅用于呈现失败状态的演示任务及发布连接检查入口。
- **[`Settings`](./Settings/README.md)**：系统设置页面，按平台分发桌面端紧凑标签页与移动端层级导航视图，懒加载装配采集、图片预设、AI 模型与提示词模板等七大设置模块，并统一管理主题、健康检查、配置同步锁定与离开拦截。
