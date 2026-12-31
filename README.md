# PresenterDeck

> 在 Windows 上播放 **HTML 演示（纯网页幻灯片）** 的双屏演示工具：观众屏全屏放映，演讲者屏显示当前页 / 下一页、备注、计时器、时钟、缩略图，并支持画笔、激光、黑屏和交互页操作。

[![Platform](https://img.shields.io/badge/platform-Windows%2010%2F11-0078D4)](#)
[![Electron](https://img.shields.io/badge/Electron-45-47848F?logo=electron&logoColor=white)](#)
[![License](https://img.shields.io/badge/license-MIT-green)](LICENSE)
![CI](https://github.com/the-syz/PresenterDeck/actions/workflows/ci.yml/badge.svg)

**English TL;DR** — PresenterDeck is a Windows desktop presenter tool for **HTML slide decks**. Open a single self-contained `.html` (recommended), or a `deck.json` folder containing one HTML file per slide. It plays the deck on an audience screen and shows a PowerPoint-style presenter view (current/next slide, speaker notes, timer, clock, thumbnails, ink/laser/blackout, interactive slide control) on a second screen or as a floating window on a single screen. PDF decks are supported as a compatible fallback; PowerPoint/WPS COM integration is kept as an optional, experimental interface. Decks can be authored by AI using the bundled [html-deck skill](skills/html-deck/SKILL.md) and the [format spec](skills/html-deck/references/HTML-DECK-SPEC.md). Three ready-to-play single-file examples live in [`examples/single-html/`](examples/single-html), next to their editable source folders.

![控制台](docs/images/console.png)

| 演讲者视图 | 观众屏 |
| --- | --- |
| ![演讲者视图](docs/images/presenter.png) | ![观众屏](docs/images/audience.png) |

## 功能特性

- **HTML 分页演示（单文件优先）**：推荐直接打开导出的单个 `.html`，备注、分步、转场、交互与内联资源都在里面，双击预览或用 PresenterDeck 播放都只有一个文件；软件内编辑保存会写回这同一个文件并自动备份，后台 AI 重打包同一路径后播放页/编辑预览自动热更新。文件夹演示也可在编辑器点「打包为单 HTML…」，先保存当前草稿，再导出到源文件夹以外的新文件。旧版 `deck.json` 文件夹与 PDF 仍然兼容，详见 [单文件工程](docs/single-file.md)。
- **PowerPoint 风格的演讲者视图**：当前页预览、下一页预览、备注（字号可调）、计时器（可暂停）、系统时钟、页码、缩略图条；演讲者窗口可内置「黑屏 / 画笔 / 激光 / 交互 / 清除」工具栏。
- **双屏与单屏**：双屏时演讲者视图独占一块屏；单屏时可在设置中开启「单屏也显示演讲者小窗」。屏幕热插拔会自动重新分配，播放中可一键「交换屏幕」。
- **中文 / English 界面**：控制台、演讲者视图、编辑器与安装向导均支持中英文切换；应用各窗口的入口在右上角齿轮「设置」里，切换即时生效并记住语言选择。
- **预览即交互**：演讲者预览中的点击、滑块、拖动可直接操作当前 HTML 页面，并（可选）实时镜像到观众屏；也可设为「交互只在观众屏执行」。
- **标注工具**：观众屏与演讲者屏同步的黑屏、白屏、红/白画笔、激光笔；画面逐帧跟随页面（含动画）。
- **内置 HTML 编辑器**：在控制台选择演示后即可修改备注、页面文字、标准分步动效与页面开放的动画参数；支持展示页 / 演讲者视图双窗口草稿预演、自动备份与撤销重做，详见 [HTML 编辑器](docs/html-editor.md)。
- **镜像（复制）模式**：检测到复制显示时给出提示条，可按 Win+P / 接收端切到扩展；设置里可选择每次询问、自动切换扩展或保持单屏。放映结束后恢复原来的显示模式。
- **PDF 兼容播放**：选择 PDF 复用同一套 HTML 观众屏 / 演讲者视图 / 翻页逻辑（无备注与动画）。
- **PPT / WPS 接口（实验，可选）**：通过 PowerShell COM 桥接真实 PowerPoint/WPS 放映、同步页码、抓取缩略图与备注导出 PDF；默认折叠，不在主流程中。
- **AI 可直接生成**：配套 [HTML 演示格式规范](skills/html-deck/references/HTML-DECK-SPEC.md) 与 [AI Skill](skills/html-deck/SKILL.md)，附 3 套由简到繁的示例，每套都提供可直接播放的[单文件版](examples/single-html/)。

## 快速开始

### 方式一：下载发行包（推荐）

到 [Releases](https://github.com/the-syz/PresenterDeck/releases) 下载 `PresenterDeck-<version>-x64.zip`，解压后直接双击 `PresenterDeck.exe` 即可使用；如需镜像模式下自动切换扩展，请双击 `启动.cmd`。

> 当前只提供 zip 发行包。直接双击 `PresenterDeck.exe` 即可正常播放 HTML / PDF 演示；
> 需要通过镜像模式自动切换扩展时，请改用 `启动.cmd`，它会在 Electron 之前拉起显示切换代理，
> 若直接用 exe 启动且需要切换显示模式，程序会提示通过启动器重开。

解压后可以双击包内的 **`创建快捷方式.cmd`**，它会在桌面生成 `PresenterDeck.lnk`，指向本包里的 `启动.cmd`（移动或重命名文件夹后重新运行一次即可）。

### 方式二：从源码运行

需要 Windows 10/11、Node.js 20+、PowerShell 5.1。

```powershell
npm ci
npm start
# 或先打目录包再运行
npm run build:dir
```

### 开始放映

1. 在控制台选择内容：推荐直接选或拖入**单个 `.html`**（如 [`examples/single-html/product-launch.html`](examples/single-html/product-launch.html)），也可以运行 `PresenterDeck.exe D:\decks\my-talk.html`。也兼容含 `deck.json` 的源文件夹：在控制台选「旧版文件夹…」、把文件夹拖进窗口，或 `PresenterDeck.exe D:\decks\my-talk`。
2. 确认观众屏与演讲者屏。只有一块屏时，可在「设置」里勾选「单屏时也显示演讲者窗口」。
3. 点击「开始放映」。按 `Esc` 结束（画笔或激光笔开启时，第一次 `Esc` 先退出工具，再按一次结束放映）。

单屏放映时，把鼠标移到屏幕左下角即可显示半透明工具栏，选择「画笔」「激光笔」或「清除笔迹」。点击「指针」、按鼠标右键或 `Esc` 可退出标注并恢复普通操作；`E` / `L` 沿用已有快捷键，分别切换画笔 / 激光笔。工具栏离开后自动淡出，翻页或切换动画步骤时清除笔迹。

示例 deck（单文件版可直接拖进窗口或双击浏览器预览；源文件夹供继续修改和查看结构）：

| 可直接播放的单文件 | 源稿文件夹 | 页数 | 展示内容 |
| --- | --- | --- | --- |
| [`minimal-3p.html`](examples/single-html/minimal-3p.html) | [`minimal-3p/`](examples/minimal-3p) | 3 | 最小结构：封面 + 三步分步页 + 选择页 |
| [`motion-lab.html`](examples/single-html/motion-lab.html) | [`motion-lab/`](examples/motion-lab) | 7 | 复杂动效：循环动画、出现/消失、3D 翻转、计数、分支状态机、交互联动、时间线编排 |
| [`product-launch.html`](examples/single-html/product-launch.html) | [`product-launch/`](examples/product-launch) | 12 | 完整发布会：分步、交互控件、拖动、弹窗、拖拽/画布镜像（含 `data-pd-interactive`） |

`examples/single-html/` 是从相邻源稿生成的单文件发行示例（分别约 52 KB、68 KB、68 KB），无需联网或额外素材；不要直接手改生成结果。修改源稿后重新生成，具体见[开发与测试](#开发与测试)。

## 制作你自己的 HTML 演示

制作时使用「文件夹源稿 → 单 HTML」流程：AI skill 默认先按下面的协议写成可直接检查的源稿，再打包并只交付一个 `.html`；手动制作也可以直接在软件内编辑单文件，或继续以源文件夹运行。源稿协议如下：

```
my-talk/
├── deck.json          # 清单：标题、页面顺序、每页备注与分步数
├── slides/01.html …   # 每页一个独立 HTML
└── assets/…           # 共享样式、图片
```

最小 `deck.json`：

```json
{
  "title": "我的分享",
  "slides": [
    { "file": "slides/01.html", "title": "封面", "notes": "开场 30 秒…" },
    { "file": "slides/02.html", "title": "要点", "notes": "…", "steps": 3 }
  ]
}
```

- **完整规范**：[格式规范](skills/html-deck/references/HTML-DECK-SPEC.md)（分步、交互页、分页逻辑、备注、主题、自检等）。
- **自检**：`node tools/check-deck.js examples/minimal-3p`（或 `PresenterDeck.exe --check-deck <文件夹>`）校验页面文件、清单结构、页数与备注统计，以及转场定义是否有效。
- **打包成单个 `.html`**：`node tools/pack.js examples/minimal-3p -o minimal-3p.html`（或使用编辑器里的「打包为单 HTML…」）。

### 用 AI 写演示：`html-deck` Skill

`skills/html-deck/` 是一个自包含的 AI 制作 skill（`SKILL.md` 讲制作原则，`references/HTML-DECK-SPEC.md` 是完整播放规范），适用于 Claude Code、Codex、DeepSeek Harness 等支持 skill / 自定义指令的编程助手；不支持的助手也可以直接把整个文件夹连同材料一起发给它。

**获取方式**

1. 到 [Releases](https://github.com/the-syz/PresenterDeck/releases) 下载 `PresenterDeck-skill-html-deck-<version>.zip`，解压得到 `html-deck/` 文件夹（自 v0.3.8 起重新随版本发布；安装版的 `resources/skills/html-deck/` 也内置同一份）；
2. 或直接使用仓库里的 [`skills/html-deck/`](skills/html-deck/)。

**使用方式**

- 放进助手的 skills 目录，或直接把 `html-deck/` 文件夹交给它；
- 然后一句话即可，例如：*“按这个 html-deck skill，把下面的大纲做成 PresenterDeck 演示：……（可以附上素材、讲稿或参考页面）”*；
- 生成后默认只交付单个 `.html`：直接拖进 PresenterDeck，或点「选择单文件…」；`node tools/check-deck.js <演示文件夹或单文件.html>` 可先跑自检。AI 修改已有单文件：`node tools/pack.js --unpack <单文件.html> -o <临时文件夹>` → 改里面的页面/清单 → `node tools/pack.js <临时文件夹> -o <原单文件.html>`。
- **什么时候才交文件夹**：只有复杂大项目才以文件夹作为主交付物，条件写死在 skill 里：运行所需本地资源合计 ≥ 100 MB、含单个 ≥ 20 MB 音视频或单 HTML 实测 > 80 MB；或依赖运行时动态加载且单文件验证失效、文件夹版正常；或单 HTML 实测加载/内存不可接受而文件夹版正常。普通几十上百页图文、Canvas/WebGL、复杂动画只要体积达标仍默认单 HTML；交付文件夹时 AI 必须说明命中的条件和证据。
- 3 套示例的单文件版见 [`examples/single-html/`](examples/single-html/)：`minimal-3p.html`（最小结构）、`motion-lab.html`（复杂动效）、`product-launch.html`（完整发布会）；对应源稿和目录说明见 [`examples/README.md`](examples/README.md)。

## 页面切换效果与热更新

- **转场**：HTML 演示可在 `deck.json` 写 `transition`（全局）或每页 `transition`，支持 `fade`、`slide-left/right/up/down`、`cover`、`zoom`、`flip`、`blur`，可设 `duration`（0.1–3 秒）与 `easing`（含 `cubic-bezier(...)`）。编辑器的页面面板可以直接选，AI 也可以直接改清单；`npm run check:deck -- 文件夹` 可校验。编辑器里对设置了非硬切换效果的页面点「重播本页」，会重置分步并实际预演一次该切换效果（硬切仍直接刷新）。
- **热更新**：单文件播放时监听的是原 `.html` 本身，旧版文件夹模式则监听文件夹。后台 AI 解包修改再打包回原路径（原子替换）或编辑器保存后，约 1 秒内自动刷新当前页并保留页码/分步，备注、下一页预览和缩略图同步更新；编辑器有未保存草稿时暂停并提示「载入磁盘新版」。软件自己的保存不会触发重复刷新。
- **点击翻页**：单屏/双屏下点页面空白都能前进；`interactive:true` 不再把整页当交互区，装饰性雪花/粒子画布（默认光标）仍点击翻页，只有控件、指针/抓取光标的可交互画布等才拦下点击。详见 [HTML 演示格式规范](skills/html-deck/references/HTML-DECK-SPEC.md)。

## 键盘快捷键

| 键 | 作用 |
| --- | --- |
| `→` `↓` `PageDown` `空格` `Enter` `N` | 下一步（分步 → 下一页） |
| `←` `↑` `PageUp` `Backspace` `P` | 上一步 |
| `B` / `W` | 黑屏 / 白屏 |
| `E` / `L` / `C` | 画笔 / 激光 / 清除 |
| `I` | 交互模式开关 |
| `Esc` | 结束放映 |

（也可在演讲者窗口底部工具栏或用控制台按钮操作。）

## 项目结构

| 目录 | 说明 |
| --- | --- |
| `src/main/` | 主进程：窗口与会话协调、HTML/PDF 本地服务、屏幕布局、显示切换、自检 |
| `src/main/integrations/` | 可选 PPT/WPS COM 适配器（`ppt-controller.js` / `ppt.js`） |
| `src/preload/` | 控制台 / 演讲者 / 观众窗口的 IPC 桥 |
| `src/renderer/` | 控制台、演讲者页、观众页、覆盖层（黑屏/画笔/激光）与共享 `deck-kit.js` |
| `native/` | PowerShell 系统桥：`agent.ps1`（可选 Office 接口）、`system.ps1` / `display-state.ps1`（显示与剪贴板查询） |
| `tools/` | `check-deck.js` 检查器、`switch.ps1` / `display-broker.ps1` 显示切换、开发/自检入口、SmartScreen 解除锁定 |
| `skills/html-deck/` | 给 AI 的 HTML 演示制作 skill |
| `examples/` | 3 套示例的源文件夹（`minimal-3p/`、`motion-lab/`、`product-launch/`）和打包好的单文件版（`single-html/`）；说明见 [`examples/README.md`](examples/README.md) |
| `test/` | 单元测试（`node --test`）与测试素材 |
| `docs/` | 开发文档（HTML 编辑器、显示切换）与截图 |
| `dist-extra/`、`start-presenterdeck.ps1` | 打包时放入发行包根目录的启动器 |

## 开发与测试

下一位开发者（或接手的 AI）请先阅读 [`docs/HANDOFF.md`](docs/HANDOFF.md)：其中记录了当前版本、克隆与验证命令、发行步骤和已知限制。

```powershell
npm ci
npm test                         # 单元测试：deck 加载/HTTP 服务、deck-kit 契约、快捷键、布局
npm run examples:build           # 源稿有改动时重新生成 examples/single-html/ 下的单文件示例
npm run examples:check           # 校验提交的单文件示例与当前源稿、打包器一致（npm test 也会检查）
npm run check:deck -- examples/product-launch
npm run test:app                 # 以独立 profile 启动桌面应用做端到端自检
npm run build:dir                # 生成 dist/win-unpacked
npm run test:packaged            # 对打包目录版做端到端自检
npm run dist:portable            # 生成便携版单 exe：dist/PresenterDeck-<版本>-portable-x64.exe
```

- `npm ci` 的 `postinstall` 会自动运行 `install-electron` 下载 Electron 运行时（首次需要联网）。如果下载中断，重新执行 `npm ci` 或 `npx install-electron`。
- `test:app` / `test:packaged` 会使用独立用户数据目录（`.userdata-test-source` / `.userdata-test-packaged`），不会改动你的日常设置；报告写在对应目录的 `media/selftest-report.json`。
- 正式发行只提供两种 Windows x64 版本：安装包和便携版单 exe，不再发布 zip 压缩包。便携版首次启动需要把运行文件解压到临时目录，因此会比安装版慢几秒。
- 安装包使用 Inno Setup 6 编译：先运行 `npm run build:dir` 生成 `dist/win-unpacked`，再用 `/DPayloadDir=<该目录> /DOutputDir=dist\release` 调用 `packaging/inno/PresenterDeck.iss`，产物为 `dist/release/PresenterDeck-<版本>-Setup-x64.exe`。安装包按当前用户安装，支持覆盖升级并保留用户数据。
- 发行包通过 `build.extraResources` 原样包含 `examples/`，所以重新打包会带上最新的单文件示例；不要只更新 `dist/` 而忘记提交 `examples/single-html/`。
- 显示模式切换的架构（启动器托管的本地代理、QueryDisplayConfig 校验）见 [docs/display-switch.md](docs/display-switch.md)。

## 已知限制

- **PPT / WPS 接口为实验功能**：需本机安装 PowerPoint 或 WPS 且 PowerShell COM 正常；默认折叠在控制台「PPT 接口（实验功能）」中，日常演示建议优先使用 HTML 或 PDF 兼容播放。
- **reveal.js 文件夹**：仅保留识别入口，完整的分页与备注同步尚未实现，请优先使用 `deck.json` 规范。

## License

[MIT](LICENSE)
