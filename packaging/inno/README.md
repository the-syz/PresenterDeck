# PresenterDeck Inno Setup 安装器

`PresenterDeck.iss` 是 Windows x64 中文 / English 双语安装器的源文件，需要 Inno Setup 6。

## 构建

```powershell
ISCC.exe `
  /DPayloadDir=<绝对路径>\dist\win-final-runtime\win-unpacked `
  /DOutputDir=<绝对路径>\out `
  packaging\inno\PresenterDeck.iss
```

- `PayloadDir` 是官方打包后可直接运行的 `win-unpacked`，至少包含 `PresenterDeck.exe`、`resources\app.asar` 和启动脚本。
- `OutputDir` 可指向较短的本地目录；0.3.8 输出文件名为 `PresenterDeck-0.3.8-Setup-x64.exe`。
- `languages\ChineseSimplified.isl` 来自 Inno Setup 6.5 官方翻译库，文件保持原样。脚本的 `[Languages]` 首项是中文，第二项是英文，并关闭自动语言检测及上次语言记忆，因此默认始终中文。
- 欢迎页右下角的 `LanguageSwitchButton` 用新进程 `/LANG=目标语言` 重开安装器。切换只发生在欢迎页，不保留已选路径或额外命令行参数。语言切换针对安装与卸载界面，不是应用内界面切换。

## 行为

- 按当前用户安装，默认 `%LOCALAPPDATA%\Programs\PresenterDeck`，无需管理员权限。
- **覆盖安装**：目标位置页会读取当前用户已有安装的卸载登记位置。检测到已安装时，自动填入原目录并勾选“覆盖安装”，此时目录框和“浏览”禁用；取消勾选后可以更改目录。未检测到安装时不显示该选项。勾选覆盖安装时直接进入安装，不再弹出冗余的“文件夹已存在”提示；未勾选而目标文件夹已存在时，安装器用当前语言确认一次，回答“否”留在目标位置页。安装前会请求关闭正在运行的 PresenterDeck，安装完成后保留原安装目录下的 `.presenterdeck-data`、稿件和用户设置。
- 可选桌面快捷方式，同时创建开始菜单启动和卸载快捷方式。
- 快捷方式直接指向 `{app}\PresenterDeck.exe` 并使用统一品牌图标；应用随程序启动内置的显示代理。
- 卸载器使用安装语言显示；卸载只删除安装器拥有的文件，保留安装目录下 `.presenterdeck-data` 用户配置、缓存和本地稿件。

可选构建参数 `/DInstallerMutex=<名称>` 可更改 Setup 的互斥量，仅用于自动化测试时与已打开的正式安装器并行；正式构建不要覆盖默认值。

## 验证提示

直接在 DSH 的 Bash / PowerShell 子进程里启动安装后的 Electron 应用时，要移除继承的 `ELECTRON_RUN_AS_NODE=1`。这是运行代理的环境变量；保留它会让 Electron 以 Node 模式启动并很快退出，普通桌面双击不会继承该变量。
