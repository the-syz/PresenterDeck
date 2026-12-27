# PresenterDeck HTML 演示格式规范 v1

本规范定义当前播放器的文件与运行协议，不规定演示的美术风格或内容结构。AI 制作指引见 [SKILL.md](../SKILL.md)。本文件包含生成演示所需的播放协议与可选编辑标记，可随整个 skill 文件夹独立分发。

## 1. 播放所需的文件

```text
演示文件夹/
├─ deck.json
├─ slides/
│  ├─ 01.html
│  └─ 02.html
└─ assets/          # 可选，本地 CSS、图片、字体、脚本等
```

- 原生格式为 `deck.json` + 每页一个完整 HTML 文件。文件名、子目录和 HTML 内部结构可自定，页序由 `slides` 数组决定。这里的文件夹是**制作源稿/复杂项目的交付格式**；普通新演示最终应打包成单 HTML，是否属于例外见 [SKILL.md](../SKILL.md) 的「交付形式：先判定单文件还是文件夹」硬条件。
- `slides[].src` 相对于 `deck.json`；**页面内的相对 URL 相对于该 HTML**，CSS 内 `url(...)` 相对于该 CSS 文件。比如 `slides/01.html` 引用共享样式用 `../assets/deck.css`，不是 `assets/deck.css`。
- 使用相对路径与本地资源，不写本机盘符路径，不用 `../` 越出演示根目录。中文文件名可以使用。交付文件应为 UTF-8。
- 播放时由本地 HTTP 服务器提供文件，不需要额外运行 npm、编译工程或联网。默认交付应能离线播放；用户指定在线服务时另行说明依赖。
- 文件夹可在 PresenterDeck 控制台的「旧版文件夹…」选择并编辑；已默认交付的单 HTML 用「选择单文件…」打开即可。双击单页源稿 HTML 只能检查部分页面表现，不能验证播放器分步与备注。

## 2. 清单 deck.json

```json
{
  "title": "研究进展报告",
  "size": { "width": 1280, "height": 720 },
  "slides": [
    { "src": "slides/01.html", "title": "研究问题", "notes": "说明研究范围与已有证据。" },
    { "src": "slides/02.html", "title": "主要结果", "notes": "解释图表口径与限制。", "steps": 3 }
  ]
}
```

| 字段 | 类型 / 默认 | 行为 |
| --- | --- | --- |
| `title` | string / 文件夹名 | 演示标题；不要求写成结论 |
| `size` | `{width,height}` / 1280×720 | 正数设计尺寸，所有页按该画布渲染再整体缩放；可选其他尺寸和比例 |
| `theme` | object / `{}` | 元数据提示，播放器不据此生成样式 |
| `slides` | 非空 array | 必需；一个条目对应一页 |

每页字段：

| 字段 | 类型 / 默认 | 行为 |
| --- | --- | --- |
| `src` | string，必需 | 本地 HTML 相对路径；`file`、`href` 是兼容别名，新文件推荐统一用 `src` |
| `title` | string / HTML `deck-title` meta 或“第 n 页” | 页面列表中的短标题 |
| `notes` | string / HTML 备注或空串 | 纯文本备注，支持 `\n` 换行；空备注合法 |
| `steps` | 非负整数 / 0 | 最大页内步骤；省略时可读页面 `<meta name="deck-steps" content="3">` |
| `interactive` | boolean / false | 控件、局部交互或拖拽页设置 true，防止交互点击误翻页；演讲者视图自动启用交互 |
| `fullscreen` | boolean / false | 强调页提示标记，不更改观众屏布局；观众窗口本来就全屏 |

备注读取顺序：优先读取该页 `deck.json` 的 `notes`，包括显式空字符串；只有未提供或为 null 时，才读取**该页 HTML** 中的 `<script type="application/deck-notes">...</script>`。当前没有实现 `<meta name="deck-notes">` 读取，请不要用它作为唯一备注来源。

## 3. 页面与设计画布

最小静态页面如下，示例浅色仅为演示，不是指定主题：

```html
<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>研究问题</title>
  <style>
    html,body{margin:0;width:100%;height:100%;overflow:hidden}
    *{box-sizing:border-box}
    body{background:#fff;color:#17202a;font-family:"Microsoft YaHei","Segoe UI",sans-serif}
    main{height:100%;padding:56px 72px;display:grid;align-content:center;gap:24px}
    h1{font-size:48px;margin:0} p{font-size:28px;line-height:1.5;margin:0}
  </style>
</head>
<body>
  <main><h1>研究问题</h1><p>用材料支持的文字说明问题与边界。</p></main>
</body>
</html>
```

- 播放器把页面 iframe 设置成 `size` 尺寸，再等比例缩放；不会为不同窗口重新排列内容。以设计画布检查排版，不以整块屏幕的物理分辨率为准。
- px、百分比、Grid、Flex 和 `vh/vw` 都可以使用；`vh/vw` 指页面 iframe 的视口，不是物理显示器。不要把缩放、全屏与响应式布局混为一谈。
- 根页面不滚动，文字/图片/图表不可被裁掉。局部可滚动组件按需要作为交互控件；普通页面超出时应重排或分页。
- 不要求固定容器 class、统一卡片、深色背景、页脚、字体或标题样式。静态页不需要脚本即可显示。

## 4. 可选分步协议

普通分步**需要页面加载共享 kit**；仅写 `steps` / `data-step` 不会让元素自动切换。把脚本放在页面内容之后，保证初始化能读取到元素：

```html
<h2>主要结果</h2>
<p>进入本页即显示的内容。</p>
<p data-step="2">第一次前进后显示的结果。</p>
<p data-step="3">第二次前进后显示的限制。</p>
<script src="/__pdeck/shared/deck-kit.js"></script>
```

清单设置 `steps: 3`。进入该页时 `step=1`，随后前进到 2、3，再一次前进才翻到下一页；无分步时初始 `step=0`。从上一步回退可以到 step 0，因此脚本应能处理 0。

- kit 给 `data-step="k"` 元素在 `step >= k` 时添加 `.pd-on`，反向操作会移除。默认隐藏未显示元素并做透明度过渡；不要再写一条永久覆盖 `.pd-on` 的隐藏规则。
- `data-keep` 只取消 kit 默认隐藏样式，`.pd-on` 仍正常更新，适合自定义高亮、公式推导或复杂动效。它不保证元素自动出现。
- 普通声明式分步的 `steps` 与最大步号保持一致。由脚本管理的分步不强制使用 `data-step`，但 `steps` 应覆盖实际讲解步骤。
- 不使用分步就省略或设置 0；不要求每份演示都有动画。分步数和动画时长没有固定上限要求，按讲解节奏选择。

kit API：

| API | 用法 |
| --- | --- |
| `Deck.step` / `Deck.steps` | 当前步骤 / 最大步骤 |
| `Deck.onStep(fn)` | 订阅后续 `fn(step,total)`；不自动调用新注册回调，如需初始绘制应手动调用一次 |
| `Deck.next()` / `Deck.prev()` | 请求前进/后退；有分步时先变化步骤 |
| `Deck.go(index)` | 跳到指定页，页码从 **1** 开始 |
| `Deck.isEmbedded` | 是否处于 iframe；不等于已经检测到 PresenterDeck 主程序 |

例如自定义图表更新：

```html
<script src="/__pdeck/shared/deck-kit.js"></script>
<script>
  function renderStep(step,total) { /* 根据 step 重建确定的可见状态 */ }
  Deck.onStep(renderStep);
  renderStep(Deck.step,Deck.steps);
</script>
```

播放器按需发送 `{type:'pd:step',step,total,index}`，页面自行订阅时检查 `event.source === window.parent`。kit 会在初始化后发 `pd:ready` 请求同步。无 kit 的自定义实现也应在就绪时发该消息；不要依赖“第一次通知一定早于页面加载”。

## 5. 交互、动画与快捷键

- 普通页点击空白或使用播放器的前进键会前进。`interactive:true` 仅表示这一页**含有控件/局部交互**，不会把整页都变成交互区：点空白（包括装饰性背景 canvas/雪花动画）仍然前进；只有命中的控件/链接/带 `cursor:pointer|grab|move` 的拖拽面/标注 `data-pd-interactive` 的区域、滑块、输入框或带 controls 的视频才会拦下点击，交互页可用播放器「下一页」或键盘继续。
- 页面内部按钮、tab、弹窗、图表、SVG、Canvas、CSS 或 Web Animations 动画都允许，不规定布局或动效技术。纯自动动画页不必设置 `interactive:true`，有用户操作才需要。装饰性 canvas/svg（下雪、粒子、背景图）保持默认 `cursor`，不要写 `data-pd-interactive` 或 pointer/grab 光标，否则会被当成可交互控件而不再点击翻页；真正可拖拽/点击的画布或 3D 模型请设 `cursor:grab`/`pointer` 或 `data-pd-interactive`，并给用户留页内按钮或提示用键盘/下一页继续。
- 导航走 `Deck.next/prev/go`，或者等价的 parent postMessage（`pd:next`、`pd:prev`、`pd:nav` + `index`）。不要把顶层窗口导航走，也不要用页面自己的分页逻辑代替清单。
- 演讲者预览的控件操作会转发给观众页。range 会被设置 value 并派发 input/change；普通拖拽会派发合成指针事件。不要因 `isTrusted:false` 丢弃这些事件；调用指针捕获前应检查或处理失败。
- 页面不注册与播放器冲突的全局按键：Esc、方向键、空格、Enter、PageUp/Down、Backspace、N/P、E/L/B/W/C、F5 等。弹窗用关闭按钮；文本输入型复杂交互须在实际播放器中检查快捷键行为。
- 不依赖单页仅运行一个实例：演讲者当前页/下一页预览也会执行脚本。避免加载即发声、抢焦点、写共享状态或触发真实操作；随机动画若要求两侧一致应使用固定种子。基于实际操作的同步不代表任意动画时间线逐帧锁定。
- 复杂动画参考 `examples/motion-lab`。循环、转场、逐步推导均可；回退、重播或重新加载应可复现，注意清理重复计时器和旧动画。

## 5.1 页面切换效果（AI 与编辑器都可写）

转场可选、纯 CSS/WAAPI 实现，不依赖外部库。写在 `deck.json` 顶层 `transition` 对所有页生效；某一页要不同效果，就在该页条目里写 `transition` 覆盖（不与顶层深合并）。不写或 `type:"none"` 时保持硬切。**只做整页切换的视觉转场；页内分步仍使用 `data-step`。**

```json
{
  "transition": { "type": "fade", "duration": 0.6, "easing": "ease-out" },
  "slides": [
    { "src": "slides/01.html", "title": "封面", "transition": { "type": "slide-left", "duration": 0.8, "easing": "cubic-bezier(.2,.8,.2,1)" } },
    { "src": "slides/02.html", "title": "数据", "transition": { "type": "zoom", "duration": 0.5, "easing": "ease-out" } }
  ]
}
```

| 字段 | 取值 | 说明 |
| --- | --- | --- |
| `type` | `none`（默认）`fade` `slide-left` `slide-right` `slide-up` `slide-down` `cover` `zoom` `flip` `blur` | 硬切 / 淡入淡出 / 向左·右·上·下推出 / 覆盖滑入 / 缩放 / 翻转 / 模糊溶解 |
| `duration` | 0.1–3 秒，默认 0.5；`0.25`、`"0.5s"`、`"500ms"` 均可 | 超出范围不合法，编辑器会夹紧 |
| `easing` | `ease` `ease-out` `ease-in` `ease-in-out` `linear` 或 `cubic-bezier(x1,y1,x2,y2)`（x 在 0–1，y 可超调） | 也可写 `"ease-out-cubic"` 内置曲线 |

- `slide-left`：新页从右侧推入、旧页向左推出；`slide-right/up/down` 同理。`reverse:true` 可反转方向（适合 Forward/Back 不同观感）。
- AI 改转场：直接改 `deck.json` 的 `transition` 或 `slides[n-1].transition` 即可，运行中的编辑器预览与放映会热更新并在下一次翻页生效，不影响正在显示的动画。不要为了转场在页面 HTML 里自己监听翻页做遮罩动画。
- 校验：`node tools/check-deck.js "文件夹"` 会检查转场字段并给出 `transitionTypes`；编辑器“页面”面板底部「页面切换效果」可下拉选类型、拖动时长、填写缓动，保存同样写入清单。非硬切的页面可在编辑器里点「重播本页」就地预演该切换效果（先回到第 1 步再切换），硬切不播动画。

## 5.2 编辑与放映时热更新

- **编辑预览**：打开编辑器后会监听整个演示文件夹（`deck.json`、页面 HTML、CSS/JS、图片）。AI/外部编辑器保存后，预览自动刷新当前页；若清单结构、标题、备注、转场变了，编辑器同步载入；若改的是正在看的页面，保留当前页/分步。
- **正在放映**：通过 PresenterDeck 播放的演示同样监听源文件夹。外部修改 `deck.json` 或 HTML/JS/CSS 后约一秒内，观众屏与演讲者当前页会原地重载（保留当前页与页内分步），备注、下一页预览、缩略图同步更新；标题变化时演讲者顶栏与编辑器标题随之更新。**请在原文件夹上直接让 AI/工具修改**，不要改导出的副本。
- **冲突保护**：编辑器里有未保存的草稿时热更新会暂停，并出现「载入磁盘新版」按钮；点它才丢弃草稿载入新版。想保留自己的修改就先保存一次（保存会覆盖磁盘新版，需自己先合并）。
- 热更新只重载当前查看的页面及共享资源；已导出的 PDF/截图不会变，浏览器独立打开的副本也不会自动刷新（必须由 PresenterDeck 播放）。

## 6. 可选编辑器约定

这些标记提升可编辑性，不是播放必需条件。优先保留真实 HTML 文字；SVG/Canvas 和运行时生成内容不属于当前普通文字编辑范围。

标准动效的页面元素可写为：

```html
<p data-step="2" data-pd-effect="fade"
   data-pd-duration="0.4" data-pd-delay="0">需要分步解释的结果</p>
<script src="/__pdeck/shared/deck-kit.js"></script>
```

- `data-pd-effect` 支持 `fade`、`left`、`up`、`zoom`，时间单位为秒。`none` 不启用标准效果；原有 CSS 仍可能产生动画。
- PresenterDeck 对带标准效果标记的页面按需加载共享动效运行时。套用标准效果会接管该元素的入场动画，不应机械叠加到复杂自定义动画上。`data-keep` 元素不供编辑器套用标准效果。
- 复杂动画可用 `data-pd-edit-vars="--speed,--distance"` 开放所选元素的 CSS 数值变量，实际动画代码负责使用变量。当前编辑器接受纯数值及 `ms/s/px/%/deg` 单位；不强制暴露所有参数。
- 直接双击 HTML 或部署到别的服务器时，`/__pdeck/...` 不会自动存在。如另需独立网页版，应另附本地 kit/动效资源并调整路径，单独验证。

## 7. reveal.js 边界

当前代码能识别含 reveal 标记的 `index.html` 文件夹，但没有完成分页、备注提取及编辑适配。**不要把“可识别”当作完整兼容。** 新生成文件统一采用本规范的 `deck.json` 格式；不强制更换已有第三方演示的源格式。

## 8. 验证与交付

- 静态检查：`deck.json` 合法、至少一页、所有 HTML 和依赖存在、字段类型与画布正确。可用 `npm run check:deck -- "演示文件夹"` 检查加载与统计，或 `PresenterDeck.exe --check-deck "演示文件夹"` 生成检查报告。
- 检查器不能证明排版、所有资源和动画无误；其“无分步/无备注”提醒不是播放错误，不必为消除提醒添加无意义内容。报告在当前用户数据目录的 `media/check-report.json`，路径随启动器/profile 配置变化，不应假定固定 AppData 路径。
- 渲染检查：按清单尺寸逐页查看，确认无缺图、乱码、溢出、遮挡；必要图表、单位、标注与引用清楚。按实际投影和内容密度选择字号、对比度和边距，不设统一美术门槛。
- 播放检查：前进/回退、当前页/下一页、备注、分步、交互和结束逻辑；有编辑器时可用展示页和演讲者视图草稿预演。无法运行时报告未验证项。
- 最后一页完成后再前进进入播放器黑色结束页，再前进退出放映；结束页后退返回最后页。演示自己可以有结论、致谢、Q&A 或参考文献尾页，不要求固定结束文案。
- **默认只交付打包并验证过的单个 `.html`**，用「选择单文件…」打开，可在现有编辑器里改文字/备注/动效/转场并保存回原文件；不额外把中间源文件夹当第二份交付物。**仅当命中 [SKILL.md](../SKILL.md) 的三条复杂大项目硬条件之一**（重型媒体或体积阈值；静态打包后运行必需的动态加载失效且文件夹版正常；单 HTML 实测性能不可接受而文件夹版正常）才交付整个文件夹或 ZIP，并在交付说明开头写明原因、实际数值与验证证据。文件夹保留相对路径，可在软件编辑后用「打包为单 HTML…」导出（源稿保留，导出写入所选外部路径并同时保存当前修改）。两种形式都要提供打开方式、已做检查和未验证项；源文件中的图表、数据、文献应有真实依据，缺失材料明确标注。
