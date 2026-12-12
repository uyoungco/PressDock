# userscripts

## Overview

`userscripts` 存放 PressDock 配套的浏览器油猴扩展（Tampermonkey / Violentmonkey）一键导入脚本，在百家号与百度移动端文章页右下角渲染样式隔离的浮动按钮，仅将当前文章 URL 提交至本机 PressDock 采集桥接服务并展示入队/执行反馈。

## Interface

- 油猴声明头：`@name PressDock 一键导入素材`、`@namespace pressdock`、`@version 1.0.0`、`@match *://baijiahao.baidu.com/*`、`@match *://mbd.baidu.com/*`、`@connect 127.0.0.1`、`@grant GM_xmlhttpRequest`、`@run-at document-idle`、`@noframes` `[pressdock-import.user.js:UserScript]`。
- 页面悬浮控件：挂载 `div#pressdock-import`（右下角 `fixed`，`z-index: 2147483647`）并附加 `mode: "closed"` Shadow DOM，内含 `<p role="status" aria-live="polite">` 状态提示与 `<button type="button">导入 PressDock</button>` `[pressdock-import.user.js:host]` `[pressdock-import.user.js:button]`。
- 本机采集桥接协议：`POST http://127.0.0.1:18765/api/v1/harvest`，请求头携带 `Content-Type: application/json` 与 `X-PressDock-Client: userscript-v1`，启用 `anonymous: true`，请求体为 `{ id, url }` `[pressdock-import.user.js:GM_xmlhttpRequest]`。
- 状态与错误码映射：非 200 响应识别 `AUTH_EXPIRED`、`BRIDGE_STARTING` 与通用 `message`；200 响应校验 `jobId` 与 `collectionDate` 并映射 10 种任务状态（`queued`、`running`、`succeeded`、`debugCompleted`、`waitingUser`、`waitingLogin`、`failed`、`cancelled`、`interrupted`、`submissionUnknown`） `[pressdock-import.user.js:onload]` `[pressdock-import.user.js:messages]`。

## Invariants

- 顶层窗口、域名白名单与单实例守卫：仅在 `window.top === window.self`、`location.hostname` 为 `baijiahao.baidu.com` 或 `mbd.baidu.com` 且文档尚不存在 `#pressdock-import` 时初始化 `[pressdock-import.user.js:host]`。
- 数据最小化与上下文隔离：采用 closed Shadow DOM 隔离宿主样式；提交 URL 前剥离 hash（`url.hash = ""`）；启用 `anonymous: true` 确保不携带目标站点 Cookie，也不向本机回传网页正文或登录态 `[pressdock-import.user.js:pending]` `[pressdock-import.user.js:GM_xmlhttpRequest]`。
- 幂等重试与并发防重入：请求期间禁用按钮；网络失败、超时或非 200 响应保留同 URL 的 `pending = { id, url }` 供重试去重，仅在收到合法 200 响应后清空 `pending`；`settled` 标志防止超时后迟到响应覆盖状态或清空重试 ID `[pressdock-import.user.js:pending]` `[pressdock-import.user.js:finish]` `[pressdock-import.user.js:onload]`。
- 端口占用防误判：200 响应必须同时提供字符串型 `jobId`、`collectionDate` 及命中 10 项预设映射表的 `status`，否则报错提示无法识别响应 `[pressdock-import.user.js:onload]`。
- 显式超时中止：使用 `setTimeout(..., 10000)` 显式触发超时并调用 `request.abort()`，弥补 `anonymous: true` 下浏览器 fetch 模式忽略内置 timeout 的行为 `[pressdock-import.user.js:timer]`。

## Side Effects

- 向宿主页面 `document.body` 插入 `div#pressdock-import` 及其 closed Shadow DOM 与内联样式，并注册按钮点击事件监听 `[pressdock-import.user.js:host]` `[pressdock-import.user.js:button]`。
- 点击导入时调用 `crypto.getRandomValues` 生成 UUID v4，经 `GM_xmlhttpRequest` 向 `http://127.0.0.1:18765/api/v1/harvest` 发送 POST 请求，启停 10 秒超时定时器并更新 Shadow DOM 按钮状态与文案 `[pressdock-import.user.js:GM_xmlhttpRequest]` `[pressdock-import.user.js:finish]`。

## Verification

```bash
npm test
```
