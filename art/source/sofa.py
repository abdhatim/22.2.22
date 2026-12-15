"""Puts the two of them on a fluffy white sofa with a lemon print, for Elkanaba ("the couch").
Run from the repo, after frame.py:  python3 art/source/sofa.py
No cut.py here: it draws the sofa round the framed plain pair (art/couple-plain.webp) and writes art/couple-sofa.webp,
with them exactly where they stand on every other page; only the sofa reaches past the frame. It prints where the frame
sits in the picture, for the sofa pieces' rule in style.css.
One picture for day and night: the sofa stays white, so their hands stay black on it.
Overstuffed puffs with a hand-drawn wobble, a broken crayon outline, hatched shade under each cushion, all coloured in
with her crayon strokes (wax.py), as the props are. Needs Pillow and numpy."""
import math
import os
import sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

sys.path.insert(0, os.path.dirname(__file__))
from beret import spline  # noqa: E402
from wax import scribble, hand, PAPER_TONE  # noqa: E402

S = 3                          # drawn three times the size, then brought down
OX, OY = 116, 10               # where the frame sits on the bigger canvas: the sofa reaches out past it
FRAME = Image.open('art/couple-plain.webp').convert('RGBA')
assert FRAME.size == (871, 454), 'run frame.py first: the pair is not on the frame this sofa was drawn round'
CW, CH = 871 + 2 * OX, 454 + OY + 100
FW, FH = CW * S, CH * S
rng = np.random.default_rng(7)

LINEN, SHADE, EDGE = (250, 246, 236, 255), (214, 204, 186, 255), (150, 136, 118, 255)
OAK, OAK_D = (198, 160, 100, 255), (150, 116, 66, 255)
LEMON, LEMON_D, LEAF, LEAF_D = (246, 198, 46, 255), (216, 156, 24, 255), (96, 140, 58, 255), (66, 104, 40, 255)

def X(x): return (x + OX) * S
def Y(y): return (y + OY) * S
def layer(): return Image.new('RGBA', (FW, FH), (0, 0, 0, 0))

def puff(cx, cy, rx, ry, wob=.035, n=90, sq=2.6):
    """a soft, overstuffed shape: a squarish ellipse with a hand-drawn wobble"""
    ph = rng.uniform(0, 6, 3); pts = []
    for k in range(n):
        t = 2 * math.pi * k / n; c, s = math.cos(t), math.sin(t)
        r = 1 + wob * (math.sin(3 * t + ph[0]) + .6 * math.sin(5 * t + ph[1]) + .4 * math.sin(9 * t + ph[2]))
        x = math.copysign(abs(c) ** (2 / sq), c) * rx * r; y = math.copysign(abs(s) ** (2 / sq), s) * ry * r
        pts.append((X(cx + x), Y(cy + y)))
    return pts

def crayon_line(d, pts, w, col, closed=True):
    """a crayon outline: pressure that comes and goes, and a little skip now and then"""
    P = pts + pts[:1] if closed else pts
    for i in range(len(P) - 1):
        if rng.random() < .06: continue
        ww = max(1, int(w * S * rng.uniform(.6, 1.25)))
        d.line([P[i], P[i + 1]], fill=col, width=ww)

def lemon(d, cx, cy, r, ang):
    shape = [(-1.12, 0), (-.9, -.36), (-.4, -.62), (.3, -.62), (.86, -.38), (1.12, 0), (.86, .38), (.3, .62), (-.4, .62), (-.9, .36)]
    leaf = [(0, 0), (.5, -.32), (1.15, -.18), (.5, .12)]
    c, s = math.cos(ang), math.sin(ang)
    T = lambda pts, sc=1, ox=0, oy=0: [(X(cx + (x * sc + ox) * r * c - (y * sc + oy) * r * s), Y(cy + (x * sc + ox) * r * s + (y * sc + oy) * r * c)) for x, y in spline(pts, True, 6)]
    d.polygon(T(shape), fill=LEMON_D); d.polygon(T(shape, .84), fill=LEMON)
    d.polygon(T(leaf, .95, .95, -.1), fill=LEAF); d.line(T(leaf, .95, .95, -.1)[:5], fill=LEAF_D, width=S)

def print_lemons(d, box, every=78):
    x0, y0, x1, y1 = box
    for j, y in enumerate(range(y0 - 20, y1 + 20, 64)):
        for x in range(x0 - 20 + (j % 2) * every // 2, x1 + 20, every):
            lemon(d, x + rng.uniform(-8, 8), y + rng.uniform(-6, 6), 14, rng.uniform(-.9, .9))

def hatch(d, pts_mask, box, col, side='bottom', depth=26, step=7):
    """crayon shading: short slanted strokes along the bottom of a cushion"""
    x0, y0, x1, y1 = box
    for x in range(x0, x1, step):
        if side == 'bottom':
            ya = y1 - depth * rng.uniform(.6, 1.1); yb = y1 - 2
        else:
            ya, yb = y0 + 4, y0 + depth * rng.uniform(.5, .9)
        d.line([(X(x), Y(ya)), (X(x - 9), Y(yb))], fill=col, width=int(S * rng.uniform(1.5, 3)))

def crayon(plan, seed, solid=False):
    """colours a flat plan in with her crayon strokes; only round what is drawn, so it goes quicker. Solid: where the crayon
    skipped, away from the edge, the paper's own cream fills in, so nothing behind the sofa shows through it"""
    box = plan.getchannel('A').getbbox()
    if not box: return plan
    pad = 14 * S
    box = (max(0, box[0] - pad), max(0, box[1] - pad), min(FW, box[2] + pad), min(FH, box[3] + pad))
    part = plan.crop(box); done = scribble(part, np.random.default_rng(seed), S)
    if solid:
        inner = part.getchannel('A').point(lambda v: 255 if v > 0 else 0).filter(ImageFilter.MinFilter(6 * S + 1))
        paper = Image.new('RGBA', part.size, (0, 0, 0, 0)); paper.paste(Image.new('RGBA', part.size, PAPER_TONE + (255,)), (0, 0), inner)
        paper.alpha_composite(done); done = paper
    lay = layer(); lay.paste(done, box[:2])
    return lay

def piece(shapes, lemons_box, seed, shade=True):
    """fills the shapes with linen, then lemons, shade and a crayon outline over it. The linen is coloured in whole first, so no
    gap opens round a lemon for what is behind to show through"""
    m = Image.new('L', (FW, FH), 0); dm = ImageDraw.Draw(m)
    for p, _ in shapes: dm.polygon(p, fill=255)
    base = layer(); base.paste(Image.new('RGBA', (FW, FH), LINEN), (0, 0), m)
    pat = layer(); dp = ImageDraw.Draw(pat)
    if shade:
        for p, box in shapes: hatch(dp, p, box, SHADE)
    print_lemons(dp, lemons_box)
    deco = layer(); deco.paste(pat, (0, 0), m)
    d = ImageDraw.Draw(deco)
    for p, _ in shapes: crayon_line(d, p, 3.2, EDGE)
    lay = crayon(base, seed, solid=True); lay.alpha_composite(crayon(deco, seed + 1))
    return lay

def sofa():
    # behind them: three plump back cushions on a soft frame
    frame = [(puff(436, 318, 460, 110, .02), (-24, 208, 896, 428))]
    cushions = [(puff(x, 282, 168, 104, .045, sq=2.2), (x - 168, 178, x + 168, 386)) for x in (150, 436, 722)]
    back = piece(frame, (-20, 200, 890, 420), 10)
    back.alpha_composite(piece(cushions, (0, 200, 870, 380), 20))
    # in front: two fat seat cushions, round arms, oak feet
    feet = layer(); d = ImageDraw.Draw(feet)
    for x, f in ((-24, -1), (220, -1), (652, 1), (896, 1)):
        d.polygon([(X(x - 9), Y(452)), (X(x + 9), Y(452)), (X(x + 4 + f * 6), Y(494)), (X(x - 4 + f * 6), Y(494))], fill=OAK)
        d.line([(X(x + 5), Y(456)), (X(x + 2 + f * 6), Y(490))], fill=OAK_D, width=2 * S)
    front = crayon(feet, 30)
    front.alpha_composite(piece([(puff(436, 440, 470, 20, .02, sq=3), (-34, 420, 906, 460))], (0, 420, 870, 462), 40, shade=False))
    front.alpha_composite(piece([(puff(x, 400, 232, 64, .04, sq=2.3), (x - 232, 336, x + 232, 464)) for x in (224, 648)], (0, 336, 870, 464), 50))
    front.alpha_composite(piece([(puff(x, 350, 84, 112, .05, sq=2.2), (x - 84, 238, x + 84, 462)) for x in (-22, 894)], (-110, 238, 980, 462), 60))
    return hand(back.resize((CW, CH), Image.LANCZOS), 1, 70), hand(front.resize((CW, CH), Image.LANCZOS), 1, 71)


if __name__ == '__main__':
    sb, sf = sofa()
    out = Image.new('RGBA', (CW, CH), (0, 0, 0, 0))
    out.alpha_composite(sb); out.alpha_composite(FRAME, (OX, OY)); out.alpha_composite(sf)
    x0, y0, x1, y1 = out.getchannel('A').point(lambda a: 255 if a > 8 else 0).getbbox()
    out = out.crop((x0, y0, x1, y1))
    out.save('art/couple-sofa.webp', quality=88, method=6)
    fx, fy = OX - x0, OY - y0          # the frame's top-left corner, in the cropped picture
    W, H = out.size
    pct = lambda v, of: f'{100 * v / of:.3f}%'
    print(f'wrote art/couple-sofa.webp {W}x{H}; in style.css, .couple .p-sofa-back,.couple .p-sofa-front (after parts.py):')
    print(f'  left:{pct(-fx, 871)};top:{pct(-fy, 454)};width:{pct(W, 871)};height:{pct(H, 454)};')
