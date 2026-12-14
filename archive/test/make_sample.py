"""Generate a small 16:9 test deck with speaker notes for the COM spike."""
import sys
from pptx import Presentation
from pptx.util import Inches, Pt
from pptx.dml.color import RGBColor

OUT = sys.argv[1] if len(sys.argv) > 1 else "sample.pptx"

prs = Presentation()
prs.slide_width = Inches(13.333)
prs.slide_height = Inches(7.5)

blank = prs.slide_layouts[6]

slides = [
    ("PresenterDeck 测试文稿", ["COM 真放映验证", "2026-12", "共 6 页"]),
    ("为什么用真放映", ["动画、字体、公式 100% 保真", "演讲者视图由我们接管", "PDF 仅用于缩略图"]),
    ("屏幕定位", ["FindWindow(screenClass)", "SetWindowPos 到目标显示器", "备份原拓扑，退出恢复"]),
    ("镜像模式", ["QueryDisplayConfig 识别复制", "确认后 SetDisplayConfig 切扩展", "失败则回退单屏"]),
    ("HTML 分页", ["deck.json 清单", "备注 / 分步 / 可交互页", "reveal.js 兼容"]),
    ("谢谢", ["按 Esc 结束放映"]),
]

notes = [
    "开场：先说明今天验证的是屏幕与 COM 控制链路。",
    "重点：只有 PowerPoint 本体才能保住“出现”动画。",
    "记得在第二块屏上验证窗口位置与 DPI 缩放。",
    "镜像模式必须弹窗确认，不能静默改系统设置。",
    "网页这一侧我们完全可控，交互页要能暂停翻页。",
    "收尾：演示退出后拓扑应恢复为复制。",
]

for idx, (title, bullets) in enumerate(slides):
    s = prs.slides.add_slide(blank)
    tb = s.shapes.add_textbox(Inches(0.9), Inches(0.7), Inches(11.5), Inches(1.2))
    tf = tb.text_frame
    tf.text = title
    tf.paragraphs[0].font.size = Pt(40)
    tf.paragraphs[0].font.bold = True
    tf.paragraphs[0].font.color.rgb = RGBColor(0x1F, 0x3A, 0x5F)

    body = s.shapes.add_textbox(Inches(1.0), Inches(2.4), Inches(11.0), Inches(3.6))
    bf = body.text_frame
    bf.word_wrap = True
    for i, b in enumerate(bullets):
        p = bf.paragraphs[0] if i == 0 else bf.add_paragraph()
        p.text = "•  " + b
        p.font.size = Pt(24)
        p.space_after = Pt(10)

    num = s.shapes.add_textbox(Inches(11.9), Inches(6.7), Inches(1.0), Inches(0.5))
    num.text_frame.text = f"{idx + 1} / {len(slides)}"
    num.text_frame.paragraphs[0].font.size = Pt(12)
    num.text_frame.paragraphs[0].font.color.rgb = RGBColor(0x88, 0x88, 0x88)

    s.notes_slide.notes_text_frame.text = notes[idx]

prs.save(OUT)
print("saved", OUT)
