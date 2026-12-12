# atoms

## Overview

`src/atoms` 定义 PressDock 前端的全局轻量 Jotai 原子状态，用于跨组件共享全局搜索关键词、编辑器脏状态与展示文案、桌面端侧边栏展开偏好及外观主题偏好。

## Interface

- `globalSearchAtom`：初值为 `""` 的基础字符串原子，保存全局搜索关键词 `[app.ts:globalSearchAtom]`。
- `editorDirtyAtom`：初值为 `false` 的基础布尔原子，标记当前编辑器是否存在未保存修改 `[editor.ts:editorDirtyAtom]`。
- `editorStatusAtom`：派生自 `editorDirtyAtom` 的只读原子，脏时返回 `"有未保存修改"`，否则返回 `"已保存"` `[editor.ts:editorStatusAtom]`。
- `sidebarOpenAtom`：持久化原子 `atomWithStorage("pressdock.sidebar", true, undefined, { getOnInit: true })`，记录侧边栏展开状态 `[navigation.ts:sidebarOpenAtom]`。
- `Theme` 类型（`"light" | "dark" | "system"`）与持久化原子 `themeAtom`：`atomWithStorage<Theme>("pressdock.theme", "system", undefined, { getOnInit: true })` `[theme.ts:Theme]` `[theme.ts:themeAtom]`。

## Invariants

- `sidebarOpenAtom` 与 `themeAtom` 均配置 `{ getOnInit: true }`，在初始化阶段同步读取持久化偏好，缺失时分别回退至 `true` 与 `"system"` `[navigation.ts:sidebarOpenAtom]` `[theme.ts:themeAtom]`。
- `themeAtom` 仅接受 `"light" | "dark" | "system"` 三种字面量取值 `[theme.ts:themeAtom]`。
- `editorStatusAtom` 为纯只读派生原子，严格与 `editorDirtyAtom` 一一对应 `[editor.ts:editorStatusAtom]`。
- 本目录仅存放界面偏好与临时交互状态，不向 `localStorage` 写入业务正文或密钥 `[navigation.ts:sidebarOpenAtom]` `[theme.ts:themeAtom]`。

## Side Effects

- `sidebarOpenAtom` 通过 `atomWithStorage` 读写浏览器 `localStorage` 键 `"pressdock.sidebar"` `[navigation.ts:sidebarOpenAtom]`。
- `themeAtom` 通过 `atomWithStorage` 读写浏览器 `localStorage` 键 `"pressdock.theme"` `[theme.ts:themeAtom]`。

## Verification

```bash
npm test
npm run lint
npm run build
```
