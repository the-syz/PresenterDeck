# PresenterDeck HTML 演示格式规范 v1

> 这份文档是 **给人和 AI 共同看的格式契约**。按它做的网页文件夹，PresenterDeck 可以直接
> 打开、分页、提取备注、识别交互页，并在演讲者视图里显示下一页和备注。
> 配套的 AI 生成指引见 [skills/html-deck/SKILL.md](../skills/html-deck/SKILL.md)。

---

> 写完可以用 `PresenterDeck.exe --check-deck <文件夹>` 自查：它会列出缺文件、没备注、
> 没有分步页等问题，报告在 `%LOCALAPPDATA%\PresenterDeck\media\check-report.json`。

## 1. 文件夹结构

最小可用：

```
我的演示/
├─ deck.json            # 必需（或 index.html 里用 reveal.js）
├─ slides/
│  ├─ 01-cover.html
│  └─ 02-agenda.html
└─ assets/
   ├─ deck.css
   └─ deck-kit.js       # 可选，首页里用到的辅助脚本
```

- 所有相对路径都相对于 `deck.json` 所在目录。
- 同一文件夹内可以放图片、字体、视频；播放器用本地 HTTP 服务整目录提供，跨域访问不会出问题。
- 文件名建议 `NN-标题.html`；排序以 `deck.json` 的 `slides` 顺序为准，不看文件名。

## 2. `deck.json`

```json
{
  "title": "月桂计划 · 内部发布会",
  "size": { "width": 1280, "height": 720 },
  "theme": { "accent": "#5ad1ff" },
  "slides": [
    {
      "src": "slides/01-cover.html",
      "title": "封面",
      "notes": "开场 30 秒：先给结论。",
      "steps": 0,
      "interactive": false,
      "fullscreen": true
    }
  ]
}
```

| 字段 | 类型 | 必需 | 说明 |
| --- | --- | --- | --- |
| `title` | string | 否 | 演示标题，显示在控制台与演讲者视图顶栏 |
| `size` | {width,height} | 否 | 幻灯片设计尺寸，默认 `1280×720`；播放器按此比例缩放，不重排 |
| `theme` | object | 否 | 仅作提示，播放器不使用 |
| `slides` | array | **是** | 逐页定义，顺序即播放顺序 |

每个 slide：

| 字段 | 类型 | 默认 | 说明 |
| --- | --- | --- | --- |
| `src` | string | 必需 | 相对该目录的 HTML 文件路径（也可写 `href`） |
| `title` | string | 文件名 | 页码跳转/缩略图用的短标题 |
| `notes` | string | `""` | **演讲者备注**，纯文本，支持 `\n` 换行；演讲者视图右侧大字显示 |
| `steps` | number | `0` | 页内分步数。`steps=3` 表示这一页要按 3 次“下一页”才翻页；进入该页时第 1 步已点亮，之后每按一次点亮下一步 |
| `interactive` | boolean | `false` | 标记为可交互页：进入这一页时演讲者视图自动切到「交互」模式，预览里可以直接点按钮/标签页/勾选，点击会镜像到观众屏；观众页本身始终允许点击/输入（不做拦截） |
| `fullscreen` | boolean | `false` | 标记“强调页”。演讲者视图顶栏显示「· 强调页」提醒；观众屏本来统一全屏，不会额外改变布局 |

> `steps` 与页面内的 `data-step` 对应：`data-step="k"` 的元素在 `step >= k` 时加 `.pd-on`（默认从 `opacity:0` 淡入；
> 元素加 `data-keep` 可以关掉这层默认隐藏，改成自己的视觉处理，示例见 `examples/minimal-3p/slides/02.html`）。
> 页面自己也可以不写 `data-step`，由页面内的脚本监听 `Deck.onStep(fn)` 自己演。

## 3. 页面 HTML 约定

- **一页一个文件**，`<html>` 根元素撑满视口；播放器会把 iframe 设置成 `size` 的比例再整体缩放，
  所以页面里**不要用 `vh/vw` 做关键排版**，用 `%` 或固定 px 更稳。
- 推荐每个页面 body 里只有一个 `.slide` 容器，`width:100%;height:100%`。
- **不要**在页面里放自己的“上一页/下一页”按钮去操作播放器以外的东西；需要翻页用
  `Deck.next() / Deck.prev() / Deck.go(n)`，它们通过 postMessage 通知播放器。
- 页面内交互（弹窗、tab、详情面板）完全自由，用普通 JS 事件即可；播放器只负责缩放与分页。
- 单页免滚动：`html,body{overflow:hidden}`；超出内容请分页，不要出滚动条。

### 备注的三种写法（优先级从高到低）

1. `deck.json` 里的 `notes`（推荐，集中管理）
2. 首页 HTML 的 `<meta name="deck-notes" content="...">`
3. 页面内 `<script type="application/deck-notes">...</script>`

### 分步的两种写法

1. `deck.json` 里写 `"steps": 3`（推荐）
2. 页面里 `<meta name="deck-steps" content="3">`

## 4. `deck-kit.js` 可选辅助

```html
<script src="/__pdeck/shared/deck-kit.js"></script>
```

| API | 说明 |
| --- | --- |
| `Deck.steps` | 本页分步数（读 meta 或播放器下发） |
| `Deck.onStep(fn)` | `fn(step, total)`，每步变化时调用 |
| `Deck.next() / prev() / go(index)` | 请求播放器翻页/分步 |
| `Deck.isEmbedded` | 是否在播放器内（直接双击打开时为 false） |

默认行为：带 `data-step="k"` 的元素在 step≥k 时加上 `.pd-on` 类（kit 自带透明度过渡），
所以最省事的写法是给元素加 `data-step`，不用写一行 JS。

### 拖拽类组件（画布、滑块、时间轴、可拖卡片）

演讲者视图的「交互」模式会把指针事件原样转发给页面，规则如下：

- 命中 `input[type=range]`：按指针位置直接写 `value` 并派发 `input`/`change`（拖动连续生效）。
- 命中其它元素且指针移动超过 ~4px：派发一串 `pointerdown` → `pointermove` … → `pointerup`
  （`PointerEvent`，`pointerType:'mouse'`，`buttons` 正确），元素上的拖拽逻辑正常触发。
- 元素只需要 `data-pd-drag` 作为约定标记（不读它也能工作），示例见 `slides/12-drag.html`。
- 转发的事件是合成事件（`isTrusted === false`）：不要依赖 `setPointerCapture` 成功，
  用"记录起点 + pointermove 计算"的写法最稳；`touch-action:none` 也要自己加。

设置里勾选 **「交互时只在观众屏执行」** 后，演讲者的点击/拖动仍然转发，但**演讲者预览本身不动**，
适合"观众屏才是真机、演讲者只想看备注"的场景。

### 交互页的两条约定

1. **不要用 Esc 关闭弹窗**：演示器里 Esc 是"结束放映"，页面内再监听 Esc 会两头打架。
   弹窗请用按钮关闭，或点遮罩关闭（示例：`examples/product-launch/slides/11-interactive.html`）。
2. **滑块必须可拖**：演讲者视图的交互模式下，滑块会按指针位置连续写值并派发 `input`/`change`，
   两侧同步；拖完不会翻页。

## 5. reveal.js 演示（兼容模式）

文件夹里有 `index.html` 且包含 `class="reveal"` 或 `Reveal.initialize(`，播放器自动按
reveal.js 处理：

- 用 reveal 自己的分页（`Reveal.next/prev/slide(n)`）驱动观众屏；
- 备注取自 reveal 的 `<aside class="notes">`（演讲者视图右侧显示）；
- 不读取 `deck.json`。若想同时用 PresenterDeck 的 pages/notes 能力，优先用第 2 节的格式。

## 6. 播放器提供给你的运行时信息（postMessage）

页面（iframe 内）可以监听：

```js
window.addEventListener('message', (e) => {
  if (e.data?.type === 'pd:step') console.log(e.data.step, e.data.total, e.data.index);
});
```

页面初始化时若在播放器内，会自动向父窗口发 `{type:'pd:ready'}`；点击/按键导航可发
`{type:'pd:next'}`、`{type:'pd:prev'}`、`{type:'pd:nav', index}`。

## 7. 自检清单（交付前逐条过）

- [ ] `deck.json` 能被 JSON.parse，`slides[].src` 全部存在（大小写敏感）
- [ ] 每页在 1280×720 下**不出滚动条**，内容不贴边（左右 ≥48px，上下 ≥40px）
- [ ] 字号：正文 ≥20px，标题 ≥40px，页码/脚注 ≥14px
- [ ] 每页都有 `notes`，且备注写的是“怎么说”，不是复述屏幕文字
- [ ] 有分步的页 `steps` 数字与 `data-step` 最大值一致
- [ ] 交互页（`interactive: true`）点到任何地方都不会把播放器卡住/跳页
- [ ] 演讲者视图「交互」灯亮时点预览里的标签页/勾选，观众屏同步变化且不翻页
- [ ] 普通页不点「交互」时，点预览仍然是翻页

- [ ] 整包离线可用：不引用 CDN 字体/脚本（内网演示常常没有外网）
- [ ] 深浅对比足够：投影仪普遍偏灰，正文颜色与背景对比度 ≥ 7:1

## 结束页（放映结束）

- 最后一页的最后一步再触发「下一页」，**不会**再翻页，而是进入结束页：
  观众屏变成**纯黑、没有任何文字**；演讲者预览纯黑 + 左上角一行小字「演示结束 · 再按一次「下一页」退出放映」，右下按钮变成「退出放映」。
- 结束页上**任何**下一次“下一页”都会退出放映：预览单击、空格/→/PageDown、底部「下一页」按钮、页面里的 `data-pd-next` 按钮，全走同一条链路。
- 结束页按「上一页」会回到最后一页（不会退出）。
- 结束页就是黑屏 + 一行小字，没有任何额外样式（避免抢戏、也避免投影偏色）；如果你的页面有自己的结束页，把 `slides` 里最后一页留作自己的“Thanks”，它的下一步才会是这套结束页。

## 动效参考

复杂动画不需要额外依赖，直接写 CSS/Web Animations API 即可。`examples/motion-lab` 给出可对照的实现：

| 页面 | 演示的写法 |
|---|---|
| 02 循环 | `animation: ... infinite`、方向交替、`animation-delay` 错峰、`--d*` 变量统一加速 |
| 03 出现/消失 | `clip-path`、`filter: blur()`、`transform` 位移旋转、`mask-position`，整组逆序撤场靠容器 class + `transition-delay` |
| 04 元素变化 | `rotateY` 3D 翻转（`preserve-3d` + `backface-visibility`）、SVG `stroke-dasharray/offset` 描边、`requestAnimationFrame` 数字滚动、`hue-rotate` |
| 05 页面逻辑 | 页内状态机 + 方向性转场，`Deck.next()` 才交给播放器翻页 |
| 06 交互 | 滑块写 CSS 变量（`--spd`/`--amp`），开关/按钮只切 class |
| 07 编排 | `element.animate()` 时间线 + `requestAnimationFrame` 进度条，可重复运行 |

注意：动效页建议在 `deck.json` 里标 `"interactive": true`，避免点空白时被当成翻页。
