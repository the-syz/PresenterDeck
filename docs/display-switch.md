# 显示检测与模式切换

主程序使用 QueryDisplayConfig 的 QDC_DATABASE_CURRENT 查询拓扑，并以 Electron 的屏幕列表确定窗口位置。布局使用逻辑坐标，支持左侧负坐标和垂直错位。

## 启动和代理

通过目录版的启动.cmd 或外层启动 PresenterDeck.cmd 启动。start-presenterdeck.ps1 在 Electron 启动前建立独立 PowerShell 代理，代理仅监听 127.0.0.1 动态 TCP 端口，每次启动使用随机令牌。Electron 通过固定消息请求 status、extend、clone、internal 或 external。代理仅调用随包提供的 tools/switch.ps1，不接受任意命令或脚本路径。

显示查询继续使用 native/system.ps1，不初始化 Office。src/main/display.js 等待 Windows 拓扑和 Electron 屏幕数量一致后确认成功。放映结束恢复已记录的模式。已是扩展时不改变显示配置。

启动器为进程配置可写 TEMP/TMP，并在应用退出后结束代理。直接双击裸 EXE 可以使用现有扩展桌面，但需要切换模式时会提示通过启动器重开。

## 当前验证范围

2026-12-15 在 UU 远程虚拟扩展桌面上验证两块逻辑屏，主屏 1280×800@(0,0)，虚拟屏 2027×1269@(-2027,276)。打包版通过本地 TCP 代理查询扩展模式、建立观众及演讲者窗口，未改变拓扑。常规桌面回归单独执行。

此前 Task Scheduler 在桌面终端中可用，但 Electron 子进程调用根任务目录及 schtasks 失败。因此已移除该生产方案。不能把终端成功视为应用内切换成功，也不能据此断言 Chromium Job 是根因。

办公室投屏器的复制→扩展→恢复、三秒目标，以及 Win10/Win11 矩阵仍待目标设备验证。当前家庭环境不会模拟复制模式，避免断开 UU 远程虚拟屏。

## 验证命令

- powershell.exe -NoProfile -ExecutionPolicy Bypass -File tools/switch.ps1 status
- node tools/run-app-test.js --packaged --display-test
- npm run test:packaged

display-test 要求当前处于扩展模式，只查询代理并验证窗口，不切换显示模式。报告分别保存于测试用户目录的 media/display-selftest-report.json 与 media/selftest-report.json。

active-paths 诊断补充：QDC_ONLY_ACTIVE_PATHS 必须将 topology 输出指针设为 NULL。此前诊断误传该指针所得的 87 不能证明虚拟驱动不兼容。修正后当前机器 buffer/query 均为 0，活动路径数为 2。
