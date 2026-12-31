# PresenterDeck 开发交接

> 整理日期：2027-01-01（Asia/Shanghai）。给在另一台电脑上继续开发的人或 AI 使用。

## 当前状态

- **仓库**：<https://github.com/the-syz/PresenterDeck>（公开仓库，默认分支 `main`）。
- **当前已发布版本**：`v0.3.9`，附注标签 `v0.3.9` 指向提交 `ade8c66`：`fix(editor): choose single-HTML export path in-app; release v0.3.9`。
- **官方 Release**：<https://github.com/the-syz/PresenterDeck/releases/tag/v0.3.9>，GitHub Actions `Release`（run `53051377596`）构建和发布成功，不是草稿或预发布版，恰好三个资产。
- **最新正式产物**（发布后通过 GitHub Release API 核对大小与 `sha256:` 摘要；skill zip 已实际下载并独立复算一致）：

  | 文件 | 字节数 | SHA-256 |
  | --- | ---: | --- |
  | `PresenterDeck-0.3.9-Setup-x64.exe` | 114,192,472 | `326adc35fc0214f21a2b870ea27a02fa6d1e49748759e316d4d2cc150f02bfa9` |
  | `PresenterDeck-0.3.9-portable-x64.exe` | 112,405,740 | `86c83113d64e29fdabc481e99d0763c1485877f135155bd7876e445f099a1ffb` |
  | `PresenterDeck-skill-html-deck-0.3.9.zip` | 16,828 | `ae644af764902b59c7a781e14b3255dcb55b08e2802380bea1b6620351ef48fe` |

- **v0.3.9 的代码内容（编辑器单 HTML 导出）**：
  - 文件夹演示在编辑器点击「打包为单 HTML…」后改用应用内路径输入框，不再调用会拦截盘符根目录的 Windows 原生另存为对话框；可输入任意有写入权限的完整路径，自动补全 `.html`，自动拒绝源文件夹内部目标；不存在的普通多级目录会自动创建。
  - 默认目标仍是源文件夹旁的同名 `.html`；源文件夹直接位于盘符根目录时默认建议系统「文档」目录。权限不足（如非管理员写盘符根目录）时输入框保留并显示中文原因，可直接改路径重试；受保护位置需以管理员身份运行。
  - 回归测试新增根目录回退场景，`npm test` **37/37 通过**，`npm run examples:check` 三套示例一致；Node 24 也实测通过。真实 Electron 编辑器通过 CDP 烟测：应用内弹框显示、权限失败保留重试、向不存在的多级中文目录成功导出 12 页 14 文件 67,889 字节且 SHA-256 与已提交 `product-launch.html` 一致。
- **v0.3.8 历史内容**：
  - 修复 Windows 上从文件夹导出单 HTML 到盘符根目录（如 `H:\汇报.html`）时报 `EPERM: operation not permitted, mkdir 'H:\'`。`src/pack/container.js` 的 `ensureDir()` 先复用已存在目录，仅在缺失时创建；打包、覆盖写入和解包均使用它。
  - 正式发行包恢复附带 `html-deck` skill 压缩包；此前 v0.3.7 漏发了第三个资产。
  - 回归测试覆盖盘符根目录场景；发布前 `npm test` 为 **36/36 通过**，三套示例的打包检查通过。
  - 用官方 0.3.8 安装包安装后，从包内 `app.asar` 解出的 `packDeck()` 实际向盘符根目录导出并覆盖写入成功。
  - 已把仓库重新克隆到本机的一个全新目录，按下面的命令执行 `npm ci` 后，`npm test` 为 36/36 通过、`npm run examples:check` 三个示例全部通过；不依赖旧工作区里的 `node_modules`、`dist` 或本地配置。

## 在另一台电脑上开始

需要 **Windows 10/11 x64、Git、Node.js 22 x64**（本次验证版本 Node.js `22.17.1`、npm `10.9.2`；README 的最低口径是 Node 20+，CI 用 Node 22）。系统自带的 Windows PowerShell 5.1 即可。源码运行不需要本机安装 PowerPoint、WPS 或 Inno Setup。

在 PowerShell 中执行（克隆目录可放在普通本地盘，不一定是本工作区）：

```powershell
git clone https://github.com/the-syz/PresenterDeck.git
cd PresenterDeck
git fetch --tags
git status
npm ci
npm test
npm run examples:check
npm start
```

- `npm ci` 会通过根目录的 `postinstall`（`install-electron`）安装 Electron 运行时，同时安装 electron-builder 等开发依赖；首次下载需要联网。正常完成后 `node_modules/electron/dist/electron.exe` 应存在；若当时网络中断，可重新运行 `npm ci` 或 `npx install-electron`。不要直接复制旧电脑的 `node_modules` 或 `dist`，它们没有纳入 Git。
- `npm start` 启动桌面应用；`npm run dev` 是开发入口。`npm run check:deck -- examples/product-launch` 可单独检查示例。
- 修改 `examples/` 源稿后，运行 `npm run examples:build` 重新生成 `examples/single-html/`，再把源稿和生成产物一起提交；`npm test` 会校验两者一致。
- 如果要在新电脑推送代码或标签，需要先在 Git 凭据管理器登录有该仓库写权限的 GitHub 账号；GitHub CLI `gh` 只用于方便地查 Release / 下载，不是基本开发必需。

给新电脑上的 AI 可直接发送：

> 接续开发 Windows 桌面程序 PresenterDeck。先克隆 https://github.com/the-syz/PresenterDeck ，并阅读 `docs/HANDOFF.md`、`README.md`、`docs/single-file.md` 和 `skills/html-deck/SKILL.md`。新电脑应满足 Windows 10/11 x64、Node.js 22、Git、PowerShell 5.1。用 `npm ci` 安装依赖，先运行 `npm test` 确认基线，再按我的新需求开发和验收。保持中文交流；不要重写已发布标签或覆盖远程历史；不要删除用户稿件和配置。

## 源码之外有什么、没有什么

- **唯一源码真相**是 GitHub 上的提交和标签。交接时本地 `main` 与 `origin/main` 一致、没有未提交的源码、没有 stash、没有额外 worktree。
- **无需备份即可丢弃的本地内容**：仓库里的 `node_modules/`（约 443 MB）、`dist/`（约 3 GB，本次构建/安装测试产物）、`.userdata-test-source/`、`.userdata-test-packaged/`、`boot.log`、旧截图、测试报告；根目录旧的 `PresenterDeck.exe`、旧源码 zip、`_pd_archive_20261215/`、`_asar_old/`、`_work/` 及各种构建日志是历史排查产物或旧版本，不是继续开发现版的必要条件。
- **仓库内已入库的历史材料**：文档、截图、格式规范、skill、三套示例（源稿和单文件版）及测试素材都在 Git 中。个别更早的历史归档不在当前分支；需要追溯时先用 `git log` / 已有标签，不要依赖旧电脑的 `_pd_archive_20261215/`。
- **没有需要随源码交接的密钥**：仓库不需要 `.env`、签名证书或本地 API Key 才能安装依赖、测试和源码运行。GitHub Actions 发布用的是仓库内置 `GITHUB_TOKEN` 权限。
- **本机用户数据不在仓库**：实际演示稿件、编辑器备份、个人设置保存在用户自己选择的位置或 `%APPDATA%\presenterdeck\`（例如 `single-projects/`、`media/`）；`%LOCALAPPDATA%\presenterdeck\` 还有日志和缓存。若还要保留旧电脑上的稿件、设置、编辑备份，请单独备份这些目录/文件；它们不能从 GitHub 恢复。测试 profile（仓库内 `.userdata-test-*`）不算用户数据。

## 发布新版本

正式 Windows 构建和发布由 `.github/workflows/release.yml` 在 GitHub 托管 runner 上完成（当前为 `windows-latest`，Node 22，测试 → 解包构建 → 便携 exe → Inno Setup 安装包 → skill zip → 发布）。

1. 在 `main` 上开发、测试并提交。
2. 同步修改版本号：`package.json`、`package-lock.json`（两处）、`packaging/inno/PresenterDeck.iss` 的 `AppVersion` 和默认安装互斥量 `PresenterDeck.Setup.vXXX`，以及对应说明里的版本示例。
3. 确认需要发布的示例、skill 和文档已提交且工作树干净。推送 `main`，然后新建并推送**新的**标签，例如下一版 `v0.3.10`，不要把已有标签强制移动到新提交。
4. `Release` 工作流会检查恰好三个发布资产，并创建/更新对应 GitHub Release。到 Actions 确认成功，再下载核对产物。

注意：`v0.3.9` 标签之后可能还有只改交接文档的 `main` 提交，这不表示已有新功能发布。继续工作前先 `git pull --ff-only`，以实际日志和标签为准。

本机此前没有可用的签名证书；正式安装包/便携版未签名，Windows SmartScreen 可能提示，需要用户选择“更多信息 → 仍要运行”。之前没有在隔离的普通本地目录直接运行打包后的目录版时，Inno/启动器曾出现异常；在 GitHub Actions 新构建并下载后安装的官方 0.3.8 已验证可安装、应用内打包代码可运行。以后变更打包方式时仍应在普通本地目录重新做安装/启动/卸载冒烟。

## 已知限制与下一接手人注意事项

- 产品定位是 Windows HTML 分页演示播放器：单文件 HTML 优先，`deck.json` 文件夹兼容，PDF 为回退；PowerPoint/WPS COM 是可选实验路径，不是主流程。
- 历史归档和 README 部分文字可能残留旧发行方式（例如 zip、旧版本号），以当前 `package.json`、`.github/workflows/release.yml` 和实际 Release 为准；更新文档时请顺手修正。
- `reveal.js` 文件夹目前只有识别入口，完整分页/备注同步尚未实现。
- 本次验证覆盖了单元/示例测试、官方发布构建产物检查、官方安装包的安装与卸载、包内打包器导出到盘符根目录；没有在新的实体多显示器环境上复验 PPT/WPS、镜像切扩展等硬件路径。
- 历史记录中桌面端到端自检曾有一个 **Blackout/Ink overlay** 断言失败，截至 v0.3.9 仍未修复，也不能把 `npm test` 全绿当成真实桌面全部行为的证明。`npm run test:app` / `npm run test:packaged` 会启动独立 profile 的桌面自检；当前机器有单逻辑屏限制，真实多屏/镜像/Office 需真机验收。
- 打包/安装相关改动后，至少执行 `npm test`、`npm run examples:check`、`npm run build:dir`，并验证安装、启动、退出、卸载及用户数据保留。不要提交 `.userdata-test-*`、`dist/`、`node_modules/` 或用户稿件。

## 旧工作区清理前的核对

- 其他电脑 `git clone` 后能通过验证，本机工作区才可丢弃；远端、标签、Release 和 skill 都已独立保存。
- 旧工作区根目录还有一份与源码无关的 `泛函分析习题.pdf` / `.tex`（以及 `_work/` 下相关数学实验材料），清理时不要当 PresenterDeck 构建垃圾删除；先另存。
- 本机 `D:\PresenterDeck-0.3.8\` 已保存官方交付副本及校验文件；它们可从 Release 重新下载，不是开发前置条件。
