# Auth (`src/features/auth`)

## Overview

本模块实现桌面端认证状态机服务、安全回跳路径校验以及路由级会话守卫与恢复状态界面。`service.ts` 通过模块级状态快照、单调递增操作版本号与订阅监听集合协调会话恢复、登录、登出与认证过期处理，并在账号切换或登出时同步维护业务查询缓存与本地编辑缓冲；`components.tsx` 提供挂载期会话恢复边界、加载态与恢复失败提示界面以及受保护路由守卫。

## Interface

- `[service.ts:AuthSnapshot]`：认证状态快照类型，包含 `status`（`"restoring" | "authenticating" | "authenticated" | "anonymous" | "unavailable"`）、`session`（`AuthSession | null`）与 `error`（`string | null`）。
- `[service.ts:authService]`：认证服务单例，暴露 `subscribe(listener)`、`getSnapshot()`、`restore()`、`login(input: LoginInput)`、`logout()` 与 `useLoginForm()`。
- `[service.ts:safeReturnPath]`：登录后回跳路径安全校验与规范化函数 `(value: string | null) => string`，校验不通过时回退至 `homePath()`。
- `[components.tsx:SessionBoundary]`：路由会话恢复边界组件，挂载时触发 `authService.restore()` 并渲染 React Router `<Outlet />`。
- `[components.tsx:SessionLoading]`：无参数加载状态组件，渲染 `role="status"` 的会话验证中提示。
- `[components.tsx:RestoreFailure]`：无参数恢复失败界面组件，读取 `useAuth()` 展示 `role="alert"` 的错误信息并提供“重试”与“重新登录”操作。
- `[components.tsx:RequireSession]`：受保护路由守卫组件（`props: { children: React.ReactNode }`），按认证状态决定渲染子内容、加载态、恢复失败页或重定向至 `/login`。

## Invariants

- `[service.ts:begin]`、`[service.ts:version]`：每次认证状态迁移前递增单调版本号 `version`，`restore()` 与 `login()` 回调仅在 `operation === version` 时提交状态，防止并发竞态；`login()` 检测到版本变化时抛出 `ServiceError("SESSION_CHANGED", ...)`。
- `[service.ts:restoreTask]`、`[service.ts:authService.restore]`：同一时刻仅运行单个会话恢复任务，并发调用复用同一 `restoreTask` Promise，并在 `finally` 中释放引用。
- `[service.ts:authService.restore]`、`[service.ts:authService.login]`：非桌面端环境（`!isDesktop()`）下，`restore()` 直接切至 `anonymous`，`login()` 直接抛出 `ServiceError("DESKTOP_REQUIRED", "请在 PressDock 应用内登录")`。
- `[service.ts:authService.login]`：发起登录 IPC 前必须通过 `loginInputSchema.parse(input)` 校验入参。
- `[service.ts:accept]`、`[service.ts:onAuthenticationExpired]`：接受已登录会话时按 `session.user.userId` 保留同账号业务查询与文章/栏目编辑缓冲；全局认证过期事件仅在当前为 `authenticated` 状态时生效，切回 `anonymous` 且保留同账号编辑缓冲以便重新登录后恢复。
- `[service.ts:authService.logout]`：主动登出必须清空全部业务查询缓存、`articleMemory`、`channelQueryMemory` 与 `channelEditBuffers`，立即切换为 `anonymous` 后再调用 `cmsIpc.logout()`。
- `[service.ts:safeReturnPath]`：回跳路径必须同源、以单 `/` 开头、原文与 `decodeURIComponent` 解码后均不含反斜杠与 ASCII 控制字符、非 `/login`、匹配已实现工作区路由白名单（`^/(dashboard|articles|import|images|publish|settings|channels)$` 或 `^/articles/(quality|review-[123])$`）并通过 `routeAvailable(url.pathname)` 检查，否则回退 `homePath()`。
- `[components.tsx:RequireSession]`：仅在 `auth.status === "authenticated"` 时放行 `children`；`restoring` 渲染 `SessionLoading`，`unavailable` 渲染 `RestoreFailure`，其余状态以 `replace` 重定向至 `/login` 并通过 `redirect` 查询参数保留完整 `pathname + search + hash`。

## Side Effects

- `[service.ts:onAuthenticationExpired]`：模块加载时注册全局认证过期监听，在 `authenticated` 状态下失效客户端请求、暂停业务查询并将快照更新为 `anonymous`。
- `[service.ts:begin]`：调用 `invalidateClientRequests()`、`suspendBusinessQueries()` 并递增模块级 `version`。
- `[service.ts:update]`：替换模块级 `snapshot` 并同步通知所有 `listeners` 订阅者。
- `[service.ts:accept]`：在存在 `session` 时调用 `retainQueryUser`、`articleMemory.retainUser`、`channelQueryMemory.retainUser` 与 `channelEditBuffers.retainUser` 更新跨模块缓存归属。
- `[service.ts:authService.restore]`、`[service.ts:authService.login]`、`[service.ts:authService.logout]`：通过类型化 IPC 调用 `cmsIpc.restore()`、`cmsIpc.login(request)` 与 `cmsIpc.logout()`，其中 `logout()` 还会清理全局查询及文章/栏目内存缓冲。
- `[components.tsx:SessionBoundary]`：在 `useEffect` 挂载副作用中调用 `authService.restore()`。
- `[components.tsx:RestoreFailure]`：按钮点击事件触发 `authService.restore()` 或 `authService.useLoginForm()`。
- `[components.tsx:RequireSession]`：未认证时通过 React Router `<Navigate replace />` 触发路由跳转。

## Verification

- `npm test`
- `npm run lint`
- `npm run build`
