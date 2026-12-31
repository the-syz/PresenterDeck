# 单文件工程

## 用户怎么用

- 主入口是控制台的「选择单文件…」，也支持把 `.html` 拖进窗口、命令行 `PresenterDeck.exe "路径\演示.html"`。
- 仓库的 [`examples/single-html/`](../examples/single-html/) 为每套示例准备了可直接播放的单文件版，旁边的 `examples/<名称>/` 是对应源稿；更新与校验命令见 [`examples/README.md`](../examples/README.md)。
- 播放时一个文件即可离线使用：页面、图片、字体、CSS/JS、`deck.json`（含备注、分步、转场）等可静态追踪的本地资源全部内嵌。没有“大文件自动跳过”规则；漏内嵌会在打包结果的 `missing` 中报告。包含大体积音视频的复杂大项目按 [html-deck skill](../skills/html-deck/SKILL.md) 的阈值优先以文件夹交付。
- 点「编辑 HTML 演示」会从单文件解出内部工作副本；保存面板/文字/转场/备注后重新压缩写回原 `.html`，并在 `%APPDATA%\presenterdeck\single-projects\<路径哈希>\backups\` 保留最近 12 份。用户不需要维护旁路文件夹。
- 旧版演示文件夹（`deck.json + slides/ + assets/`）与 PDF 保持原行为，仍可直接打开、编辑、打包。文件夹编辑器顶栏的「打包为单 HTML…」会先保存当前草稿，再让你选择源文件夹以外的输出位置；源文件夹不会被转换或删除。命令行入口 `node tools/pack.js <演示文件夹> [-o out.html]`。
- Windows 上可以把单 HTML 导出到任意有写入权限的位置。编辑器的「打包为单 HTML…」使用应用内保存位置输入框（不再依赖会拦截盘符根目录的 Windows 原生保存对话框）：可输入或粘贴完整路径，省略 `.html` 会自动补全，目标必须在源文件夹之外；普通文件夹及尚不存在的子目录会自动创建。默认建议路径通常是源文件夹旁的同名 `.html`；如果源文件夹直接位于盘符根目录（如 `F:\演示文件夹`），默认改建议系统「文档」目录下的同名 `.html`。若输入位置当前权限不足（例如普通权限下直接写盘符根目录），输入框会保留并提示原因，可立即改选其他普通文件夹；盘符根目录等受保护位置需要以管理员身份运行 PresenterDeck。底层 `writeSingleAtomic()` 支持盘符根目录已有目录的复用（v0.3.8 的 `ensureDir()` 修复），命令行 `node tools/pack.js <演示文件夹> -o H:\汇报.html` 在运行账户本身有权限时可写入。

## 文件结构

外层是一个普通 UTF-8 HTML，`<script type="application/json" id="pd-payload">` 中保存 gzip+base64 的 JSON 载荷：`format: "presenterdeck-single", version: 1, deck, manifest, files{rel:{encoding:"text"|"base64",data}}`。运行时的查看器、转场与共享脚本内联，不依赖网络或额外目录。载荷经过 gzip 自检后才原子替换写入。

因此**不要用文本编辑器直接改内嵌页面**（gzip base64），请用打包工具解包、修改、再打包。

## AI/后台工具修改与热更新

```powershell
node tools/pack.js --unpack "D:\demo\汇报.html" -o "D:\temp\deck-src"
# 修改 deck-src\deck.json、slides\*.html、assets\* 等
node tools/check-deck.js "D:\temp\deck-src"
node tools/pack.js "D:\temp\deck-src" -o "D:\demo\汇报.html"
```

最后一步会重新生成载荷并原子替换原 `.html`。正在播放的观众屏、演讲者视图、下一页预览、缩略图，以及编辑器预览会检测到原单文件变化，保留当前页与分步并自动刷新。若编辑器有未保存修改，会暂停外部同步并显示冲突提示，不会悄悄覆盖草稿；自己的保存随后不会被误判成外部修改。

注意：解包是在编辑前读取当时最新版本；如果用户同时在软件里保存，请重新解包再改，不要拿过期副本覆盖。大文件内嵌后页数多时文件会变大，打包器默认只内嵌清单可达的资源。
