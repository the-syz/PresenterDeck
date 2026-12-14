# PresenterDeck

Windows HTML 双屏演示播放器：观众屏显示网页幻灯片，讲师屏提供当前页、下一页、备注、计时、缩略图和交互控制。PDF 是兼容播放方式；PowerPoint/WPS 保留可选接口，默认关闭。

## 开始使用

1. 双击 `dist/启动 PresenterDeck.cmd`，或直接打开 `dist/win-unpacked/PresenterDeck.exe`。
2. 选择含 `deck.json` 的网页演示文件夹，确认观众屏与演讲者屏，然后开始放映。
3. 单屏时，可在设置里开启“单屏时也显示演讲者窗口”。PDF 用“播放 PDF…”选择。

支持从资源管理器拖入演示文件夹/PDF，也支持 `PresenterDeck.exe D:\decks\my-talk`。PPT 选择与设置放在折叠的接口入口中。

## 保留的能力

- HTML 分页、分步显示、结束页、跳页与缩略图。
- 当前页/下一页预览、备注字号、暂停计时、系统时钟。
- 预览交互点击、滑块/拖动、只在观众屏执行的交互选项。
- 黑屏、白屏、画笔、激光和清除。
- 双屏布局、屏幕交换、热插拔后重新分配；单屏演讲者浮窗。
- PDF 复用 HTML 播放窗口和演讲者界面；不提供 PDF 备注或动画。
- PPT/WPS COM、接入已打开的演示文稿、截图、缩略图和 PDF 导出接口保留在可选模块中。

`deck.json` 是主要维护格式。既有 reveal.js 目录识别入口保留，但其分页/备注同步尚未完成，不作为本轮验收通过功能。

## 开发与验证

```powershell
npm ci
npm start
npm test
npm run check:deck -- examples/product-launch
npm run test:app
npm run build:dir
npm run test:packaged
```

- `npm test`：deck 加载和 HTTP 服务、PDF、公开 deck-kit、快捷键与布局测试。
- `test:app` / `test:packaged`：以独立用户数据目录运行桌面自检，避免改动日常设置。报告分别写入 `.userdata-test-source/media/`、`.userdata-test-packaged/media/`。
- 桌面自检不会切换显示模式或启动 Office。它验证 HTML/PDF 导航、分步、缩略图、交互和覆盖层，不能替代真实双屏、投屏器、Win10/Win11 或 Office 验收。
- `npm run build:dir` 更新 `dist/win-unpacked/`；`npm run dist` 可另行生成便携包。旧单文件包不代表最新源码。

## 目录

| 目录 | 用途 |
| --- | --- |
| `src/main/` | 窗口/会话协调、HTML/PDF 服务、布局、系统桥和显示服务 |
| `src/main/integrations/` | 按需加载的 PPT/WPS 适配器 |
| `src/renderer/` | 控制台、演讲者页、观众页、覆盖层和共享交互 |
| `native/` | 日常轻量系统桥、显示查询；可选 Office agent |
| `tools/` | 开发启动/构建、deck 检查、自检和手动切屏入口 |
| `examples/` | 3页最小示例、12页发布示例、7页动效示例 |
| `test/` | 自动测试与测试素材 |
| `docs/` | HTML 规范、显示模块说明、验收清单、清理记录 |
| `archive/` | 历史诊断、实验和旧文档；不进入正式运行包 |
| `artifacts/` | 本地历史构建和运行材料；Git 忽略 |

依赖、用户 profile、运行日志和构建输出均不提交 Git。开发不需要重新运行历史 Office/显示实验。

## 格式与交付说明

网页格式见 [HTML-DECK-SPEC.md](docs/HTML-DECK-SPEC.md)，AI 制作指引见 [html-deck skill](skills/html-deck/SKILL.md)。公开的 `/__pdeck/shared/deck-kit.js` 保持单文件引入方式，已有演示无需额外增加脚本。

键位：→/↓/PageDown/空格/Enter/N 下一步；←/↑/PageUp/Backspace/P 上一步；B/W 黑白屏；E 画笔；L 激光；C 清除；Esc 结束。交互页可直接使用演讲者工具栏。

显示切换见 [显示切换模块](docs/显示切换模块.md)。目标机器切换失败时仍可按 Win+P 手动扩展；本轮不声称已解决所有环境下的自动切屏问题。未签名程序的 Windows 提示及 Office 本机问题需在目标机器确认。

2026-12-13 原始基线标签为 `baseline-2026-12-13`。历史开发说明已归档至 `archive/legacy/`；本轮整理说明见 [清理记录](docs/CLEANUP-2026-12-14.md)。

### Windows SmartScreen

开发阶段生成的 EXE 没有代码签名证书。Windows 可能在首次双击时显示 SmartScreen 警告，这与应用运行后的显示模式切换无关。可右键文件打开“属性”，勾选“解除锁定”，或执行 `tools/unblock-presenterdeck.ps1`。正式分发需要使用 Windows 代码签名证书签名安装包和可执行文件。
