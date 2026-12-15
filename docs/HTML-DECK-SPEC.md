# PresenterDeck HTML 演示格式规范 v1

本规范定义当前播放器的文件与运行协议，不规定演示的美术风格或内容结构。AI 制作指引见 [html-deck skill](../skills/html-deck/SKILL.md)，编辑功能见 [HTML 编辑器](html-editor.md)。

## 1. 播放所需的文件

```text
演示文件夹/
├─ deck.json
├─ slides/
│  ├─ 01.html
│  └─ 02.html
└─ assets/          # 可选，本地 CSS、图片、字体、脚本等
```

- 原生格式为 `deck.json` + 每页一个完整 HTML 文件。文件名、子目录和 HTML 内部结构可自定，页序由 `slides` 数组决定。
- `slides[].src` 相对于 `deck.json`；**页面内的相对 URL 相对于该 HTML**，CSS 内 `url(...)` 相对于该 CSS 文件。比如 `slides/01.html` 引用共享样式用 `../assets/deck.css`，不是 `assets/deck.css`。
- 使用相对路径与本地资源，不写本机盘符路径，不用 `../` 越出演示根目录。中文文件名可以使用。交付文件应为 UTF-8。
- 播放时由本地 HTTP 服务器提供文件，不需要额外运行 npm、编译工程或联网。默认交付应能离线播放；用户指定在线服务时另行说明依赖。
- 在 PresenterDeck 控制台选择该文件夹。双击单页 HTML 只能检查部分页面表现，不能验证播放器分步与备注。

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

- 普通页点击空白或使用播放器的前进键会前进；`interactive:true` 页的交互与翻页分开，翻页可用播放器控制。
- 页面内部按钮、tab、弹窗、图表、SVG、Canvas、CSS 或 Web Animations 动画都允许，不规定布局或动效技术。纯自动动画页不必设置 `interactive:true`，有用户操作才需要。
- 导航走 `Deck.next/prev/go`，或者等价的 parent postMessage（`pd:next`、`pd:prev`、`pd:nav` + `index`）。不要把顶层窗口导航走，也不要用页面自己的分页逻辑代替清单。
- 演讲者预览的控件操作会转发给观众页。range 会被设置 value 并派发 input/change；普通拖拽会派发合成指针事件。不要因 `isTrusted:false` 丢弃这些事件；调用指针捕获前应检查或处理失败。
- 页面不注册与播放器冲突的全局按键：Esc、方向键、空格、Enter、PageUp/Down、Backspace、N/P、E/L/B/W/C、F5 等。弹窗用关闭按钮；文本输入型复杂交互须在实际播放器中检查快捷键行为。
- 不依赖单页仅运行一个实例：演讲者当前页/下一页预览也会执行脚本。避免加载即发声、抢焦点、写共享状态或触发真实操作；随机动画若要求两侧一致应使用固定种子。基于实际操作的同步不代表任意动画时间线逐帧锁定。
- 复杂动画参考 `examples/motion-lab`。循环、转场、逐步推导均可；回退、重播或重新加载应可复现，注意清理重复计时器和旧动画。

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
- 交付整个文件夹或 ZIP，保留相对路径；提供打开方式、已做检查和未验证项。源文件中的图表、数据、文献应有真实依据，缺失材料明确标注。
