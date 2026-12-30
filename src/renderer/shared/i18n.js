/* PresenterDeck 中英文切换（主进程与渲染进程共用，零依赖）。
 * 中文是原始界面语言；切到 English 时按词库翻译 DOM、动态提示和原生对话框。
 * 只翻译 PresenterDeck 自己的界面，不进入演示页 iframe。 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.PDI18n = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const root = typeof globalThis !== 'undefined' ? globalThis : this;
  const EN = {
    "当前以管理员权限运行，资源管理器拖放可能被 Windows 拒绝": "Running as administrator. Windows may block drag and drop from File Explorer",
    "可用普通权限重新打开；也可复制文件后在这里按 Ctrl+V，或使用“选择文件夹”。": "Reopen with normal permissions, or copy files and press Ctrl+V here, or use “Choose Folder”.",
    "从剪贴板载入": "Load from clipboard",
    "松手即可载入": "Drop to load",
    "支持：.pptx/.ppt 演示文稿 · 网页演示文件夹（含 deck.json）· .pdf": "Supports .pptx/.ppt presentations · web presentation folders (with deck.json) · .pdf",
    "HTML 网页 · 双屏演示": "HTML presentations · Dual-screen",
    "正在检测显示器…": "Detecting displays…",
    "刷新屏幕": "Refresh displays",
    "交换屏幕": "Swap displays",
    "设置": "Settings",
    "当前是“复制”显示模式": "Current display mode: “Duplicate”",
    "尝试切到扩展": "Try Extended mode",
    "改回每次询问": "Ask every time",
    "这次算了": "Not now",
    "PowerPoint 没能启动": "PowerPoint could not start",
    "重新接入已打开的 PowerPoint": "Reconnect to open PowerPoint",
    "改播 PDF…": "Play PDF instead…",
    "复制诊断信息": "Copy diagnostics",
    "忽略": "Dismiss",
    "选择内容": "Choose content",
    "网页演示 · 单文件 / 旧版文件夹": "Web presentations · Single file / Legacy folder",
    "推荐直接打开导出的单文件 HTML；也兼容 deck.json 文件夹、PDF": "Open an exported single-file HTML (recommended); deck.json folders and PDFs are also supported",
    "未选择网页演示": "No web presentation selected",
    "清空网页演示": "Clear web presentation",
    "清除": "Clear",
    "选择单文件…": "Choose single file…",
    "旧版文件夹…": "Legacy folder…",
    "PDF 兼容播放…": "Play PDF (compatible)…",
    "在资源管理器复制文件夹后点这里": "Copy a folder in File Explorer, then click here",
    "粘贴载入": "Paste & load",
    "PPT 接口（实验功能）": "PowerPoint integration (experimental)",
    "PowerPoint / WPS 演示文稿": "PowerPoint / WPS presentations",
    "PowerPoint / WPS 演示文稿": "PowerPoint / WPS presentations",
    "用 Office 真放映，保留动画与切换效果": "Use native Office slideshow to keep animations and transitions",
    "未选择文件": "No file selected",
    "清空 PPT 文件": "Clear PowerPoint file",
    "选择文件…": "Choose file…",
    "在资源管理器复制文件后点这里": "Copy a file in File Explorer, then click here",
    "屏幕分配": "Screen assignment",
    "观众屏（全屏播放）": "Audience screen (fullscreen)",
    "演讲者屏": "Presenter screen",
    "开始演示": "Start presentation",
    "开始放映": "Start show",
    "编辑 HTML 演示": "Edit HTML presentation",
    "结束放映": "End show",
    "演示进行中": "Presentation in progress",
    "上一页": "Previous",
    "下一页": "Next",
    "演讲者视图": "Presenter view",
    "黑屏": "Black screen",
    "画笔": "Pen",
    "播放中：→ / 空格 下一页，← 上一页。E 画笔，L 激光，B 黑屏，Esc 结束。": "During the show: → / Space next, ← previous. E pen, L laser, B black screen, Esc end.",
    "关闭": "Close",
    "单屏时也显示演讲者窗口（悬浮）": "Also show presenter window on a single screen (floating)",
    "交互时只在观众屏执行（演讲者预览保持不变）": "Run interaction only on audience screen (presenter preview stays unchanged)",
    "镜像显示时": "In mirror mode",
    "每次询问，可临时切扩展": "Ask each time; may switch temporarily to Extended",
    "自动临时切扩展": "Automatically switch temporarily to Extended",
    "保持镜像，只用一块屏": "Stay mirrored; use one screen only",
    "PPT 接口设置": "PowerPoint integration settings",
    "PPT 引擎": "PowerPoint engine",
    "自动（优先 PowerPoint，其次 WPS）": "Auto (PowerPoint first, then WPS)",
    "只用 PowerPoint": "PowerPoint only",
    "只用 WPS": "WPS only",
    "启用 PPT 真放映（实验：要拉起 PowerPoint，启动较慢）": "Enable native PowerPoint slideshow (experimental: launches PowerPoint, starts slowly)",
    "演示结束恢复原来的显示模式": "Restore original display mode when presentation ends",
    "演讲者视图备注字号": "Presenter notes font size",
    "镜像模式说明：Windows 在“复制”模式下只有一个虚拟桌面，程序无法把两个窗口分别放到两块物理屏上，因此需要临时切换成“扩展”。": "Mirror mode: Windows “Duplicate” mode provides only one virtual desktop, so PresenterDeck cannot place two windows on two separate physical screens. Switch temporarily to “Extend”.",
    "PresenterDeck — 演讲者视图": "PresenterDeck — Presenter View",
    "已用时": "Elapsed",
    "现在": "Now",
    "页码": "Slide",
    "暂停计时": "Pause timer",
    "当前页": "Current slide",
    "演示结束 · 再按一次「下一页」退出放映": "End of presentation · Press “Next” again to exit",
    "等待演示开始…": "Waiting for the presentation to start…",
    "激光": "Laser",
    "在预览里直接点页面组件/交互画布；点空白处仍然翻页": "Click page controls or the interactive canvas in the preview; click blank space to advance",
    "交互": "Interact",
    "点一次开启，再点一次关闭；开“交互”后预览里可以直接点按钮": "Click once to turn on, again to turn off. With “Interact” on, click buttons directly in the preview",
    "备注": "Notes",
    "缩略图": "Slides",
    "◀ 上一页": "◀ Previous",
    "下一页 ▶": "Next ▶",
    "把焦点交给观众窗口，便于现场操作交互页": "Give focus to the audience window to operate interactive slides live",
    "聚焦观众屏": "Focus audience screen",
    "结束演示": "End presentation",
    "HTML 演示编辑器": "HTML Presentation Editor",
    "正在加载…": "Loading…",
    "撤销": "Undo",
    "重做": "Redo",
    "保存当前修改，并导出为一个单 HTML 文件": "Save changes and export as a standalone single HTML file",
    "打包为单 HTML…": "Bundle as single HTML…",
    "保存 Ctrl+S": "Save Ctrl+S",
    "展示页预演": "Audience preview",
    "演讲者视图预演": "Presenter preview",
    "双窗口预演": "Dual-window preview",
    "预演使用未保存草稿，不切换显示模式": "Preview uses the unsaved draft and does not switch display modes",
    "载入磁盘新版": "Load latest from disk",
    "页面列表": "Slide list",
    "选取元素": "Select elements",
    "上一步": "Previous step",
    "下一步": "Next step",
    "重播本页": "Replay slide",
    "编辑画布": "Editing canvas",
    "点击页面文字或元素，在右侧修改。关闭“选取元素”可测试页面交互。标准分步在编辑状态全部显示。“重播本页”会重置分步，并按本页「页面切换效果」预演切换（硬切换时直接刷新）。": "Click text or an element on the slide to edit it on the right. Turn off “Select elements” to test page interactions. All normal steps are shown while editing. “Replay slide” resets the steps and previews this slide’s transition (a hard cut reloads immediately).",
    "页面切换效果": "Slide transition",
    "切换效果": "Transition",
    "无（硬切换）": "None (hard cut)",
    "淡入淡出 · fade": "Fade · fade",
    "推入 · 新页从右进 slide-left": "Push · new slide enters from right, slide-left",
    "推入 · 新页从左进 slide-right": "Push · new slide enters from left, slide-right",
    "推入 · 新页从下进 slide-up": "Push · new slide enters from bottom, slide-up",
    "推入 · 新页从上进 slide-down": "Push · new slide enters from top, slide-down",
    "覆盖滑入 · cover": "Cover · cover",
    "缩放淡入 · zoom": "Zoom & fade · zoom",
    "3D 翻转 · flip": "3D flip · flip",
    "模糊溶解 · blur": "Blur dissolve · blur",
    "时长（秒）": "Duration (s)",
    "延迟（秒）": "Delay (s)",
    "节奏": "Easing",
    "平滑": "Smooth",
    "柔和收尾": "Soft landing",
    "轻快回弹": "Snappy bounce",
    "匀速": "Linear",
    "应用页面切换": "Apply transition",
    "作用于进入本页的切换（后退时反向播放）；点“展示页预演”翻页即可看效果。页内分步仍用元素动效。": "Applies when entering this slide (reversed when going back). Click “Audience preview” and change slides to see it. Steps within a slide still use element animations.",
    "演讲备注": "Speaker notes",
    "本页演讲备注": "Speaker notes for this slide",
    "应用备注": "Apply notes",
    "选择页面元素": "Select a slide element",
    "文字片段": "Text fragment",
    "应用文字": "Apply text",
    "标准动效": "Standard animation",
    "设置后接管所选元素的入场动画；自定义复杂动效建议保持原状。含 data-keep 的元素只开放文字和显式参数。": "Once set, this controls the selected element’s entrance animation. Keep custom complex animations as they are. Elements with data-keep expose only text and explicit parameters.",
    "出现步骤（0 为进入本页）": "Appearance step (0 = on slide entry)",
    "效果": "Effect",
    "保留原动效 / 无标准效果": "Keep original animation / No standard effect",
    "淡入": "Fade in",
    "从左滑入": "Slide in from left",
    "从下滑入": "Slide in from bottom",
    "缩放进入": "Zoom in",
    "应用动效": "Apply animation",
    "页面开放的参数": "Parameters exposed by this slide",
    "PresenterDeck — 观众屏": "PresenterDeck — Audience Screen",
    "PresenterDeck Overlay": "PresenterDeck Overlay",
    "请先结束放映，再编辑演示文件": "End the show before editing presentation files",
    "正在准备…": "Preparing…",
    "复制模式 · 1 块屏": "Duplicate · 1 screen",
    "1 块屏 · 另一块未扩展": "1 screen · Other display not extended",
    "1 块屏 · 单屏放映": "1 screen · Single-screen show",
    "· 主屏": "· Primary",
    "主屏": "Primary",
    "副屏": "Secondary",
    "· 投屏器": "· Cast display",
    "不显示演讲者视图": "No presenter view",
    "（单屏：不显示）": "(Single screen: off)",
    "只有一个桌面，无法交换；请先把两块屏设为“扩展”": "Only one desktop is available, so screens cannot be swapped. Set the two displays to “Extend” first",
    "播放中把观众屏和演讲者屏对调": "Swap audience and presenter screens during the show",
    "（未选择）": "(Not selected)",
    "副屏/投影": "Secondary/Projector",
    "当前屏": "Current screen",
    "当前是 Windows 的“复制（镜像）”模式：两块物理屏共用一个桌面，只能单屏放映。": "Windows is in “Duplicate (mirror)” mode: both physical screens share one desktop, so only single-screen presenting is possible.",
    "开始演示时会问你要不要临时切成“扩展”（结束自动恢复）；不切就只在当前屏全屏，需要演讲者视图请勾选设置里的“单屏时也显示演讲者窗口”。": "When starting, you will be asked whether to switch temporarily to “Extend” (restored automatically at the end). If you stay, the show runs fullscreen on the current screen only; to see presenter view, enable “Also show presenter window on a single screen” in Settings.",
    "当前只有一块可用屏幕：只做全屏放映。需要演讲者视图时，请在设置里勾选“单屏时也显示演讲者窗口”。": "Only one screen is available, so only fullscreen presenting is possible. To see presenter view, enable “Also show presenter window on a single screen” in Settings.",
    "正在切换显示模式…": "Switching display mode…",
    "屏幕会闪一下，请稍等": "The screen will flash briefly. Please wait.",
    "当前只有一块桌面": "Only one desktop is available",
    "大屏和平板是同一画面，演讲者视图出不来。点“尝试切到扩展”，或在接收端/按 Win+P 切扩展。": "The large screen and tablet show the same picture, so presenter view cannot appear. Click “Try Extended mode”, or switch to Extend on the receiver / press Win+P.",
    "另一块屏没加入扩展桌面，观众画面和演讲者视图只能二选一。": "The other display is not part of the extended desktop. The audience view and presenter view can only be shown one at a time.",
    "PowerPoint 被弹窗挡住了": "PowerPoint is blocked by a dialog",
    "对话框": "Dialog",
    "PPT 放映中 ·": "PowerPoint show ·",
    "网页演示 ·": "Web presentation ·",
    "· 步骤": "· Step",
    "（这一页没有备注）": "(No notes for this slide)",
    "单文件网页演示": "Standalone web presentation",
    "网页演示": "Web presentation",
    "已载入": "Loaded",
    "— 点“开始放映”": "— Click “Start show”",
    "无法打开：": "Cannot open: ",
    "读取状态失败：": "Failed to read status: ",
    "已刷新屏幕信息": "Display information refreshed",
    "正在接入…": "Connecting…",
    "接入失败：": "Connection failed: ",
    "未知错误": "Unknown error",
    "已接入 PowerPoint，正在开始放映": "Connected to PowerPoint. Starting the show…",
    "诊断信息已复制到剪贴板，直接粘贴给我即可": "Diagnostics copied to the clipboard. Paste them here.",
    "已写入": "Saved to",
    "，把它发我即可": ". Send it to me for diagnosis.",
    "生成诊断信息失败：": "Could not generate diagnostics: ",
    "只有两块屏时才能交换": "Screens can only be swapped when two displays are available",
    "已交换观众屏与演讲者屏": "Audience and presenter screens swapped",
    "剪贴板里没有文件：先在资源管理器里复制文件/文件夹": "Nothing to paste: copy a file or folder in File Explorer first",
    "没有识别到文件路径": "No file path detected",
    "拖进来的内容没有可用的本地路径（可能来自聊天窗口），请从资源管理器拖入文件或文件夹": "The dropped item has no usable local path (it may come from a chat window). Drag a file or folder from File Explorer.",
    "正在启动 PowerPoint…": "Starting PowerPoint…",
    "正在准备网页…": "Preparing web presentation…",
    "演示已开始": "Presentation started",
    "PPT 真放映已暂停（实验功能，拉起 PowerPoint 很慢）。可在设置里勾选「启用 PPT 真放映」，或把 PPT 导出成 PDF 后用「播放 PDF…」。": "Native PowerPoint playback is paused (experimental; launching PowerPoint is slow). Enable “Enable native PowerPoint slideshow” in Settings, or export the PPT to PDF and use “Play PDF”.",
    "启动失败：": "Failed to start: ",
    "已切到扩展显示": "Switched to Extended display",
    "请按 Win+P 选择扩展": "Press Win+P and choose Extend",
    "已改回“每次询问”": "Reset to “Ask every time”",
    "交互模式：预览里可直接点按钮/标签页/画布，点空白处翻页": "Interaction mode: click buttons/tabs/canvas directly in the preview; click blank space to advance",
    "演示尚未开始": "Presentation has not started",
    "退出放映": "Exit show",
    "· 可交互": "· Interactive",
    "· 强调页": "· Featured slide",
    "只有一块屏，没有可交换的屏幕": "Only one screen is available; there is nothing to swap",
    "交换观众屏和演讲者屏": "Swap audience and presenter screens",
    "第": "Slide",
    "页": "",
    "继续计时": "Resume timer",
    "切换效果预演失败：": "Transition preview failed: ",
    "页面加载超时，已取消切换效果预演": "Slide load timed out. Transition preview cancelled.",
    "· 编辑": "· Edit",
    "· 编辑器": "· Editor",
    "已是单 HTML": "Already single HTML",
    "当前演示已经是单 HTML；修改后按保存即可写回原文件": "This presentation is already a standalone HTML file. After editing, Save writes back to the original file",
    "保存当前修改，并导出为一个可独立分发的单 HTML 文件": "Save current changes and export as one standalone HTML file",
    "有未保存修改": "Unsaved changes",
    "所有修改已保存": "All changes saved",
    "所选元素：": "Selected element: ",
    "此元素未开放参数；原有复杂动画保持原样。": "This element exposes no parameters; its complex original animation is kept as is.",
    "应用参数": "Apply parameters",
    "页面加载失败：": "Could not load slide: ",
    "备注尚未应用；保存或预演时会自动应用": "Notes not applied yet; they will be applied automatically when saving or previewing",
    "页面切换已应用（未保存）；点“展示页预演”翻页查看效果": "Transition applied (unsaved). Change slides in “Audience preview” to see the effect",
    "将放弃当前未保存的修改，载入磁盘上的新版。继续？": "Discard the current unsaved changes and load the new version from disk?",
    "已载入磁盘新版": "Latest version loaded from disk",
    "已保存到单文件：": "Saved to standalone HTML: ",
    "已保存；原文件备份：": "Saved. Backup of original: ",
    "单屏放映工具": "Single-screen presentation tools",
    "界面语言": "Interface language",
    "退出工具（右键或 Esc）": "Exit tools (right-click or Esc)",
    "↖ 指针": "↖ Pointer",
    "画笔（E）": "Pen (E)",
    "✎ 画笔": "✎ Pen",
    "激光笔（L）": "Laser pointer (L)",
    "● 激光笔": "● Laser pointer",
    "清除本页笔迹": "Clear ink on this slide",
    "清除笔迹": "Clear ink",
    "显示器": "Display",
    "（主）": " (Primary)",
    "PPT_LIVE_DISABLED: PPT 接口未启用，请使用 HTML 或 PDF。": "PPT_LIVE_DISABLED: PowerPoint integration is disabled. Use HTML or PDF instead.",
    "正在切换到「扩展」…": "Switching to “Extend”…",
    "显示代理响应超时": "Display broker response timed out",
    "显示代理返回了无效响应": "Display broker returned an invalid response",
    "无法连接显示代理：": "Cannot connect to display broker: ",
    "显示代理提前断开连接": "Display broker disconnected unexpectedly",
    "临时切换到扩展显示？": "Switch temporarily to extended display?",
    "演示结束后尝试恢复原模式。": "The original mode will be restored when the presentation ends.",
    "切到扩展": "Switch to Extend",
    "保持当前模式": "Keep current mode",
    "未能确认当前显示拓扑，请按 Win+P 选择扩展。": "Could not confirm the current display topology. Press Win+P and choose Extend.",
    "演示格式已变化": "Presentation format changed",
    "导出 PDF 用于兼容模式播放": "Export PDF for compatible playback",
    "请先打开演示文稿": "Open a presentation first",
    "恢复显示模式失败：": "Could not restore display mode: ",
    "选择演示文稿": "Choose presentation",
    "选择网页演示文件夹": "Choose web presentation folder",
    "选择单文件 HTML 演示": "Choose standalone HTML presentation",
    "PresenterDeck 单文件演示": "PresenterDeck standalone presentation",
    "不支持的文件类型：": "Unsupported file type: ",
    "未知": "Unknown",
    "选择 PDF 演示文件": "Choose PDF presentation",
    "没有可接入的 PowerPoint 文件": "No PowerPoint presentation available to connect",
    "请关掉多余的 PowerPoint 窗口后重试": "Close extra PowerPoint windows and try again",
    "没检测到正在运行的 PowerPoint，请先打开文件后再点接入": "No running PowerPoint was detected. Open the file in PowerPoint first, then click Reconnect",
    "PowerPoint 没有在 25 秒内响应（可能还被弹窗挡着）": "PowerPoint did not respond within 25 seconds (it may be blocked by a dialog)",
    "只有一块屏": "Only one screen",
    "单屏模式下没有两块屏可交换。": "There are not two screens to swap in single-screen mode.",
    "接上第二块显示器后点“刷新屏幕”，再使用“交换屏幕”。": "Connect a second display, click “Refresh displays”, then use “Swap displays”.",
    "没有解析出任何页面": "No slides could be parsed",
    "当前演示已经是单 HTML；修改后请直接保存，软件会写回原文件。": "This presentation is already a standalone HTML file. After editing, Save writes back to the original file.",
    "编辑器窗口不可用。": "The editor window is unavailable.",
    "打包为单 HTML": "Bundle as single HTML",
    "PresenterDeck 单 HTML 网页演示": "PresenterDeck standalone HTML web presentation",
    "未知预览类型": "Unknown preview type",
    "还有未保存的修改": "You have unsaved changes",
    "继续编辑": "Keep editing",
    "放弃修改并关闭": "Discard changes and close",
    "已载入磁盘上的最新版本（草稿修改已丢弃）·": "Latest version loaded from disk (draft changes discarded) ·",
    "外部资源已更新，预览已刷新（草稿未受影响）·": "External resources updated; preview refreshed (draft unaffected) ·",
    "检测到磁盘上有新版本，但当前有未保存修改；自动更新已暂停。请先保存后重新打开编辑器，或点“载入磁盘新版”放弃草稿。·": "A new version is on disk, but you have unsaved changes; auto-update is paused. Save and reopen the editor, or click “Load latest from disk” to discard the draft. ·",
    "已自动载入外部修改 ·": "External changes loaded automatically ·",
    "外部修改暂时无法载入（可能还在写入中）：": "External changes cannot be loaded yet (the file may still be being written): ",
    "单文件暂时无法解析（可能正在写入）：": "The standalone file cannot be parsed yet (it may still be being written): ",
    "编辑会话已关闭": "Editing session closed",
    "演示": "presentation",
    "请选择单 HTML 的保存位置。": "Choose where to save the standalone HTML.",
    "请选择演示文件夹以外的位置保存单 HTML，避免把导出文件混入源稿。": "Save the standalone HTML outside the presentation folder so the export is not mixed into the source files.",
    "页面路径超出演示目录": "Slide path is outside the presentation directory",
    "编辑器目前支持含 deck.json 的 HTML 演示文件夹": "The editor currently supports HTML presentation folders with deck.json",
    "编辑器仅支持 HTML 页面": "The editor supports HTML slides only",
    "页码无效": "Invalid slide number",
    "页面切换": "Slide transition",
    "该演示不支持页面切换": "This presentation does not support slide transitions",
    "元素已变化，请重新选择": "The element has changed. Select it again.",
    "请选择含普通文字的元素": "Select an element containing plain text",
    "动效参数无效": "Invalid animation parameters",
    "此元素使用自定义 data-keep 动效，请保留原实现": "This element uses a custom data-keep animation; keep the original implementation",
    "只允许修改页面明确开放的数值 CSS 参数": "Only numeric CSS parameters explicitly exposed by the slide may be changed",
    "未知编辑操作": "Unknown edit operation",
    "文件已被其他程序修改，请保留草稿并重新打开编辑器：": "The file was modified by another program. Keep your draft and reopen the editor: ",
    "显示代理未启动，请通过 PresenterDeck 启动器打开程序。": "The display broker is not running. Start PresenterDeck through its launcher.",
    "Windows 未确认目标显示拓扑，请按 Win+P 手动选择。": "Windows did not confirm the target display topology. Press Win+P to choose manually.",
    "显示模式正在切换，请稍候。": "Display mode is switching. Please wait.",
    "无（硬切）": "None (hard cut)",
    "淡入淡出": "Fade",
    "向左推入（新页从右侧进入）": "Push left (new slide enters from right)",
    "向右推入（新页从左侧进入）": "Push right (new slide enters from left)",
    "向上推入（新页从下方进入）": "Push up (new slide enters from below)",
    "向下推入（新页从上方进入）": "Push down (new slide enters from above)",
    "缩放淡入": "Zoom & fade",
    "3D 翻页": "3D flip",
    "覆盖滑入": "Cover in",
    "模糊溶解": "Blur dissolve",
    "PresenterDeck 单文件预览 · 离线可播": "PresenterDeck standalone preview · Works offline",
    "⛶ 全屏": "⛶ Fullscreen",
    "放映结束": "End of show",
    "已到最后一页 · 按 ← 返回，或重新播放": "You are on the last slide · Press ← to go back, or replay",
    "重新播放": "Replay",
    "正在解包资源…": "Unpacking resources…",
    "← → / 空格 翻页 · F 全屏 · B 黑屏 · Home / End 首尾页": "← → / Space next · F fullscreen · B black screen · Home / End first / last",
    "上一页（← / PageUp）": "Previous (← / PageUp)",
    "下一页（→ / 空格 / PageDown）": "Next (→ / Space / PageDown)",
    "全屏（F）": "Fullscreen (F)",
    "PDF 演示文件": "PDF presentations",
    "翻页": "Page navigation",
    "下一页（→ / PageDown）": "Next (→ / PageDown)",
    "页面总览": "Slide overview",
    "向左浏览页面": "Scroll pages left",
    "向右浏览页面": "Scroll pages right",
    "所有页面，点击缩略图可直接跳转": "All slides — click a thumbnail to jump directly"
  };
  const EN_HTML = {
    transitionDocs: "You can also edit directly in the presentation root: <code>transition</code> in <code>deck.json</code> (global default) or <code>slides[].transition</code> (per-slide override). Available: <code>none / fade / slide-left / slide-right / slide-up / slide-down / cover / zoom / flip / blur</code>. Duration: 0.1–3 s. <code>easing</code> accepts ease-out and other timing functions or <code>cubic-bezier(...)</code>."
  };
  function tr(input) {
    let s = String(input == null ? '' : input).replace(/\s+/g, ' ').trim();
    if (!s || !/[\u3400-\u9fff]/.test(s)) return s;
    if (Object.prototype.hasOwnProperty.call(EN, s)) return EN[s];
    let m;
    if ((m = s.match(/^(\d+) 块屏 · 扩展显示$/))) return m[1] + ' screens · Extended';
    if ((m = s.match(/^(主屏|副屏) (\d+×\d+)( · 投屏器)?$/))) return (m[1] === '主屏' ? 'Primary ' : 'Secondary ') + m[2] + (m[3] ? ' · Cast display' : '');
    if ((m = s.match(/^(.+?) · (主屏|副屏)( @-?\d+,-?\d+)?$/))) return m[1] + ' · ' + (m[2] === '主屏' ? 'Primary' : 'Secondary') + (m[3] || '');
    if ((m = s.match(/^· (主屏|副屏)( @-?\d+,-?\d+)?$/))) return '· ' + (m[1] === '主屏' ? 'Primary' : 'Secondary') + (m[2] || '');
    if ((m = s.match(/^观众屏：(.*?)；演讲者屏：(.*?)。播放中可以用“交换屏幕”对调（像 PPT 的交换显示器）。$/)))
      return 'Audience: ' + tr(m[1]) + '; Presenter: ' + tr(m[2]) + '. Use “Swap displays” during the show to switch them (like PowerPoint’s Swap Displays).';
    if (/^当前是 Windows 的“复制（镜像）”模式/.test(s))
      return EN['当前是 Windows 的“复制（镜像）”模式：两块物理屏共用一个桌面，只能单屏放映。'] + ' ' + EN['开始演示时会问你要不要临时切成“扩展”（结束自动恢复）；不切就只在当前屏全屏，需要演讲者视图请勾选设置里的“单屏时也显示演讲者窗口”。'];
    if ((m = s.match(/^当前是“仅电脑屏幕 \/ 仅第二屏幕”模式（正在输出到(.*?)）：另一个屏没有加入扩展桌面，只能单屏放映。开始演示时会问你要不要临时切成“扩展”；不切就只在当前屏全屏。$/)))
      return 'Windows is in “PC screen only / Second screen only” mode (currently outputting to ' + tr(m[1]) + '). The other display is not part of the extended desktop, so only single-screen presenting is possible. When starting, you will be asked whether to switch temporarily to “Extend”; if not, the show is fullscreen on the current screen only.';
    if ((m = s.match(/^(.*?) 屏幕会闪一下，请稍等$/))) return tr(m[1]) + ' ' + EN['屏幕会闪一下，请稍等'];
    if ((m = s.match(/^(.+?) · 在 PowerPoint 里关掉对话框、把文件打开着，再点“重新接入”；动画与切换效果都会保留。$/)))
      return tr(m[1]) + ' · Close dialogs in PowerPoint and keep the file open, then click “Reconnect”. Animations and transitions will be preserved.';
    if ((m = s.match(/^(\d+) \/ (\d+) · 步骤 (\d+)$/))) return m[1] + ' / ' + m[2] + ' · Step ' + m[3];
    if ((m = s.match(/^已载入(.+?)：([\s\S]*) — 点“开始放映”$/))) return 'Loaded ' + trLabel(m[1]) + ': ' + m[2] + ' — Click “Start show”';
    if ((m = s.match(/^无法打开：([\s\S]+)$/))) return 'Cannot open: ' + tr(m[1]);
    if ((m = s.match(/^读取状态失败：([\s\S]+)$/))) return 'Failed to read status: ' + tr(m[1]);
    if ((m = s.match(/^接入失败：([\s\S]+)$/))) return 'Connection failed: ' + tr(m[1]);
    if ((m = s.match(/^生成诊断信息失败：([\s\S]+)$/))) return 'Could not generate diagnostics: ' + tr(m[1]);
    if ((m = s.match(/^启动失败：([\s\S]+)$/))) return 'Failed to start: ' + tr(m[1]);
    if ((m = s.match(/^已写入 ([\s\S]+?)，把它发我即可$/))) return 'Saved to ' + m[1] + '. Send it to me for diagnosis.';
    if ((m = s.match(/^无法连接显示代理：([\s\S]+)$/))) return 'Cannot connect to display broker: ' + m[1];
    if ((m = s.match(/^恢复显示模式失败：([\s\S]+)$/))) return 'Could not restore display mode: ' + m[1];
    if ((m = s.match(/^不支持的文件类型：([\s\S]+)$/))) return 'Unsupported file type: ' + m[1];
    if ((m = s.match(/^PDF 不存在:\s*(.*)$/))) return 'PDF not found: ' + m[1];
    if ((m = s.match(/^PPT_LIVE_DISABLED: ([^\n]*)$/))) return 'PPT_LIVE_DISABLED: PowerPoint integration is disabled. Use HTML or PDF instead.';
    if ((m = s.match(/^页内步骤 (\d+) \/ (\d+)$/))) return 'Step ' + m[1] + ' / ' + m[2];
    if ((m = s.match(/^第 (\d+) 页$/))) return 'Slide ' + m[1];
    if ((m = s.match(/^跳到第 (\d+) 页$/))) return 'Jump to slide ' + m[1];
    if ((m = s.match(/^第 (\d+) 页，点击跳转$/))) return 'Slide ' + m[1] + ' — click to jump';
    if ((m = s.match(/^预演步骤 (\d+) \/ (\d+)$/))) return 'Rehearsal step ' + m[1] + ' / ' + m[2];
    if ((m = s.match(/^已预演页面切换：(.*?) · ([\d.]+)s(；有未保存修改)?$/))) return 'Transition previewed: ' + tr(m[1]) + ' · ' + m[2] + 's' + (m[3] ? ' (unsaved changes)' : '');
    if ((m = s.match(/^(\* )?(.*) · 编辑器$/))) return (m[1] || '') + m[2] + ' · Editor';
    if ((m = s.match(/^(.*) · 编辑$/))) return m[1] + ' · Edit';
    if ((m = s.match(/^已保存到单文件：([\s\S]+?)(（(\d+) 页，([\d.]+) MB）)$/))) return 'Saved to standalone HTML: ' + m[1] + ' (' + m[3] + ' slides, ' + m[4] + ' MB)';
    if ((m = s.match(/^已保存；原文件备份：([\s\S]+)$/))) return 'Saved. Backup of original: ' + m[1];
    if ((m = s.match(/^单 HTML 已生成：([\s\S]+?)。但有 (\d+) 项本地引用未找到、未内嵌：([\s\S]+)$/))) return 'Standalone HTML created: ' + m[1] + '. However, ' + m[2] + ' local reference(s) were not found or embedded: ' + m[3].split('；').join('; ');
    if ((m = s.match(/^已打包为单 HTML；有 (\d+) 项引用未找到，请检查提示$/))) return 'Bundled as standalone HTML; ' + m[1] + ' reference(s) not found. Check the notice.';
    if ((m = s.match(/^已保存源稿并打包为单 HTML：([\s\S]+?)（(\d+) 页，(\d+) 个文件，([\d.]+) MB）$/))) return 'Saved source and bundled as standalone HTML: ' + m[1] + ' (' + m[2] + ' slides, ' + m[3] + ' files, ' + m[4] + ' MB)';
    if ((m = s.match(/^已载入磁盘上的最新版本（草稿修改已丢弃）· (.*)$/))) return 'Latest version loaded from disk (draft changes discarded) · ' + m[1];
    if ((m = s.match(/^外部资源已更新，预览已刷新（草稿未受影响）· (.*)$/))) return 'External resources updated; preview refreshed (draft unaffected) · ' + m[1];
    if ((m = s.match(/^检测到磁盘上有新版本，但当前有未保存修改；自动更新已暂停。请先保存后重新打开编辑器，或点“载入磁盘新版”放弃草稿。· (.*)$/))) return 'A new version is on disk, but you have unsaved changes; auto-update is paused. Save and reopen the editor, or click “Load latest from disk” to discard the draft. · ' + m[1];
    if ((m = s.match(/^已自动载入外部修改 · (.*)$/))) return 'External changes loaded automatically · ' + m[1];
    if ((m = s.match(/^外部修改暂时无法载入（可能还在写入中）：([\s\S]+)$/))) return 'External changes cannot be loaded yet (the file may still be being written): ' + tr(m[1]);
    if ((m = s.match(/^单文件暂时无法解析（可能正在写入）：([\s\S]+)$/))) return 'The standalone file cannot be parsed yet (it may still be being written): ' + tr(m[1]);
    if ((m = s.match(/^显示器 (\d+)（主）$/))) return 'Display ' + m[1] + ' (Primary)';
    if ((m = s.match(/^显示器 (\d+)$/))) return 'Display ' + m[1];
    return s;
  }
  function trLabel(label) {
    if (label === 'PPT') return 'PPT';
    if (label === '单文件网页演示') return 'Standalone web presentation';
    if (label === '网页演示') return 'Web presentation';
    let m;
    if ((m = label.match(/^(单文件网页演示|网页演示)（(\d+) 页）$/))) return (m[1] === '单文件网页演示' ? 'Standalone web presentation' : 'Web presentation') + ' (' + m[2] + ' slides)';
    return tr(label);
  }
  function hasCjk(s) { return /[\u3400-\u9fff]/.test(s); }
  function translateCore(s) { return hasCjk(s) ? tr(s) : s; }
  let lang = 'zh';
  let started = false;
  let observer = null;
  const textState = new WeakMap();
  const attrState = new WeakMap();
  const blockState = new WeakMap();
  const ATTRS = ['title', 'placeholder', 'aria-label', 'alt'];
  const SKIP = 'script,style,noscript,.lang-switch,[data-i18n-skip]';
  function renderText(node) {
    if (!node || node.nodeType !== 3) return;
    const parent = node.parentElement;
    if (!parent || parent.closest(SKIP) || parent.closest('[data-i18n-block]')) return;
    const cur = node.nodeValue == null ? '' : node.nodeValue;
    let rec = textState.get(node);
    if (!rec || cur !== rec.out) rec = { src: cur, out: cur };
    const match = cur.match(/^(\s*)([\s\S]*?)(\s*)$/);
    const core = match[2].replace(/\s+/g, ' ');
    const outCore = lang === 'en' ? translateCore(core) : rec.src.trim();
    const out = outCore === core && lang === 'zh' ? cur : match[1] + (lang === 'en' && outCore === core ? core : outCore) + match[3];
    rec.out = out;
    textState.set(node, rec);
    if (cur !== out) node.nodeValue = out;
  }
  function renderAttr(el, name) {
    if (!el || el.nodeType !== 1 || el.closest(SKIP)) return;
    const cur = el.getAttribute(name);
    if (cur == null) return;
    let map = attrState.get(el);
    if (!map) { map = {}; attrState.set(el, map); }
    let rec = map[name];
    if (!rec || cur !== rec.out) rec = { src: cur, out: cur };
    const out = lang === 'en' ? translateCore(cur.replace(/\s+/g, ' ').trim()) : rec.src;
    rec.out = out;
    map[name] = rec;
    if (cur !== out) el.setAttribute(name, out);
  }
  function renderAttrs(el) {
    if (!el || el.nodeType !== 1) return;
    for (const name of ATTRS) if (el.hasAttribute(name)) renderAttr(el, name);
    if (el.querySelectorAll) el.querySelectorAll('[title],[placeholder],[aria-label],[alt]').forEach((x) => { for (const name of ATTRS) if (x.hasAttribute(name)) renderAttr(x, name); });
  }
  function renderBlock(el) {
    const key = el.getAttribute('data-i18n-block');
    if (!key) return;
    const cur = el.innerHTML;
    let rec = blockState.get(el);
    if (!rec || cur !== rec.out) rec = { src: cur, out: cur };
    const out = lang === 'en' && EN_HTML[key] ? EN_HTML[key] : rec.src;
    rec.out = out;
    blockState.set(el, rec);
    if (cur !== out) el.innerHTML = out;
  }
  function walk(node) {
    if (!node) return;
    if (node.nodeType === 3) { renderText(node); return; }
    if (node.nodeType !== 1) return;
    if (node.matches && node.matches(SKIP)) return;
    if (node.hasAttribute('data-i18n-block')) { renderBlock(node); return; }
    renderAttrs(node);
    for (const child of node.childNodes) walk(child);
  }
  let titleState = null;
  function renderTitle() {
    const cur = document.title || '';
    if (!titleState || cur !== titleState.out) titleState = { src: cur, out: cur };
    let out = titleState.src;
    if (lang === 'en') {
      const m = cur.match(/^(\* )?(.+) · 编辑器$/);
      out = m ? (m[1] || '') + m[2] + ' · Editor' : translateCore(cur);
    }
    titleState.out = out;
    if (document.title !== out) document.title = out;
  }
  function updateToggle() {
    renderTitle();
    document.documentElement.lang = lang === 'en' ? 'en' : 'zh-CN';
    document.querySelectorAll('.lang-switch').forEach((group) => {
      group.setAttribute('aria-label', lang === 'en' ? 'Interface language' : '界面语言');
    });
    document.querySelectorAll('.lang-switch [data-lang]').forEach((b) => {
      const on = b.getAttribute('data-lang') === lang;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }
  function apply() {
    if (typeof document === 'undefined' || !document.documentElement) return;
    document.documentElement.lang = lang === 'en' ? 'en' : 'zh-CN';
    walk(document.documentElement);
    updateToggle();
  }
  function setLanguage(next, notify) {
    const value = next === 'en' ? 'en' : 'zh';
    const changed = value !== lang;
    lang = value;
    try { localStorage.setItem('pd.language', value); } catch (e) { }
    apply();
    if (notify) {
      if (root.pd && typeof root.pd.setLanguage === 'function') root.pd.setLanguage(value).catch(() => {});
      if (root.editor && typeof root.editor.call === 'function') root.editor.call('setLanguage', value).catch(() => {});
    }
    if (changed) {
      try { document.dispatchEvent(new CustomEvent('pd-languagechange', { detail: { language: value } })); } catch (e) { }
    }
    return value;
  }
  function boot() {
    if (started || typeof document === 'undefined') return;
    started = true;
    try { const saved = localStorage.getItem('pd.language'); if (saved === 'en' || saved === 'zh') lang = saved; } catch (e) { }
    updateToggle();
    observe();
    apply();
    if (root.pd && typeof root.pd.onLanguage === 'function') root.pd.onLanguage((v) => { if (v === 'zh' || v === 'en') setLanguage(v, false); });
    if (root.pd && typeof root.pd.getLanguage === 'function') root.pd.getLanguage().then((v) => { if (v === 'zh' || v === 'en') setLanguage(v, false); }).catch(() => {});
    if (root.editor && typeof root.editor.call === 'function') root.editor.call('getLanguage').then((v) => { if (v === 'zh' || v === 'en') setLanguage(v, false); }).catch(() => {});
    if (root.editor && typeof root.editor.onLanguage === 'function') root.editor.onLanguage((v) => { if (v === 'zh' || v === 'en') setLanguage(v, false); });
    document.addEventListener('click', (e) => {
      const button = e.target && e.target.closest ? e.target.closest('.lang-switch [data-lang]') : null;
      if (!button) return;
      e.preventDefault();
      e.stopPropagation();
      setLanguage(button.getAttribute('data-lang'), true);
    }, true);
    const closeGearSettings = () => {
      document.querySelectorAll('.pd-gear-settings[open]').forEach((item) => item.removeAttribute('open'));
    };
    document.addEventListener('click', (e) => {
      const current = e.target && e.target.closest ? e.target.closest('.pd-gear-settings') : null;
      document.querySelectorAll('.pd-gear-settings[open]').forEach((item) => { if (item !== current) item.removeAttribute('open'); });
    });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeGearSettings(); });
  }
  function observe() {
    if (observer || typeof MutationObserver === 'undefined') return;
    observer = new MutationObserver((mutations) => {
      for (const m of mutations) {
        if (m.type === 'attributes') { renderAttr(m.target, m.attributeName); continue; }
        if (m.type === 'characterData') { if (m.target.parentElement && m.target.parentElement.tagName === 'TITLE') renderTitle(); else renderText(m.target); continue; }
        for (const n of m.addedNodes) walk(n);
      }
    });
    observer.observe(document.documentElement, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  }
  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true });
    else boot();
  }
  return {
    t: tr,
    translate: tr,
    getLanguage: () => lang,
    setLanguage,
    apply,
    translateTree: (el) => walk(el),
    en: EN,
  };
});
