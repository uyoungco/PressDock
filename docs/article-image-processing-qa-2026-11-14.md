# 文章配图处理验收

日期：2026-11-14。范围为文章编辑的主图、第二张图、第三张图，包含桌面及 Android；正文图片继续使用既有上传、粘贴流程。

## 行为与实现

- 三个文件选择入口和对应地址框内的图片粘贴统一接入 `useArticleImage`，复用真实 `ImageProcessor`。不传渠道预设，默认原格式、原尺寸，处理参数均可调整。
- 确认结果前不上传；确认后只调用 `articleService.upload(result.file)`，成功仅回填对应字段，保存文章才关联。取消保留原地址，纯文本及图片 URL 正常粘贴。
- 处理期间沿用外层忙碌通知，锁定正文、信息、保存、关闭和其他图片入口；外层保存按钮区分处理与上传状态。失败保留处理结果，可手动确认重试；同步上传门禁拦截重复确认。
- 操作编号、文章 ID、会话状态及组件存活状态共同检查异步响应。取消、切换文章、会话失效或卸载后忽略旧结果；取消回填不撤回已发出的上传，也不删除文件。
- 桌面使用渠道素材的紧凑双栏，Android 使用全屏处理工作区、内部滚动和底部操作栏。处理弹框使用独立样式类 `article-image-processing-dialog`，原图查看仍使用原来的 `article-image-dialog`。
- 关闭处理弹框后，桌面恢复对应图片地址框焦点，Android 恢复文章编辑层焦点。无新增 CMS、IPC、Rust、数据库接口或 localStorage 存储。

## 自动化与检查

| 检查                                                                          | 结果                             |
| ----------------------------------------------------------------------------- | -------------------------------- |
| `npm run lint`                                                                | 通过                             |
| `npm test -- --maxWorkers=2`                                                  | 全量 420 项通过、1 项跳过        |
| `npm test -- --maxWorkers=2 src/test/article-images.test.tsx`                 | 最终两平台配图用例 24 项通过     |
| 渠道素材图片、图片处理器、文章工作区、移动编辑焦点相关测试                    | 最终回归 59 项通过               |
| `node --test scripts/pagination-eval.test.mjs scripts/build-android.test.mjs` | 9 项通过                         |
| `npm run build`                                                               | 通过，Windows 打包时再次执行通过 |
| `npm run format:check`、`git diff --check`                                    | 通过                             |
| `cargo fmt --check`                                                           | 通过                             |
| `cargo test --locked`                                                         | 135 项通过、15 项忽略            |
| `cargo clippy --locked --all-targets -- -D warnings`                          | 通过                             |

全量测试后，补充 Android 三个字段的上传、粘贴用例，并隔离处理弹框样式；最终配图及相关回归已单独重跑。配图测试覆盖确认前零上传、仅上传处理文件、正确字段回填、其他配图和原始 HTML 保留、取消、焦点恢复、重复确认、失败重试、非法格式、空文件、超过 20 MiB、解码失败，以及会话变化、文章切换、卸载后的迟到响应。处理中提交表单及保存快捷键均被拦截；已有正文上传粘贴、文章保存快捷键和渠道素材处理用例通过。

## ego 浏览器验收

使用明确标识的演示文章 8101 和本机生成的演示图片；挂载真实 `EditorSheet` 与 `ImageProcessor`，通过已有隔离桥调用真实 Rust 图片检查、编码。上传采用 `articleService.upload` 内存替身，保存仅记录到演示内存，其他 CMS IPC 拒绝执行。未修改真实文章或上传至真实 CMS。

| 环境                         | 验收结果                                                                                                                      |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| 桌面 1280 × 900，浅色 / 深色 | 紧凑双栏、默认空预设、裁剪拖动、参数修改和处理预览可用；最终处理弹框 1120 × 640，无水平溢出                                   |
| 桌面处理结果                 | 960 × 640 PNG 经裁剪处理，上传替身收到 480 × 320 JPG、13344 B；只变更主图，正文、另外两张图和保存次数不变，焦点回到主图地址框 |
| 窄窗口 720 × 820             | 聚焦第二张图地址框粘贴后打开处理器，内部滚动可到达参数及操作区；取消不上传、不改变地址，焦点恢复                              |
| Android 构建配置，390 × 844  | 文件选择第三张图打开全屏工作区；内部滚动 460 px 后底栏仍在原位置，无水平溢出；浅色、深色均检查                                |
| Android 处理结果             | 上传替身收到 480 × 320 PNG、13371 B；只回填第三张图，正文及其他图片不变，未保存文章，焦点回文章编辑层                         |
| Android 横屏 844 × 390       | 全屏高度随窗口调整，操作栏保持可见，无水平溢出                                                                                |
| Android 粘贴与取消           | 第二张图地址框粘贴图片打开处理器，取消无新增上传或字段变化，焦点不落到输入框                                                  |
| 原图查看                     | 独立样式类、原最大宽度 1000 px 和内边距保留，查看及关闭正常                                                                   |

截图与可机器读取的回填检查记录位于 [`artifacts/article-images-2026-11-14`](../artifacts/article-images-2026-11-14/)：

- [桌面浅色](../artifacts/article-images-2026-11-14/desktop-processing.png)、[桌面深色](../artifacts/article-images-2026-11-14/desktop-dark.png)、[窄窗口操作区](../artifacts/article-images-2026-11-14/narrow-actions.png)。
- [Android 浅色](../artifacts/article-images-2026-11-14/android-processing.png)、[Android 深色](../artifacts/article-images-2026-11-14/android-dark.png)、[Android 横屏](../artifacts/article-images-2026-11-14/android-landscape.png)。
- [桌面回填检查](../artifacts/article-images-2026-11-14/desktop-checks.json)、[Android 回填检查](../artifacts/article-images-2026-11-14/android-checks.json)。

## 安装包与边界

- Windows：`npm run tauri build`，输出 `src-tauri/target/release/pressdock.exe`、MSI 和 NSIS 安装程序。
- Android：`npm run android:build`，输出正式配置的 ARM64 调试 APK `artifacts/PressDock-android-debug-arm64.apk`。Windows 符号链接权限不足时，构建脚本已按既有逻辑复制原生库，再执行 Gradle，最终 `BUILD SUCCESSFUL`。
- 构建产物大小、时间和 SHA-256 记录在 [`builds.json`](../artifacts/article-images-2026-11-14/builds.json)。桌面与 Android 顺序构建，避免共用 `dist` 时混入另一平台资源。
- 后续按用户要求构建签名 ARM64 Release 正式版，通过 `adb install -r` 覆盖安装至华为 JEF-AN00（Android 12）并启动，保留原应用数据。签名、非调试 / 非演示标志、16 KiB 对齐及安装后 APK 哈希检查通过；Android 单元测试与 Gradle 打包通过。产物为 `artifacts/PressDock-0.1.0-android-release-arm64.apk`，安装记录见 [`android-release-install.json`](../artifacts/article-images-2026-11-14/android-release-install.json)。
- Windows 包尚未安装；Android 本次仅验证安装与启动，系统图库、原生剪贴板、软键盘、安全区和返回手势仍需功能验收。未执行真实 CMS 上传、文章保存或发布联调。
- 未提交或推送远程。
