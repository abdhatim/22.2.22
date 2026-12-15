"""Cuts the things they hold out of each section's drawing, so the page can move them on their own (a beret lifts, a pickle
gets bitten, a camera flashes). Run from the repo, after frame.py and sofa.py:  python3 art/source/parts.py
Every outfit is drawn over the same plain pair, so a prop is wherever the outfit differs from couple-plain.webp inside its box.
Each prop is written as a full-frame picture (871 x 454, like the drawings), so the page simply stacks them: art/parts/<name>.webp,
and <name>-night.webp where the night drawing differs (thin black lines turn light at night). Under a prop the plain pair shows,
so a hand is still there when the thing it held moves. The berets also took the leaves off, so Films gets its own base:
art/parts/beret-base.webp (and -night), the plain pair without the leaves that showed round the berets.
The sofa is cut in two around them (sofa-back, sofa-front), so they can sink into the cushions, and the two of them are split
apart (body-him, body-her; beret-body-* for Films), so each can hop or lean on their own.
It prints each prop's box as percentages, for the transform-origins in style.css. Needs Pillow and numpy."""
import os
import sys
from collections import deque
import numpy as np
from PIL import Image, ImageFilter

OUT = 'art/parts'
SPLIT = 454                    # x of the middle of their joined hands, in the frame (app.js HIM_UPTO is this over 871)
W, H = 871, 454
# the berets are cut by their colour too: mustard is redder than his green, maroon bluer than her orange
COLOUR = {
    'beret-him': lambda r, g, b: (r - g > 18) & (r - b > 50),
    'beret-her': lambda r, g, b: (b - g > 4) & (r - g > 24),
}
# name: (outfit, box in the frame, how different a pixel must be to count)
PROPS = {
    'beret-him': ('beret', (70, 6, 396, 214), 120),
    'beret-her': ('beret', (516, 50, 790, 252), 120),
    'remote': ('shows', (34, 236, 166, 398), 120),
    'pickle': ('shows', (778, 274, 830, 338), 90),
    'jar': ('shows', (730, 336, 862, 444), 120),          # stays put: it is a part only because the plain pair has no jar
    'glasses-him': ('glasses', (132, 150, 398, 252), 60),
    'glasses-her': ('glasses', (556, 226, 742, 288), 45),
    'notepad': ('notes', (26, 274, 174, 430), 120),
    'pencil': ('notes', (730, 254, 850, 382), 120),
    'binoculars': ('travel', (10, 290, 142, 414), 120),
    'camera': ('travel', (729, 282, 862, 382), 120),
}


def load(name):
    return np.asarray(Image.open(f'art/{name}.webp').convert('RGBA')).astype(np.int16)


def morph(m, f, n=3):
    return np.asarray(Image.fromarray((m * 255).astype(np.uint8)).filter(f(n))) > 0


def fill_holes(m):
    """everything the outside cannot reach without crossing the mask belongs to it (the inside of a lens, of a beret)"""
    h, w = m.shape
    out = np.zeros_like(m)
    q = deque([(y, x) for y in range(h) for x in (0, w - 1)] + [(y, x) for x in range(w) for y in (0, h - 1)])
    for y, x in q: out[y, x] = not m[y, x]
    while q:
        y, x = q.popleft()
        if m[y, x]: continue
        for yy, xx in ((y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)):
            if 0 <= yy < h and 0 <= xx < w and not out[yy, xx] and not m[yy, xx]:
                out[yy, xx] = True; q.append((yy, xx))
    return ~out


def biggest(m, keep=.08):
    """drops specks: keeps the pieces that are at least `keep` of the largest"""
    h, w = m.shape; lab = np.zeros(m.shape, np.int32); sizes = [0]
    for y0, x0 in zip(*np.nonzero(m)):
        if lab[y0, x0]: continue
        k = len(sizes); lab[y0, x0] = k; q = deque([(y0, x0)]); n = 0
        while q:
            y, x = q.popleft(); n += 1
            for yy in (y - 1, y, y + 1):
                for xx in (x - 1, x, x + 1):
                    if 0 <= yy < h and 0 <= xx < w and m[yy, xx] and not lab[yy, xx]:
                        lab[yy, xx] = k; q.append((yy, xx))
        sizes.append(n)
    big = max(sizes)
    return np.isin(lab, [i for i, s in enumerate(sizes) if i and s >= big * keep])


def mask_for(name):
    outfit, (x0, y0, x1, y1), t = PROPS[name]
    X, P = load(f'couple-{outfit}'), load('couple-plain')
    d = np.abs(X[..., :3] - P[..., :3]).sum(2) + np.abs(X[..., 3] - P[..., 3]) * 2
    # along their outline the drawings differ a little anyway (each was cut on its own): only a big change counts there
    body = P[..., 3] > 128
    rim = morph(body, ImageFilter.MaxFilter, 9) & ~morph(body, ImageFilter.MinFilter, 9)
    d = np.where(rim, d - 200, d)
    m = np.zeros((H, W), bool)
    box = d[y0:y1, x0:x1] > t
    if name in COLOUR:
        r, g, b = (X[y0:y1, x0:x1, i] for i in range(3))
        box &= COLOUR[name](r, g, b)
    n = 7 if name in COLOUR else 3                               # a beret has thin gaps where it met the fruit's outline: close them
    box = biggest(morph(morph(box, ImageFilter.MaxFilter, n), ImageFilter.MinFilter, n))
    box = morph(fill_holes(box), ImageFilter.MaxFilter)          # a pixel more all round, so no rim of the old drawing is left behind
    m[y0:y1, x0:x1] = box
    return m & (X[..., 3] > 0), outfit


def save(a, path):
    Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).save(path, quality=90, method=6)


def main():
    os.makedirs(OUT, exist_ok=True)
    masks = {}
    for name in PROPS:
        m, outfit = mask_for(name)
        masks[name] = m
        for suffix in ('', '-night'):
            X = load(f'couple-{outfit}{suffix}')
            part = X.copy(); part[..., 3] = np.where(m, X[..., 3], 0)
            if suffix:
                day = load(f'couple-{outfit}')
                if np.abs(X - day)[m].max(initial=0) < 40:
                    if os.path.exists(f'{OUT}/{name}-night.webp'): os.remove(f'{OUT}/{name}-night.webp')
                    continue
            save(part, f'{OUT}/{name}{suffix}.webp')
        ys, xs = np.nonzero(m)
        pc = lambda v, of: f'{100 * v / of:.1f}%'
        print(f'{name:12} box left {pc(xs.min(), W)} top {pc(ys.min(), H)} right {pc(xs.max(), W)} bottom {pc(ys.max(), H)}'
              f'{"  (+ night)" if os.path.exists(f"{OUT}/{name}-night.webp") else ""}')
    # the pickle, bitten once and twice (Shows): a round chunk out of its far end, with the pale inside showing at the edge
    pk = load('parts/pickle')
    m = pk[..., 3] > 40
    ys, xs = np.nonzero(m)
    i = np.argmax(xs - ys); tip = np.array([xs[i], ys[i]], float)          # its far end points up and to the right
    axis = np.array([xs.mean(), ys.mean()]) - tip; axis /= np.hypot(*axis)
    yy, xx = np.mgrid[0:H, 0:W]
    rng = np.random.default_rng(3)
    def bite(c, r):
        ang = np.arctan2(yy - c[1], xx - c[0])
        wob = r * (1 + .12 * np.sin(5 * ang + rng.uniform(0, 6)) + .06 * np.sin(11 * ang + rng.uniform(0, 6)))
        return np.hypot(xx - c[0], yy - c[1]) < wob
    hole1 = bite(tip + axis * 3, 12)
    hole2 = hole1 | bite(tip + axis * 16, 11)
    for name, hole in (('pickle-b1', hole1), ('pickle-b2', hole2)):
        out = pk.copy()
        edge = morph(hole, ImageFilter.MaxFilter, 5) & ~hole & m
        out[edge, :3] = (out[edge, :3] * .35 + np.array([214, 226, 150]) * .65).astype(np.int16)   # the pale inside
        out[..., 3] = np.where(hole, 0, out[..., 3])
        save(out, f'{OUT}/{name}.webp')
    print(f'pickle-b1, pickle-b2: bitten at {100 * tip[0] / W:.1f}% {100 * tip[1] / H:.1f}%')
    # Films: the plain pair, but without the leaves the berets took off (the leaves stay only where a beret hides them)
    hats = masks['beret-him'] | masks['beret-her']
    ring = morph(hats, ImageFilter.MaxFilter, 7) & ~hats
    for suffix in ('', '-night'):
        X, P = load(f'couple-beret{suffix}'), load(f'couple-plain{suffix}')
        r, g, b = X[..., 0], X[..., 1], X[..., 2]
        tint = ring & (COLOUR['beret-him'](r, g, b) | COLOUR['beret-her'](r, g, b)) & (X[..., 3] > 0)   # a beret's soft edge just outside it
        under = hats & (X[..., 3] > 200)                               # only where a beret really is: round its stalk the leaves stay off
        loose = morph(hats, ImageFilter.MaxFilter, 13) & (P[..., 3] < 30)   # its outline's faint traces beside them, where the plain pair has nothing
        save(np.where((under | tint | loose)[..., None], P, X), f'{OUT}/beret-base{suffix}.webp')
    # each of them on their own, so they can move: split down the middle of their joined hands (the page sends a tap left of it to him)
    for src, name in (('couple-plain', 'body'), ('parts/beret-base', 'beret-body')):
        for suffix in ('', '-night'):
            X = load(f'{src}{suffix}')
            for who, side in (('him', np.arange(W) < SPLIT), ('her', np.arange(W) >= SPLIT)):
                part = X.copy(); part[..., 3] = np.where(side[None, :], X[..., 3], 0)
                save(part, f'{OUT}/{name}-{who}{suffix}.webp')
    print(f'body-him/her, beret-body-him/her: split at {100 * SPLIT / W:.1f}%')
    # the sofa, cut round them: what is behind them and what is in front
    sys.path.insert(0, os.path.dirname(__file__))
    import sofa
    back, front = sofa.sofa()
    whole = Image.new('RGBA', back.size, (0, 0, 0, 0))
    whole.alpha_composite(back); whole.alpha_composite(sofa.FRAME, (sofa.OX, sofa.OY)); whole.alpha_composite(front)
    box = whole.getchannel('A').point(lambda a: 255 if a > 8 else 0).getbbox()
    back.crop(box).save(f'{OUT}/sofa-back.webp', quality=88, method=6)
    front.crop(box).save(f'{OUT}/sofa-front.webp', quality=88, method=6)
    print('sofa-back, sofa-front: the same box as art/couple-sofa.webp')


if __name__ == '__main__':
    main()
