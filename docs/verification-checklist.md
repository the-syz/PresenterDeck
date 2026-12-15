# PresenterDeck 验收清单

这份清单对应当前 HTML 优先版本。显示模式切换需要 Windows 桌面和真实显示器；PowerPoint/WPS 是可选接口，不纳入 HTML/PDF 日常回归。

## 开发环境自动检查

```powershell
npm ci
npm test
npm run check:deck -- examples/minimal-3p
npm run check:deck -- examples/product-launch
npm run check:deck -- examples/motion-lab
npm run test:app
npm run build:dir
npm run test:packaged
```

桌面自检会报告 HTML 双窗口、页码/分步、缩略图、交互点击和滑块、黑屏/画笔、PDF 翻页、停止后重开与 renderer 错误。自检不更改 Windows 显示拓扑，也不启动 Office。

## 普通单屏

- 打开 `examples/minimal-3p`，确认观众页、演讲者页、备注和缩略图正常。
- 测试下一页、上一步、页内动画、缩略图跳页、结束页和结束后重新打开。
- 在设置中开启单屏讲师浮窗，检查窗口置顶和演讲画面仍可操作。
- 在 `product-launch` 第11页和 `motion-lab` 第6页测试点击与滑块；观众页不因交互操作而误翻页。
- 测试黑屏、白屏、画笔、激光、清除、Esc 结束和窗口拖放。

## PDF 兼容播放

选择本地 PDF，确认全屏显示、讲师页码/下一页预览、缩略图跳页和结束/停止流程。PDF 无网页备注与分步动画。

## 双屏与显示拓扑

在具备两块实际显示器的 Windows 10/11 设备上，覆盖以下状态：

- Windows“扩展”：选择观众屏与讲师屏并交换，热插拔后刷新显示器。
- Windows“复制”：尝试“临时切扩展”，确认扩展成功后显示两个不同窗口；结束后检查原模式恢复。
- Windows“仅电脑屏幕 / 仅第二屏幕”：有第二显示设备连接时按提示尝试切扩展，并检查失败提示和手动 Win+P 兜底。
- 独立运行 `tools/切到扩展.cmd`、`tools/切到复制.cmd`，核对 `status` 回报的真实 Windows 拓扑。

`Win+P` 实际切换、投屏器驱动行为和 Windows 返回的真实拓扑必须在目标设备上记录；桌面单元测试不代替此项。

## 可选 PowerPoint/WPS 接口

默认不开启。仅在专门验收时选择 PPT 接口开关，验证 PowerPoint/WPS 放映、翻页、备注、缩略图、重新接入和 PDF 导出。失败时保留现场并查看 PowerPoint 弹窗及日志，不要将 Office 失败算成 HTML 播放失败。

## 交付检查

- `dist/win-unpacked/启动.cmd` 启动新目录版（或解压 zip 后运行其中的 `启动.cmd`）。
- 自检报告与用户 profile 位于 `.userdata-test-*` 和 `.userdata/`，不提交 Git。
- 检查 `git status --short`，确认只有本轮源码、测试、文档和归档改动。
