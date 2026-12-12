# src/pages/Login

## Overview

`src/pages/Login` 实现登录页面入口，根据当前认证会话状态处理恢复加载、恢复失败提示与安全回跳；在演示模式下提供带明确 Mock 标识的一键演示入口，在正式模式下提供桌面端账号密码登录表单与字段校验。

## Interface

- **登录页面组件** `[index.tsx:Login]`：默认导出无 props 页面组件 `Login()`，结合 `useAuth`、`authService`、`safeReturnPath`、`SessionLoading`、`RestoreFailure`、`isDesktop`、`isDemo` 与 `loginInputSchema` 渲染认证恢复态、演示版入口或正式登录表单。
- **表单提交处理器** `[index.tsx:submit]`：内部异步函数 `submit(event: React.FormEvent)`，执行输入校验、防并发锁定、调用 `authService.login` 并在结束后清空内存中的密码输入。

## Invariants

- **认证状态分支与回跳过滤** `[index.tsx:Login]`：`auth.status === "restoring"` 返回 `<SessionLoading />`，`"unavailable"` 返回 `<RestoreFailure />`，`"authenticated"` 立即通过 `<Navigate replace to={safeReturnPath(params.get("redirect"))} />` 安全重定向。
- **防重复提交与桌面端限制** `[index.tsx:Login]`、`[index.tsx:submit]`：通过 `submitting` ref 阻止并发登录请求；非桌面环境（`!desktop`）展示浏览器预览提示并禁用登录输入与提交交互。
- **表单校验与密码清理** `[index.tsx:submit]`、`[index.tsx:Login]`：正式提交前经 `loginInputSchema.safeParse` 校验并绑定无障碍错误属性（`aria-invalid`/`aria-describedby`）；请求结束在 `finally` 中无条件执行 `setPassword("")` 清空输入，不保存用户密码。
- **演示模式显式标识与隔离** `[index.tsx:Login]`：`isDemo()` 为真时隐藏正式登录表单，展示“PressDock 演示版”卡片并明确标注本机 Mock 数据与无网络权限，仅以固定演示凭据 `{ username: "demo", password: "demo" }` 登录。
- **分层调用约束** `[index.tsx:Login]`、`[index.tsx:submit]`：不直接调用 Tauri `invoke` 或本地凭据存储，所有认证交互均经 `authService.login` 与 `useAuth` 完成，登录错误由认证状态同步到页面 alert 区域展示。

## Side Effects

- **认证请求与持久化警告** `[index.tsx:Login]`、`[index.tsx:submit]`：调用 `authService.login` 提交正式或演示凭据；正式登录成功但 `!session.persistent` 时调用 `toast.warning` 提示会话无法持久化。
- **路由替换与状态复位** `[index.tsx:Login]`、`[index.tsx:submit]`：已认证时执行 `<Navigate replace />`；提交 `finally` 复位 `submitting.current` 并清空密码状态。

## Verification

- `npm test`
- `npm run lint`
- `npm run build`
