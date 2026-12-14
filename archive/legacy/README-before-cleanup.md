# PresenterDeck

一个 Windows 桌面程序：**双屏演示**——一块屏全屏放给观众，一块屏给演讲者看备注、下一页和计时器。
支持 PowerPoint/WPS 真放映，也支持把一整个网页文件夹当作分页演示来播。

> 状态：网页演示、PDF 兼容模式、演讲者视图、打包均已实机验证；PowerPoint 真放映链路代码完整，
> 但开发机上被 Office 本机状态卡住，需在正常机器上验证（见“现状与限制”）。

## 能做什么

- **网页演示**：给一个文件夹（含 `deck.json`）或 reveal.js 演示，全屏播出；演讲者视图显示
  当前页、下一页、备注、计时器、时钟、页码；支持页内分步（按一次出现一条）和可交互页面。
- **PowerPoint / WPS**：通过 COM 真实放映（保留动画与切换），放映窗自动挪到观众屏，
  演讲者视图里用截图做实时画面，下一页用提前导出的 PDF/缩略图。
- **多屏识别**：自动列出显示器，可选择哪块给观众、哪块给演讲者；一键“交换屏幕”。
- **镜像模式**：检测到复制/镜像时询问是否临时切换为“扩展”，演示结束自动恢复。
- **单屏模式**：只在设置里勾选后，演讲者视图以浮窗形式叠在全屏之上。
- **绿色便携**：`dist/PresenterDeck-0.1.0-portable.exe`，双击即用，不写注册表（仅设置文件）。

## 快速开始

1. 双击 `PresenterDeck-0.1.0-portable.exe`（首次可能弹“无法验证发布者”，点“运行”）。
2. “选择内容”里选 PPT 文件或网页演示文件夹。
3. “屏幕分配”确认观众屏/演讲者屏（单屏时勾选设置里的“单屏时也显示演讲者窗口”）。
4. 点“开始放映”。空格/→ 下一页，← 上一页，B 黑屏，P 画笔，C 清除。

也可以把 `.pptx` 或演示文件夹拖到 exe 上，或命令行：`PresenterDeck.exe D:\decks\my-talk`。

## 网页演示格式

见 [docs/HTML-DECK-SPEC.md](docs/HTML-DECK-SPEC.md)；给 AI 用的生成指引见
[skills/html-deck/SKILL.md](skills/html-deck/SKILL.md)；可直接打开的完整示例：
[examples/product-launch](examples/product-launch)（10 页，含分步、可交互页、全屏强调页、每页备注）。

## PDF 兼容模式（PowerPoint 兜底）

当本机 PowerPoint/WPS 无法自动化、或者只想稳定播放时，可以走 PDF 兼容模式：

1. 控制台 HTML 卡片 → `播放 PDF…`，选一个 PDF（也会作为“命令行打开”的目标）；或
2. PowerPoint 打开失败时，弹窗里选“选择 PDF 播放”，用 PowerPoint 另存的 PDF；或
3. 演示中从 PPT 会话导出：`window.pd.exportPdf(file)`（控制台默认未挂按钮）。

PDF 模式与网页模式共用同一套演讲者视图：当前页、下一页、页码、计时器、黑屏/画笔按钮都在，
只是没有备注与动画；观众屏用 Chromium 内置 PDF 查看器逐页渲染（`#page=N`）。


## 开发机上的 Office COM 环境（重要）

本机排查结论，供复现与避坑：

1. **子进程 PATH 不能是“简化版”**：从计划任务/CI 拉起的进程 PATH 只有 `System32` 几项时，PowerPoint 的
   COM 激活会直接 `80080005 CO_E_SERVER_EXEC_FAILURE`；把 `Machine+User` PATH 还原后激活恢复。
   `native/agent.ps1` 与 `native/run-app.ps1` 都已做自动还原。
2. **加载项会让自动化对象“空壳化”**：本机 PowerPoint 启动时弹出 `MathType\Office2016` 加载项报错框，
   此时 `Presentations` 为 `$null`（`Presentations.Open` 报“不能对 Null 值表达式调用方法”）。
   程序会自动尝试 `POWERPNT.EXE /safemode` 重启一次；人工处理办法是在 PowerPoint
   「文件 → 选项 → 加载项」里禁用报错的加载项，或先用安全模式打开一次。
3. 以上都绕过不了时，用「PDF 兼容模式」：演讲者视图、翻页、计时器照常可用，只丢动画。


4. **沙箱环境会伪装成 Office 故障**：在受限制的自动化环境里，PowerPoint 进程拿到的是受限令牌，
   无法写 `%TEMP%` / `%APPDATA%`（实测 agent 写 `D:\pd-temp`、`C:\Users\<user>\AppData\Local\Temp`
   均报“访问被拒绝”，只有工作区可写），于是自动化对象变成空壳、`Presentations` 为 `$null`，
   甚至 `CO_E_SERVER_EXEC_FAILURE`。**这不是程序缺陷**，正常桌面双击 exe 运行时不受影响。
   若在受限环境里开发调试，请把 TEMP 指到工作区内可写目录（agent 已做自动探测）。

## 演讲者视图

- 当前页 / 下一页预览、备注（字号可调）、计时器（可暂停）、系统时钟、页码。
- **缩略图条**：PPT 由 `Slide.Export` 生成；网页/PDF 由后台离屏窗口逐页 `capturePage` 生成（10 页约 6 秒），点击缩略图直接跳页。
- 单屏模式下演讲者窗口是置顶小窗，内置紧凑布局（窗口约 760×620 也不会溢出）。
- 快捷键：←/→/空格翻页，B 黑屏，P 画笔，C 清除，F 聚焦观众屏。

## 自检（验证 PPT 真放映是否可用）

在**正常桌面**打开命令提示符，运行：

```
PresenterDeck.exe --selftest "D:\你的\演示.pptx"
```

可选加 `--selftest-ui` 弹结果框、`--with-html` 同时自检网页演示链路（deck.json 服务、页面 HTTP 200、离屏渲染出图）、`--with-ink` 自检覆盖层画笔（自动画一笔并统计像素、再清空）；不加则只写报告。报告位置：

- 便携版：`%LOCALAPPDATA%\PresenterDeck\media\selftest-report.json`
- 开发版：`presenterdeck\.userdata\media\selftest-report.json`

报告里逐步记录 `displays → open → play → status → next → goto3 → capture → stop → close` 的成功/失败与耗时，
失败项会带上错误原文，便于判断是加载项、PATH 还是环境限制。

## 校验一个网页演示文件夹

把 AI 或同事生成的 deck 文件夹先跑一遍检查，不用开窗口：

```
PresenterDeck.exe --check-deck "D:\decks\my-talk"
```

报告写到 `%LOCALAPPDATA%\PresenterDeck\media\check-report.json`（开发版在 `presenterdeck\.userdata\media\check-report.json`），包含：

- `stats`：页数、分步页数、有备注页数、交互页数、强调页数
- `issues`：`error` 表示跑不起来（缺文件、deck.json 解析失败、PDF 缺失），`warn` 表示能跑但效果差（标题空、没备注、没有分步页、超过 72 页）

`examples/minimal-3p` 是一个可以直接对照的最小示例（3 页：封面 / 三步分步页 / 结束页），
`examples/product-launch` 是完整的 10 页发布演示，
`examples/motion-lab` 是**动效压力测试**（7 页：循环动画、四种出现/逆序消失、3D 翻转 + SVG 描边 + 数字滚动 + 色相、分支状态机、滑块/开关联动、整页时间线编排）——用来验证复杂动画在播放器里的表现。

## 黑屏与画笔标注

- 观众屏上有一层**透明覆盖窗口**，黑屏和画笔都画在它上面，不影响演示内容本身。
- 网页演示、PDF、PPT 三种模式都可用（PPT 走真放映时同样叠在放映窗口之上）。
- 画笔：演讲者视图或控制台点「画笔」→ 观众屏进入书写状态（鼠标在观众屏上画）→
  再点「清除」擦掉。「黑屏」用同一层盖成全黑，「清除」同时退出这两种状态。
- 单屏模式下会自动把演讲者小窗重新提到覆盖层之上，不会把自己挡住。

### 自检里的 `ppt-windows` 步骤

`open` 失败时，自检会再跑一步 `ppt-windows`：列出 PowerPoint 进程里可见的窗口。
常见结果与含义：

- `{"count":1,"windows":[{"cls":"NUIDialog","title":"Microsoft PowerPoint",...}]}`
  → PowerPoint 弹了个模态框（常见于加载项报错、受保护视图、临时目录写不进去），
  COM 于是只能拿到“空壳对象”。此时去「文件→选项→加载项」禁用报错项，或先手动打开该 pptx 再演示。
- `count:0` → PowerPoint 根本没起来，通常是没装 Office、COM 注册损坏或权限问题。
- 有 `screenClass` → 放映窗口已经存在，问题在别处。

### PowerPoint 弹窗挡住自动化时（“接入已打开的 PowerPoint”）

如果开始放映时 PowerPoint 被一个对话框挡住（加载项报错最常见），程序会：

1. 检测到那个模态框（`NUIDialog`），弹窗告诉你“PowerPoint 被一个弹窗挡住了”；
2. 给出三个选择：**我已手动打开 PowerPoint，重新接入** / **选择 PDF 播放** / 取消。

选第一条时，程序走 `attach` 通道：不再尝试启动 PowerPoint，而是用 `GetActiveObject` 接上你已经开着的那个实例，
按文件路径找到已打开的演示文稿，然后照常全屏放映（动画、切换效果、备注都保留）。
前提是：PowerPoint 里这个文件确实开着、没有停在对话框上。

- **受保护的视图**：如果 PowerPoint 标题栏出现「受保护的视图」，该文件不会出现在自动化接口里。
  先点「启用编辑」，或在 PowerPoint「文件→选项→信任中心→信任中心设置→受保护视图/受信任位置」里
  把演示文稿所在文件夹加进去（本机测试用的是 `D:\pd-temp\`）。这是 Windows/Office 的策略，不是程序的问题。
- **接入已打开的 PowerPoint**：PowerPoint 手动打开该文件后，控制台红色提示条上的
  「重新接入已打开的 PowerPoint」可以接管它（动画与切换效果保留）；已用 `attach → play → status → stop` 全链路验证过。

## 上机验证

需要真实显示器/Office 才能确认的项（双屏、镜像切换、交换、PPT 真放映、WPS、画笔）整理成了 [docs/验证清单.md](docs/验证清单.md)，按里面的步骤点一遍并把结果回传即可。

### 拖入文件时鼠标显示“禁止”怎么办

Windows 只允许**同权限级别**的程序之间拖放，程序无法绕过：

- 本程序以“管理员权限”运行时，从资源管理器拖文件会被系统拒绝（这是 UIPI 限制）。程序检测到管理员权限会在顶部显示黄色提示条，此时请改用：**资源管理器复制文件 → 在本窗口按 Ctrl+V**，或点“选择文件…”，或把文件拖到 exe 图标上（命令行参数打开）。
- 覆盖层（黑屏/画笔）窗口平时是隐藏的：如果它常驻在全屏之上，也会把所有拖放吞掉。0.1.0 起，退出画笔/黑屏会立即隐藏该窗口，结束演示会销毁它。

## 放映键位（与 PowerPoint 放映一致）

| 动作 | 按键 |
| --- | --- |
| 下一页 / 下一步 | →、↓、PageDown、空格、Enter、N、鼠标点击画面 |
| 上一页 / 上一步 | ←、↑、PageUp、Backspace、P |
| 黑屏 / 白屏 | B / W（再按恢复） |
| 结束演示 | Esc（演讲者窗口直接关闭也会结束整个演示，观众屏一起退出） |
| 刷新画面 | F5 |

键位在 `before-input-event` 里处理，所以焦点在幻灯片 iframe 内也有效；点击幻灯片空白处等价于按“下一页”（点按钮/链接不会翻页）。

## PPT 真放映（默认关闭）

设置里勾选「启用 PPT 真放映」才会拉起 PowerPoint；默认关闭时选 PPT 会提示改用「播放 PDF…」。
关闭的原因：本机拉起 PowerPoint 需要 20–120 秒且容易卡在加载项弹框上（见下文「开发机上的 Office COM 环境」）。相关命令（`open/play/next/goto/notes/capture/thumbs/pdf/attach`）都保留在 agent 里，随时可以打开开关验证。

## Windows 四种投影模式怎么处理

Windows 的“投影”面板只有“扩展”能让两块屏各干各的，其余三种在系统看来都只有**一个桌面**。本程序的判定与行为：

| Windows 模式 | 逻辑桌面 | 判定 | 播放行为 |
|---|---|---|---|
| 扩展 | 2 块 | `extend` | 观众屏全屏 + 演讲者窗口，可「交换屏幕」 |
| 复制（镜像） | 1 块（两块物理屏同画面） | `clone` | 单屏放映；**开始前询问**：临时切扩展 / 就在当前屏 / 以后不再询问（结束自动恢复原模式） |
| 仅电脑屏幕 | 1 块（外接屏没进桌面） | `single` + `secondDisplayConnected` | 同上询问（因为外接屏在线）；不切就只在笔记本全屏 |
| 仅第二屏幕 | 1 块（只输出到外接屏） | `single` + `secondDisplayConnected` | 同上询问；不切就在投影上全屏（要演讲者视图需勾“单屏时也显示演讲者窗口”） |
| 真的只有一块屏 | 1 块 | `single` | 不询问，直接单屏放映 |

- 顶部状态徽标会显示：`2 块屏 · 扩展显示` / `复制模式 · 1 块屏` / `1 块屏 · 另一块未扩展` / `1 块屏 · 单屏放映`。
- 只有一个桌面时，「交换屏幕」是禁用状态（悬停有说明），因为系统层面没有第二块桌面可换。
- 设置里的“镜像显示时”选项等价于上面的“以后不再询问”（`mirrorPolicy = stay`）。
- 判定逻辑在 `src/main/layout.js`，单元测试：`node test/layout-modes.js`。

## 现状与限制（请先读）

| 能力 | 状态 | 说明 |
| --- | --- | --- |
| 网页演示 / 分页 / 分步 | ✅ 已验证 | 示例 deck 实播、翻页、备注、下一页预览均正常 |
| 演讲者视图（同屏浮窗） | ✅ 已验证 | 截图确认：当前页 + 下一页 + 备注 + 计时 + 时钟 |
| 多屏布局 / 交换屏幕 | ⚠️ 单屏机未实测 | 布局代码按 `screen` 完成，需双屏机器验证 |
| 镜像检测与临时切扩展 | ⚠️ 未实测 | 通过 `DisplaySwitch.exe`，本机只有一块屏 |
| PowerPoint 真放映 | ⚠️ 待验证 | 代码与 COM 流程完整（开发机上曾被本机 Office 状态卡住） |
| WPS 放映 | ⚠️ 未实测 | 引擎自动回退 Kwpp.Application，本机未装 WPS |
| PDF 兼容模式 | ✅ 已验证 | PDF 导出后按页播放，演讲者视图含下一页与页码，无备注/动画 |
| 画笔 / 黑屏覆盖层 | ✅ 覆盖层已验证 | 透明置顶窗可盖住 PPT 全屏；画笔交互未细测 |

## 开发

```bash
npm install
npm start                     # 开发运行（Electron + PowerShell agent）
npx electron-builder --win portable --x64    # 打包到 dist/
```

- `src/main/`：主进程（窗口、布局、IPC、PPT 会话、deck 解析与本地服务、agent 客户端）
- `src/renderer/`：控制台 / 演讲者视图 / 观众屏 / 透明覆盖层 / deck-kit
- `native/agent.ps1`：常驻 PowerShell agent（COM 放映、窗口挪屏、截图、鼠标画笔、显示器拓扑）
- `native/*.ps1`：开发与诊断脚本（截图、窗口枚举、Office 修复等）

## 已知问题

- 未签名 exe 首次运行会弹 SmartScreen/“无法验证发布者”，这是预期行为。
- 本机开发时 PowerPoint 曾进入不可自动化状态（`CO_E_SERVER_EXEC_FAILURE`、`Presentations` 为 null），
  与程序代码无关；如遇到：关闭所有 PowerPoint 窗口后重试，或重启机器。
- 演讲者视图目前用 720 宽截图刷新，投影仪上看足矣，追帧率不是目标。
