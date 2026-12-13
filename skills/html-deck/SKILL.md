---
name: html-deck
description: 制作可供 PresenterDeck 播放的 HTML 分页演示（deck.json + 逐页 HTML + 备注 + 分步/交互页），用于替代 PPT 或做更复杂的网页演示。Use when the user asks to build a slide deck as web pages, convert an outline/notes into an HTML presentation, or produce a PresenterDeck-compatible folder.
---

# 用 PresenterDeck 格式做 HTML 演示

目标：产出一个**文件夹**，双击用 PresenterDeck 打开就能分页播放，演讲者视图里有备注、
下一页预览、计时器；页面可以逐条出现，也可以有可点击的交互内容。

## 1. 先确定三件事（不要跳过）

1. **场合**：内部评审 / 发布会 / 授课。这决定密度：发布会一页一句话，评审一页一个判断。
2. **结论**：整场只允许一个主结论。把它写在 `deck.json` 的 `title` 里，第一页就亮出来。
3. **时长**：15 分钟约 10–12 页；30 分钟约 18–22 页。多于此就拆成两场。

## 2. 结构模板（10 页版，按需增减）

| # | 页面 | 承担的作用 | notes 写什么 |
| --- | --- | --- | --- |
| 1 | 封面 | 标题 + 一句价值主张 | 开场怎么起头，别说“大家好我讲三点” |
| 2 | 议程 | 三段式，让听众知道多久能听到结论 | 时间分配 |
| 3 | 问题 | 3 个痛点，逐个出现 | 每个痛点停几秒、看谁有反应 |
| 4 | 证据 | 一组对比数字 | 样本量、口径、哪句不能说过头 |
| 5 | 方案 | 结构图或两栏 | 为什么这么设计，不做什么 |
| 6 | 对比 | 表格（旧做法 vs 新做法） | 只讲两行，其余让人自己看 |
| 7 | 强调页 | `fullscreen:true`，一句话 | 停 3 秒不说话 |
| 8 | 案例 | 1–2 个案例，`interactive:true` | 有人问细节时点哪里 |
| 9 | 路线图 | 批准后 30 天 | 降低“批了会不会烂尾”的顾虑 |
| 10 | Q&A | 资源在哪 | 哪些问题会后再说 |

## 3. 目录与文件

严格按 [docs/HTML-DECK-SPEC.md](../../docs/HTML-DECK-SPEC.md)：

```
<project>/
├─ deck.json
├─ slides/NN-*.html
└─ assets/deck.css        # 全站共享样式
```

- 每页一个 HTML 文件；共享样式只写一份。
- `size` 固定 `1280×720`（16:9），所有排版按这个画布设计。
- **不要引用 CDN**（内网/会场常常没外网）。字体用系统字体栈：
  `"Microsoft YaHei UI","Microsoft YaHei","Segoe UI",system-ui,sans-serif`。
- 需要图标就用内联 SVG 或 emoji，别引图标库。

## 4. 写法要点（直接影响投影效果）

- 正文 24px 起，标题 44px 起，注释 15px 起；一屏别超过 45 个汉字/行。
- 深色底统一（`#0b1020` 一类），强调色单一（一个青色或一个橙色）。
- 卡片的边框、圆角、内边距用 CSS 变量统一，别每页手写。
- 分步：`<div class="card" data-step="1">` + `"steps": 3`。控制在 3–4 步，更多就拆页。
- 交互页：`interactive: true`，页面内用普通 JS（点击展开面板），不要全屏弹窗、不要 `alert`；演讲者视图会显示「可交互」徽标提醒你这里可以点。
- 全屏强调页：`fullscreen: true`，页面自己做成 `height:100%` 居中大字；演讲者视图会显示「强调页」徽标。
- 页脚统一：左标题右页码，`1 / 10`。
- 每页必须写 `notes`：写**怎么讲**（停顿、反问、看谁），不要复述屏幕上的字。

## 5. 生成后自检（用脚本或肉眼都要过）

1. `node -e "JSON.parse(require('fs').readFileSync('deck.json'))"` 通过。
2. 每个 `slides[].src` 都存在；打开每页无 404（看控制台）。
3. 1280×720 下无滚动条：临时把浏览器窗口设成 1280×720 检查。
4. 每页 `notes` 非空；`steps` 与最大 `data-step` 一致。
5. 断网打开：图片/字体全部来自本地。
6. 用 PresenterDeck 实际播一遍：空格翻页、←退页、演讲者视图里备注和下一页都对得上。

## 6. 交付

- 整个文件夹交给用户（不要打包成单文件 HTML，播放器需要分页文件）。
- 附一句话说明：`deck.json` 是入口清单，改顺序/改备注都改它。
- 如需替换成 PPT：保持同样的 10 页结构，把每页要点抄进 PPT 即可，不要两套内容各写一遍。

## 交付前自查

生成后如果本机装了 PresenterDeck，可运行 `PresenterDeck.exe --check-deck <文件夹>`，
确认没有 error（缺文件/解析失败）、也尽量消掉 warn（没备注、没有分步页、标题为空）。

## 动效（复杂动画）参考

需要循环、出现/消失、元素变化、页面内跳转、交互联动、整页编排时，直接对照 `examples/motion-lab`：

- 循环：`animation: x var(--d) infinite`；统一加速就改容器上的 `--d` 变量，不要改每个元素。
- 出现：`clip-path`（裁剪）、`filter: blur()`（对焦）、`transform`（位移旋转）、`mask-position`（横扫）；淘汰用“容器 class + transition-delay 逆序”。
- 元素变化：`rotateY` 3D 翻转、SVG `stroke-dasharray/offset` 描边、`requestAnimationFrame` 数字滚动、`hue-rotate`。
- 页内逻辑：自己维护状态机，翻页只调用 `Deck.next()`；这类页要在 deck.json 标 `"interactive": true`。
- 交互：滑块写 CSS 变量，开关/按钮只切 class；不要在滚动事件里改布局属性。
- 编排：`element.animate()` 时间线 + `requestAnimationFrame` 进度条，`fill: 'forwards'`，重跑前先 `cancel()`。

原则：只动 `transform` / `opacity` / `filter`，不动 `width/height/top/left`；每页动画总时长控制在 8 秒内，讲的时候可重播。
