"""Generate PresenterDeck's raster app icon from its console brand avatar.

Requires Pillow. Outputs a transparent master PNG and a multi-resolution
Windows ICO whose 16-48 px frames are tuned for Explorer and the taskbar.
"""

from pathlib import Path

from PIL import Image, ImageDraw, ImageFont


ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / "packaging" / "assets"
ASSETS.mkdir(parents=True, exist_ok=True)
S = 1024
R = 224


def gradient() -> Image.Image:
    image = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    pixels = image.load()
    for y in range(S):
        for x in range(S):
            t = max(0.0, min(1.0, (x * 0.38 + y * 0.62) / (S - 1)))
            pixels[x, y] = (
                round(93 + (18 - 93) * t),
                round(227 + (158 - 227) * t),
                round(216 + (158 - 216) * t),
                255,
            )
    return image


def rounded_mask() -> Image.Image:
    # Eight-times supersampling keeps the corners smooth when scaled down.
    k = 4
    mask = Image.new("L", (S * k, S * k), 0)
    ImageDraw.Draw(mask).rounded_rectangle(
        (0, 0, S * k - 1, S * k - 1), radius=R * k, fill=255
    )
    return mask.resize((S, S), Image.Resampling.LANCZOS)


def draw_letters(tile: Image.Image) -> None:
    font = ImageFont.truetype(r"C:\Windows\Fonts\seguibl.ttf", 448)
    d = ImageDraw.Draw(tile)
    # Segoe UI Black's "PD" pair is slightly narrower than the tile; centre its
    # ink bounds rather than relying on a font-specific baseline offset.
    box = d.textbbox((0, 0), "PD", font=font)
    w, h = box[2] - box[0], box[3] - box[1]
    x = (S - w) / 2 - box[0] - 2
    y = (S - h) / 2 - box[1] - 3
    d.text((x, y), "PD", font=font, fill=(8, 27, 39, 255))


master = gradient()
master.putalpha(rounded_mask())
draw_letters(master)
master.save(ASSETS / "icon.png", optimize=True)

# ICO frames are generated from the 1024 px master; Windows uses the smaller
# frames directly in the title bar, Alt-Tab, notifications, and taskbar.
sizes = [(256, 256), (128, 128), (64, 64), (48, 48), (40, 40), (32, 32), (24, 24), (20, 20), (16, 16)]
master.save(ASSETS / "icon.ico", format="ICO", sizes=sizes, bitmap_format="bmp")
print("wrote", ASSETS / "icon.png", "and", ASSETS / "icon.ico")
