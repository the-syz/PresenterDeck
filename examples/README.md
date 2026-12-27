# 示例演示

这里每套示例有两种形态：

- **`single-html/<名称>.html`**：已经打包好的自包含单文件，可直接拖进 PresenterDeck 播放，也可以双击在浏览器中离线预览。初学和试播用这个。
- **`<名称>/`**：可编辑的源稿文件夹（`deck.json` + `slides/` + `assets/`），用来阅读写法、修改备注和页面，或在 PresenterDeck 中按文件夹方式编辑。单文件也可直接在软件内编辑并保存回原文件。

| 源稿 | 单文件 | 页数 | 内容 |
| --- | --- | --- | --- |
| [`minimal-3p/`](minimal-3p) | [`single-html/minimal-3p.html`](single-html/minimal-3p.html) | 3 | 最小结构：封面、三步分步、选择页 |
| [`motion-lab/`](motion-lab) | [`single-html/motion-lab.html`](single-html/motion-lab.html) | 7 | 动效实验：循环、分步出现、3D 翻转、计数、分支状态机、交互联动、时间线 |
| [`product-launch/`](product-launch) | [`single-html/product-launch.html`](single-html/product-launch.html) | 12 | 完整发布会：分步、交互控件、拖动、弹窗、拖拽/画布镜像、演讲者备注 |

## 更新单文件示例

在仓库根目录运行：

```powershell
npm run examples:build   # 重新打包全部源稿并清理已不存在的旧输出
npm run examples:check   # 只校验，不修改文件；npm test 会执行同样的检查
```

`single-html/` 是构建产物目录，但需要随仓库和桌面发行包一起发布，因此要提交更新。请修改对应源稿后重新生成，不要直接修改 `single-html/*.html`。源稿或内联的播放器运行时发生变化时，过期的单文件示例会让测试失败。
