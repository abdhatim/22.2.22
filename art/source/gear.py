"""Puts binoculars in his hand and a camera in hers, over her plain drawing, for the Map page.
Run from the repo:  python3 art/source/gear.py   then   python3 art/source/cut.py art/source/couple-travel.jpg travel
They hold them in their outer hands, as with the remote and the snacks on Shows.
His binoculars are grey, like the remote, so they keep their colour at night. Her camera is maroon, like her beret,
with a silver top and a blue lens. Needs Pillow and numpy."""
import os
import sys
import numpy as np
from PIL import Image, ImageDraw

sys.path.insert(0, os.path.dirname(__file__))
from wax import scribble, hand  # noqa: E402  her crayon, as the berets

SRC = 'art/source/couple.jpg'
OUT = 'art/source/couple-travel.jpg'

GREY = (98, 100, 106)
GREY_LIGHT = (156, 158, 164)
GREY_DARK = (70, 72, 78)
RIM = (190, 192, 198)
GLASS = (34, 58, 112)
SHINE = (238, 242, 250)
MAROON = (126, 32, 50)
MAROON_DARK = (98, 22, 38)
SILVER = (214, 208, 200)
SILVER_DARK = (172, 166, 158)
LENS_RING = (78, 78, 88)


def item(draw_fn, u, size, angle, S=4):
    """draws one thing around (0, 0) in units of u, turned by angle degrees, with her crayon texture"""
    w, h = size
    lay = Image.new('RGBA', (int(w * u * S), int(h * u * S)), (0, 0, 0, 0))
    d = ImageDraw.Draw(lay)
    ox, oy = lay.width / 2, lay.height / 2
    P = lambda x, y: (ox + x * u * S, oy + y * u * S)
    box = lambda x0, y0, x1, y1: [P(x0, y0), P(x1, y1)]
    k = lambda v: max(1, int(v * u * S))
    draw_fn(d, P, box, k)
    lay = scribble(lay, np.random.default_rng(int(u * 10 + angle)), S)   # coloured in with her crayon (wax.py), then turned
    lay = lay.rotate(angle, resample=Image.BICUBIC, expand=True)
    lay = lay.resize((lay.width // S, lay.height // S), Image.LANCZOS)
    return hand(lay, 1, int(u * 10 + angle))


def binoculars(d, P, box, k):
    for sx in (-1, 1):
        x = sx * 0.55
        d.rounded_rectangle(box(x - 0.24, -0.95, x + 0.24, -0.48), radius=k(0.08), fill=GREY_DARK)    # eyepiece
        d.rounded_rectangle(box(x - 0.40, -0.62, x + 0.40, 0.56), radius=k(0.18), fill=GREY)          # barrel
        d.line([P(x - 0.24, -0.44), P(x - 0.24, 0.34)], fill=GREY_LIGHT, width=k(0.07))               # light down its side
        d.ellipse(box(x - 0.41, 0.40, x + 0.41, 0.72), fill=RIM)                                       # the big end
        d.ellipse(box(x - 0.30, 0.46, x + 0.30, 0.66), fill=GLASS)
        d.arc(box(x - 0.22, 0.49, x + 0.14, 0.62), 190, 260, fill=SHINE, width=k(0.05))
    d.rounded_rectangle(box(-0.22, -0.42, 0.22, -0.08), radius=k(0.06), fill=GREY_DARK)              # hinge
    d.rounded_rectangle(box(-0.13, -0.80, 0.13, -0.50), radius=k(0.05), fill=GREY_LIGHT)             # focus wheel


def camera(d, P, box, k):
    d.rounded_rectangle(box(-0.95, -0.88, -0.35, -0.40), radius=k(0.08), fill=SILVER)               # viewfinder
    d.rounded_rectangle(box(0.55, -0.78, 0.92, -0.50), radius=k(0.06), fill=SILVER_DARK)            # shutter button
    d.rounded_rectangle(box(-1.20, -0.58, 1.20, 0.78), radius=k(0.22), fill=MAROON)                 # body
    d.rounded_rectangle(box(-1.20, -0.58, 1.20, -0.18), radius=k(0.18), fill=SILVER)                # silver top
    d.rectangle(box(-1.20, -0.30, 1.20, -0.18), fill=SILVER)
    d.line([P(-1.12, 0.70), P(1.12, 0.70)], fill=MAROON_DARK, width=k(0.06))                         # its shadowed bottom edge
    d.rounded_rectangle(box(-0.92, -0.50, -0.50, -0.28), radius=k(0.04), fill=SHINE)                 # flash
    d.ellipse(box(-0.48, -0.40, 0.78, 0.86), fill=SILVER)                                            # lens
    d.ellipse(box(-0.36, -0.28, 0.66, 0.74), fill=LENS_RING)
    d.ellipse(box(-0.22, -0.14, 0.52, 0.60), fill=GLASS)
    d.arc(box(-0.12, -0.04, 0.38, 0.46), 200, 270, fill=SHINE, width=k(0.07))


def unhand(img, box):
    """rubs out a little hand the thing covers, so no fingers poke out from behind it"""
    x0, y0, x1, y1 = box
    paper = Image.new('RGBA', (x1 - x0, y1 - y0), (242, 242, 242, 255))
    img.paste(paper, (x0, y0))
    return img


def deepen(img, box):
    """presses the crayon harder at the end of an arm, so cut.py sees it as arm (chalk at night), not part of what it holds"""
    x0, y0, x1, y1 = box
    a = np.asarray(img.crop(box)).astype(np.float32)
    dark = a[..., :3].mean(2) < 150
    a[..., :3] = np.where(dark[..., None], a[..., :3] * 0.45, a[..., :3])
    img.paste(Image.fromarray(a.astype(np.uint8)), (x0, y0))
    return img


if __name__ == '__main__':
    img = Image.open(SRC).convert('RGBA')
    img = unhand(img, (196, 1206, 266, 1250))   # his left hand, under the binoculars
    img = deepen(img, (236, 1170, 280, 1210))   # the end of his arm, by the binoculars
    for draw_fn, u, size, angle, (cx, cy) in [
        (binoculars, 48, (2.2, 2.0), 14, (204, 1236)),   # him: in his left hand, leaning out
        (camera, 40, (2.8, 2.2), -10, (938, 1212)),      # her: in her right hand
    ]:
        piece = item(draw_fn, u, size, angle)
        img.alpha_composite(piece, (int(cx - piece.width / 2), int(cy - piece.height / 2)))
    img.convert('RGB').save(OUT, quality=95)
    print('wrote', OUT)
