# 显示检测与模式切换

PresenterDeck 通过 Windows DisplayConfig（`QueryDisplayConfig` / `SetDisplayConfig`）检测真实的显示拓扑，并用 Electron 的屏幕列表确定窗口位置。布局使用逻辑坐标，支持左侧负坐标和垂直错位。

## 启动器与本地代理

显示模式切换需要一个与桌面会话一致的进程，因此推荐的启动方式是双击发行包里的 `启动.cmd`：

1. `启动.cmd` 调用 `start-presenterdeck.ps1`，在 Electron 之前启动一个独立的 PowerShell 代理（`tools/display-broker.ps1`）；
2. 代理只监听 `127.0.0.1` 的随机端口，每次启动生成随机令牌；
3. 代理只接受固定消息：`status`、`extend`、`clone`、`internal`、`external`，内部只调用随包提供的 `tools/switch.ps1`，不接受任意命令或脚本路径；
4. Electron 通过 `src/main/display.js` 请求代理；切换后同时校验 Windows 拓扑与 Electron 屏幕数量，一致才判定成功；
5. 放映结束后恢复放映前的显示模式；当前已经是扩展模式时不会改动显示配置。

也可以用命令行手动切换或查询：

```powershell
powershell -ExecutionPolicy Bypass -File tools/switch.ps1 status
powershell -ExecutionPolicy Bypass -File tools/switch.ps1 extend
powershell -ExecutionPolicy Bypass -File tools/switch.ps1 clone
```

## 直接双击 exe

直接双击 `PresenterDeck.exe` 可以使用当前的显示布局播放 HTML / PDF 演示。若当前是复制或单屏模式、又需要临时切换到扩展，程序会提示改用 `启动.cmd`，或按 `Win+P` 手动切换后再「刷新屏幕」。

> 若接收端 / 投屏软件本身把外接屏暴露成“复制”的虚拟显示器，任何程序都无法从系统层面切出扩展桌面，此时请先在接收端软件或 `Win+P` 中选择“扩展”。
