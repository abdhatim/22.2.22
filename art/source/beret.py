"""Puts a crayon beret on each of them, over her plain drawing, for the Films page.
Run from the repo:  python3 art/source/beret.py   then   python3 art/source/cut.py art/source/couple-beret.jpg beret
A film-maker's beret: a soft disc tipped hard to one side, flopping over the side of the head,
with a rolled rim on the head, creases where it bends, and the little stalk on top. The leaves come off.
Hers is maroon. His is mustard: it sits between her orange and his green, and with maroon it makes the app's own pair of colours.
Needs Pillow and numpy."""
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

SRC = 'art/source/couple.jpg'
OUT = 'art/source/couple-beret.jpg'
rng = np.random.default_rng(22)
base = Image.open(SRC).convert('RGB')
A = np.asarray(base).astype(np.int16)

MAROON = dict(fill=(126, 32, 50), fold=(98, 22, 38), rim=(80, 16, 30), crease=(70, 12, 26), shine=(232, 196, 202))
MUSTARD = dict(fill=(214, 160, 44), fold=(186, 130, 28), rim=(156, 104, 20), crease=(138, 90, 16), shine=(255, 242, 204))

# the beret, drawn once for a head of radius 1 whose top is at (0, 0), y going down; it flops to the right (+x).
OUTLINE = [(-0.66, 0.30), (-0.80, 0.10), (-0.70, -0.14), (-0.42, -0.32), (-0.02, -0.42), (0.42, -0.38),
           (0.82, -0.22), (1.12, 0.04), (1.30, 0.34), (1.26, 0.60), (1.10, 0.72), (0.96, 0.64),
           (0.86, 0.48), (0.50, 0.24), (0.05, 0.16), (-0.38, 0.20)]
RIM = [(-0.70, 0.22), (-0.34, 0.12), (0.06, 0.08), (0.50, 0.16), (0.86, 0.38), (0.98, 0.58)]
FOLD = [(0.62, -0.30), (0.92, -0.04), (1.06, 0.28), (1.02, 0.54), (0.95, 0.63), (0.86, 0.48), (0.80, 0.26), (0.74, 0.02)]
CREASES = [[(0.60, -0.30), (0.82, -0.06), (0.94, 0.22), (0.92, 0.46)],
           [(1.14, 0.16), (1.20, 0.42)]]
SHINE = [[(-0.52, -0.12), (-0.36, -0.24), (-0.16, -0.30)], [(0.02, -0.33), (0.10, -0.335)]]
STALK = [(0.02, -0.40), (0.06, -0.52)]


def spline(pts, closed, n=16):
    """a smooth curve through the points (Catmull-Rom)"""
    P = pts + pts[:3] if closed else [pts[0]] + pts + [pts[-1]]
    out = []
    for i in range(len(P) - 3):
        p0, p1, p2, p3 = [np.array(p, float) for p in P[i:i + 4]]
        for k in range(n):
            t = k / n
            out.append(tuple(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t ** 3)))
    if not closed:
        out.append(tuple(P[-2]))
    return out


def crayon(layer):
    """rough edges and waxy grain, so it sits with her crayon"""
    a = np.asarray(layer).astype(np.float32)
    al = a[..., 3] / 255
    soft = np.asarray(Image.fromarray((al * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(2.2))).astype(np.float32) / 255
    al2 = np.clip((soft - 0.22 - rng.random(al.shape) * 0.3) / 0.22, 0, 1) * (al > 0)
    streak = rng.random((al.shape[0] // 3 + 1, al.shape[1] // 12 + 1))
    streak = np.asarray(Image.fromarray((streak * 255).astype(np.uint8)).resize((al.shape[1], al.shape[0]), Image.BILINEAR)).astype(np.float32) / 255
    grain = (rng.random(al.shape) - 0.5) * 20 + (streak - 0.5) * 28
    rgb = np.clip(a[..., :3] + grain[..., None], 0, 255)
    return Image.fromarray(np.dstack([rgb, al2 * 255]).astype(np.uint8))


def beret(img, cx, top, r, c, flop, S=4):
    """draws the beret on a head centred at cx, with its top at `top` and radius r; flop 1 = to the right, -1 = left"""
    W, H = img.size
    lay = Image.new('RGBA', (W * S, H * S), (0, 0, 0, 0))
    d = ImageDraw.Draw(lay)
    P = lambda pts: [((cx + flop * x * r) * S, (top + y * r) * S) for x, y in pts]
    lw = lambda k: max(1, int(k * r * S))
    d.polygon(P(spline(OUTLINE, True)), fill=c['fill'] + (255,))
    d.polygon(P(spline(FOLD, True)), fill=c['fold'] + (255,))                       # the part bent over the side, in shade
    d.line(P(spline(RIM, False)), fill=c['rim'] + (255,), width=lw(0.085), joint='curve')   # the rolled edge on the head
    for cr in CREASES:
        d.line(P(spline(cr, False)), fill=c['crease'] + (255,), width=lw(0.03), joint='curve')
    for sh in SHINE:
        d.line(P(spline(sh, False)), fill=c['shine'] + (255,), width=lw(0.032), joint='curve')
    d.line(P(STALK), fill=c['rim'] + (255,), width=lw(0.06))
    x0, y0 = int((cx - 1.6 * r) * S), int((top - 0.8 * r) * S)
    x1, y1 = int((cx + 1.6 * r) * S), int((top + 0.9 * r) * S)
    piece = lay.crop((x0, y0, x1, y1))
    piece = piece.resize((piece.width // S, piece.height // S), Image.LANCZOS)
    piece = crayon(piece)
    img.alpha_composite(piece, (x0 // S, y0 // S))
    return img


def unleaf(img, box):
    """takes her leaf and stem off the paper (the beret covers where the stem meets the head)"""
    x0, y0, x1, y1 = box
    d = np.sqrt(((A[y0:y1, x0:x1] - np.array([242, 242, 242])) ** 2).sum(2))
    m = Image.fromarray(((d > 10) * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(5))
    img.paste(Image.new('RGBA', m.size, (242, 242, 242, 255)), (x0, y0), m)
    return img


if __name__ == '__main__':
    img = base.convert('RGBA')
    img = unleaf(img, (370, 880, 480, 968))
    img = unleaf(img, (748, 935, 822, 1038))
    img = beret(img, 397, 972, 128, MUSTARD, flop=-1)   # him: mustard, flopping to the left
    img = beret(img, 765, 1042, 111, MAROON, flop=1)    # her: maroon, flopping to the right
    img.convert('RGB').save(OUT, quality=95)
    print('wrote', OUT)
