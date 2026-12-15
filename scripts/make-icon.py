"""Draw the Branchline app icon as a multi-size Windows .ico (original artwork)."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "assets" / "plan-board.ico"
OUT.parent.mkdir(parents=True, exist_ok=True)
S = 1024

img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
px = img.load()
# Diagonal navy gradient inside a rounded square.
for y in range(S):
    for x in range(S):
        t = (x + y) / (2 * S)
        r = int(7 + 7 * t)
        g = int(23 + 16 * t)
        b = int(34 + 18 * t)
        px[x, y] = (r, g, b, 255)

mask = Image.new("L", (S, S), 0)
ImageDraw.Draw(mask).rounded_rectangle((40, 40, S - 40, S - 40), radius=210, fill=255)
img.putalpha(mask)
draw = ImageDraw.Draw(img)
draw.rounded_rectangle((42, 42, S - 42, S - 42), radius=208, outline=(45, 212, 191, 105), width=12)

# Faint circuit grid.
grid = Image.new("RGBA", (S, S), (0, 0, 0, 0))
gd = ImageDraw.Draw(grid)
for v in (200, 384, 640, 824):
    gd.line((v, 150, v, S - 150), fill=(125, 211, 252, 42), width=6)
for v in (220, 512, 804):
    gd.line((150, v, S - 150, v), fill=(125, 211, 252, 38), width=6)
img.alpha_composite(grid)

# Glowing branch lines.
glow = Image.new("RGBA", (S, S), (0, 0, 0, 0))
gl = ImageDraw.Draw(glow)
paths = [
    [(190, 512), (330, 512), (448, 512)],
    [(448, 512), (560, 512), (610, 364), (760, 364)],
    [(448, 512), (560, 512), (610, 660), (760, 660)],
    [(760, 364), (836, 364)],
    [(760, 660), (836, 660)],
]
for pts in paths:
    gl.line(pts, fill=(34, 211, 238, 255), width=42, joint="curve")
    gl.line(pts, fill=(163, 230, 53, 255), width=20, joint="curve")
glow = glow.filter(ImageFilter.GaussianBlur(26))
img.alpha_composite(glow)
line_layer = Image.new("RGBA", (S, S), (0, 0, 0, 0))
ld = ImageDraw.Draw(line_layer)
for pts in paths:
    ld.line(pts, fill=(99, 226, 245, 255), width=24, joint="curve")
    ld.line(pts, fill=(163, 230, 53, 255), width=12, joint="curve")
img.alpha_composite(line_layer)
draw = ImageDraw.Draw(img)

# Nodes: hollow circles with neon rings.
for cx, cy, color, r in [
    (190, 512, (34, 211, 238), 62),
    (448, 512, (103, 232, 249), 62),
    (836, 364, (163, 230, 53), 62),
    (836, 660, (163, 230, 53), 62),
]:
    draw.ellipse((cx - r, cy - r, cx + r, cy + r), fill=(7, 23, 34, 255), outline=color, width=26)
    draw.ellipse((cx - 16, cy - 16, cx + 16, cy + 16), fill=color)

# Small check mark bottom right.
draw.line([(708, 786), (752, 826), (836, 724)], fill=(163, 230, 53, 255), width=28, joint="curve")

img.save(OUT, format="ICO", sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])
print(OUT)
