"""Her crayon, for the things these scripts draw (scene.py, beret.py, gear.py), so they look drawn by the same hand as the two
of them: each flat area is coloured in with slanted back-and-forth strokes, the edge is pressed harder and frays, strokes
catch past the line, and then the whole thing wobbles a little, as a hand does. Draw flat shapes S times bigger, then
scribble(), make it smaller, then hand(). Needs Pillow and numpy."""
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

PAPER_TONE = (242, 236, 225)   # the page's cream, between the strokes


def field(shape, cell, rng):
    """smooth noise from -1 to 1, changing over about `cell` pixels"""
    h, w = shape
    small = rng.random((max(2, int(h / cell) + 2), max(2, int(w / cell) + 2)))
    big = Image.fromarray((small * 255).astype(np.uint8)).resize((w, h), Image.BICUBIC)
    return np.asarray(big).astype(np.float32) / 127.5 - 1


def hand(lay, ppu, seed):
    """what makes it look drawn by hand, before the crayon grain: the lines wobble and the corners come out uneven, and the
    edge is darker where the crayon was pressed harder going round it, as on the fruit"""
    rng = np.random.default_rng(seed)
    a = np.asarray(lay).astype(np.float32)
    h, w = a.shape[:2]
    amp, cell = 1.7 * ppu, 16 * ppu
    dx, dy = field((h, w), cell, rng) * amp, field((h, w), cell, rng) * amp
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    sx, sy = np.clip(xx + dx, 0, w - 1.001), np.clip(yy + dy, 0, h - 1.001)
    x0, y0 = sx.astype(int), sy.astype(int); fx, fy = (sx - x0)[..., None], (sy - y0)[..., None]
    pm = np.dstack([a[..., :3] * a[..., 3:4] / 255, a[..., 3:4]])                 # premultiplied, so edges don't go dark
    q = lambda yy_, xx_: pm[yy_, xx_]
    pm = q(y0, x0) * (1 - fx) * (1 - fy) + q(y0, x0 + 1) * fx * (1 - fy) + q(y0 + 1, x0) * (1 - fx) * fy + q(y0 + 1, x0 + 1) * fx * fy
    al = pm[..., 3]
    rgb = np.where(al[..., None] > 0, pm[..., :3] * 255 / np.maximum(al[..., None], 1e-3), 0)
    inside = Image.fromarray((al > 128).astype(np.uint8) * 255).filter(ImageFilter.GaussianBlur(2.4 * ppu))
    edge = np.clip((1 - np.asarray(inside).astype(np.float32) / 255) * 2.2, 0, 1) * (al > 0)
    press = 1 - 0.2 * edge * (0.75 + 0.5 * (field((h, w), 3 * ppu, rng) * .5 + .5))
    streak = field((h, w), 2 * ppu, rng)                                            # the crayon's strokes, going one way
    streak = np.asarray(Image.fromarray(((streak + 1) * 127.5).astype(np.uint8)).resize((w, max(2, h // 5))).resize((w, h), Image.BILINEAR)
                        .rotate(-28, resample=Image.BILINEAR)).astype(np.float32) / 127.5 - 1
    rgb = np.clip(rgb + streak[..., None] * 9, 0, 255)
    return Image.fromarray(np.dstack([rgb, al]).astype(np.uint8))


def blur(m, r):
    """a mask (0 to 1) softened over r pixels"""
    return np.asarray(Image.fromarray((m * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(r))).astype(np.float32) / 255


def scribble(plan, rng, S=4):
    """colours each flat area in again the way a crayon does: back-and-forth strokes on a slant, each a little different in
    width and pressure, with paper showing between some of them, then a second lighter layer across them, and a harder,
    uneven line round the edge. Thin lines stay lines, with ragged sides. `plan` is the flat drawing, S times bigger."""
    a = np.asarray(plan).astype(np.int32)
    h, w = a.shape[:2]
    key = (a[..., 0] << 24) | (a[..., 1] << 16) | (a[..., 2] << 8) | a[..., 3]
    keys, counts = np.unique(key[a[..., 3] > 0], return_counts=True)
    out = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    sp = 4.2 * S                                                  # strokes about 4 pixels apart, as hers are
    slant = rng.uniform(-38, -24)                                 # one hand, one slant for the whole thing
    for kv, n in sorted(zip(keys, counts), key=lambda t: -t[1]):
        if n < 6 * S * S: continue
        c = np.array([(kv >> 24) & 255, (kv >> 16) & 255, (kv >> 8) & 255], float); alpha = (kv & 255) / 255
        M = (key == kv).astype(np.float32)
        thin = (blur(M, 1.8 * S) > .8).sum() < n * .15
        def clumps(r):                                                              # noise in little clumps, not single dots (spread 1)
            z = blur(rng.random((h, w)).astype(np.float32), r); return (z - z.mean()) / (z.std() + 1e-6)
        near = blur(M, 1.4 * S)
        ragged = ((near + .23 * clumps(.45 * S) + .17 * clumps(1.5 * S) > .5) & (near > .03)).astype(np.float32)   # the edge breaks up, as wax on paper
        reach = blur(M, 2.6 * S)
        over = ((reach + .16 * clumps(1.1 * S) > .3) & (reach > .14) & (ragged < .5)).astype(np.float32)   # strokes run past the line here and there
        fleck = blur(((rng.random((h, w)) < .0025) & (blur(M, 1.6 * S) > .06)).astype(np.float32), .45 * S) > .12   # loose bits of wax beside it
        band = (ragged > .5) & (blur(M, 1.8 * S) < .85)
        worn = band & (clumps(.6 * S) > 1.5)                                            # just inside the edge, the paper's tooth shows
        if thin:
            lay = np.zeros((h, w, 4), np.float32); lay[..., :3] = c
            lay[..., 3] = np.maximum(ragged * np.where(worn, .35, 1), fleck * .7) * 255 * alpha
            out.alpha_composite(Image.fromarray(lay.astype(np.uint8))); continue
        ys, xs = np.nonzero(M); bx0, bx1, by0, by1 = xs.min(), xs.max(), ys.min(), ys.max()
        st = Image.new('RGBA', (w, h), (0, 0, 0, 0)); d = ImageDraw.Draw(st)
        for ang, press, gap in ((slant, .95, 1.0), (slant + 64, .5, 1.5)):
            t = np.deg2rad(ang); ux, uy = np.cos(t), np.sin(t); nx, ny = -uy, ux
            cx, cy = (bx0 + bx1) / 2, (by0 + by1) / 2; R = np.hypot(bx1 - bx0, by1 - by0) / 2 + sp * 2
            off = -R
            while off < R:
                base = (cx + nx * off, cy + ny * off)
                l = -R
                while l < R:                                                       # a stroke, then the next a little along: scribbles
                    ln = rng.uniform(14, 40) * S; bend = rng.normal(0, .8 * S)
                    seg = [(base[0] + ux * (l + q * ln) + nx * (bend * np.sin(np.pi * q) + rng.normal(0, .25 * S)),
                            base[1] + uy * (l + q * ln) + ny * (bend * np.sin(np.pi * q) + rng.normal(0, .25 * S))) for q in np.linspace(0, 1, 7)]
                    tone = rng.uniform(.82, 1.14); col = tuple(int(v) for v in np.clip(c * tone + rng.normal(0, 5, 3), 0, 255))
                    d.line(seg, fill=col + (int(255 * press * rng.uniform(.8, 1)),), width=max(1, int(sp * rng.uniform(1.0, 1.5))), joint='curve')
                    l += ln * rng.uniform(.7, .95)
                off += sp * gap * rng.uniform(.85, 1.15)
        sa = np.asarray(st).astype(np.float32)
        under = np.zeros((h, w, 4), np.float32); under[..., :3] = c * .8 + np.array(PAPER_TONE) * .2; under[..., 3] = 255   # the paper just showing through: solid, so nothing behind shows
        lay = under.copy()
        top = sa[..., 3:4] / 255
        lay[..., :3] = sa[..., :3] * top + under[..., :3] * (1 - top); lay[..., 3] = np.maximum(under[..., 3], sa[..., 3])
        rim = np.clip((1 - blur(M, 1.4 * S)) * 2.4, 0, 1) * M                            # harder round the edge
        rim *= (blur(rng.random((h, w)).astype(np.float32), 1.5 * S) * 3 - .6).clip(0, 1) + .35
        lay[..., :3] = lay[..., :3] * (1 - .28 * rim[..., None]); lay[..., 3] = np.maximum(lay[..., 3], 255 * rim.clip(0, 1))
        lay[..., 3] = (lay[..., 3] * ragged * np.where(worn, .3, 1) + sa[..., 3] * over * .9 + 255 * .75 * fleck * (ragged < .5) * (over < .5)) * alpha
        lay[..., :3] = np.where((over > .5)[..., None], sa[..., :3] * (1 - .12), lay[..., :3])        # what runs over is the stroke alone
        lay[..., :3] = np.where((fleck & (ragged < .5) & (over < .5))[..., None], c * .85, lay[..., :3])
        out.alpha_composite(Image.fromarray(np.clip(lay, 0, 255).astype(np.uint8)))
    return out
