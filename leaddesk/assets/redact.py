# /// script
# dependencies = ["pillow"]
# ///
"""Second privacy pass on the raw screenshots (1568-px-wide Chrome captures) -> assets/shots/*.png.
Boxes are (x0, y0, x1, y1). BLUR = heavy blur; PAINT = fill with the page colour; CROP = keep only that box."""
import pathlib

from PIL import Image, ImageFilter

A = pathlib.Path(__file__).parent
RAW, OUT = A / "raw", A / "shots"
OUT.mkdir(exist_ok=True)
SIDEBAR_USER = (6, 636, 178, 720)          # signed-in email at the bottom of the menu

SPEC = {
    "dashboard": {"paint": [(676, 0, 880, 46)], "crop": (192, 28, 1262, 766), "bg_at": (1000, 75)},
    "leads": {"blur": [(212, 298, 526, 772), SIDEBAR_USER]},
    "drawer": {"blur": [(212, 298, 526, 726), (1095, 8, 1320, 58), (1116, 426, 1516, 492),
                        (1150, 636, 1528, 668), (1150, 697, 1528, 716), SIDEBAR_USER]},
    "model": {"blur": [SIDEBAR_USER]},
    "calls": {"blur": [(212, 282, 366, 726), (440, 282, 682, 352), (440, 436, 682, 502),
                       (440, 586, 682, 652), (440, 660, 682, 726), (1062, 282, 1252, 726), SIDEBAR_USER]},
    "daily": {"blur": [SIDEBAR_USER]},
    "team": {"blur": [(224, 318, 548, 652), (6, 640, 178, 720)]},
    "wati_q0": {"blur": [(660, 410, 716, 446), (1030, 487, 1078, 509)], "crop": (646, 182, 1280, 612)},
    "wati_q1": {"blur": [(718, 316, 768, 340)], "crop": (646, 182, 1280, 612)},
    "wati_q2": {"crop": (646, 182, 1280, 612)},
}

for name, spec in SPEC.items():
    im = Image.open(RAW / f"{name}.jpg").convert("RGB")
    bg = im.getpixel(spec["bg_at"]) if "bg_at" in spec else im.getpixel((1400, 400)) if name.startswith(("dash", "leads", "calls", "daily", "team", "model", "drawer")) else (255, 255, 255)
    for box in spec.get("blur", []):
        region = im.crop(box)
        for _ in range(3):
            region = region.filter(ImageFilter.GaussianBlur(10))
        im.paste(region, box)
    for box in spec.get("paint", []):
        im.paste(bg, box)
    f = spec.get("frame")
    if f:                                   # the browser extension's orange working-frame
        w, h = im.size
        for box in [(0, 0, w, f), (0, h - f, w, h), (0, 0, f, h), (w - f, 0, w, h)]:
            im.paste(bg, box)
    if "crop" in spec:
        im = im.crop(spec["crop"])
    im.save(OUT / f"{name}.png")
    print(name, im.size)
