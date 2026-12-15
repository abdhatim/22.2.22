"""Cuts the things they hold out of each section's drawing, so the page can move them on their own (a beret lifts, a pickle
gets bitten, a camera flashes). Run from the repo, after frame.py and sofa.py:  python3 art/source/parts.py
Every outfit is drawn over the same plain pair, so a prop is wherever the outfit differs from couple-plain.webp inside its box.
Each prop is written as a full-frame picture (871 x 454, like the drawings), so the page simply stacks them: art/parts/<name>.webp,
and <name>-night.webp where the night drawing differs (thin black lines turn light at night). Under a prop the plain pair shows,
so a hand is still there when the thing it held moves. The berets also took the leaves off, so Films gets its own base:
art/parts/beret-base.webp (and -night), the plain pair without the leaves that showed round the berets.
The sofa is cut in two around them (sofa-back, sofa-front), so they can sink into the cushions, and the two of them are split
apart (body-him, body-her; beret-body-* for Films), so each can hop or lean on their own. Their outer arms are cut out too
(arm-*, shoulder to wrist, and hand-*), so an arm can reach up with what it holds. The things they hold are mended (see mend): whole, without
the outfit's hand.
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
    'pickle': lambda r, g, b: (g - r > 6) & ~((r > 140) & (b < 100)),   # all of the green pickle: not the jar it leans on, not her arm
    'jar': lambda r, g, b: ~((g - r > 6) & (r < 150)),                    # and the jar without the end of the pickle
}
# name: (outfit, box in the frame, how different a pixel must be to count)
PROPS = {
    'beret-him': ('beret', (70, 6, 396, 214), 120),
    'beret-her': ('beret', (516, 50, 790, 252), 120),
    'remote': ('shows', (34, 236, 166, 398), 120),
    'pickle': ('shows', (738, 274, 830, 378), 90),
    'jar': ('shows', (789, 350, 862, 444), 120),          # stays put: it is a part only because the plain pair has no jar
    'glasses-him': ('glasses', (132, 150, 398, 252), 60),
    'glasses-her': ('glasses', (556, 226, 742, 288), 45),
    'notepad': ('notes', (26, 274, 174, 430), 120),
    'pencil': ('notes', (730, 254, 850, 382), 120),
    'binoculars': ('travel', (10, 290, 142, 414), 120),
    'camera': ('travel', (729, 282, 862, 382), 120),
}


# the things they hold, mended after the cut (see mend). keep: black that is part of it (a pencil's point, a notepad's binding);
# cut: what is left of the outfit's hand beside it; paint: a fingertip drawn over it, filled with its own colour from around.
# Each spot is (x, y, radius) in the frame, and only pixels darker than `dark` (their brightest channel) are touched.
# edge: (x, y, radius, c): where the arm hid its outline, the outline goes on straight, y = x + c; above it is cut.
# fill: where her arm crossed its outline, the outline is closed and the gap painted from around.
# glass: (x, y, radius): a window drawn see-through (the camera's viewfinder), made solid pale glass so a face never shows through.
HELD = {
    'remote': {'keep': [], 'cut': [(124, 314, 10)], 'paint': [(120, 324, 7)], 'dark': 80, 'edge': (120, 318, 15, 202)},
    'pickle': {'keep': [], 'cut': [], 'clear': [(793, 357, 6), (757, 341, 4)], 'paint': [(764, 330, 15), (772, 341, 10)], 'dark': 110, 'fill': [(766, 334, 13)], 'deep': True},
    'pencil': {'keep': [(842, 262, 16)], 'cut': [(768, 324, 10)], 'paint': [(780, 318, 6), (800, 327, 6), (788, 336, 6)], 'dark': 170},
    'binoculars': {'keep': [], 'cut': [(110, 325, 5)], 'paint': [], 'dark': 50},
    'camera': {'keep': [], 'cut': [(754, 307, 8)], 'paint': [], 'dark': 80, 'glass': (776, 313, 11)},
    'notepad': {'keep': [(70, 315, 40)], 'cut': [(124, 315, 8)], 'paint': [], 'dark': 120},
}


GLASS = {}
GLASS_RGB = (222, 228, 232)
# the outer arms (his left, her right), cut out of the plain pair so they can reach for what they hold: a box each, and the
# shoulder they turn from (x, y in the frame; app.js ARM has the same points)
# and the wrist, where the fingers part: the arm (shoulder to wrist) can stretch, the hand only moves and turns
ARMS = {'him': ((60, 268, 152, 372), (148, 281), (121, 324)), 'her': ((742, 280, 812, 348), (741, 288), (771, 318))}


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
    m &= X[..., 3] > 0
    sore = np.zeros_like(m)
    if name in HELD: m, sore = mend(m, X, P, (x0, y0, x1, y1), name)
    return m, outfit, sore


def mend(m, X, P, box, name):
    """A held thing lies over the plain pair's open hand, and along that hand the cut above lets only a big change count, so the
    thing came out with holes where the fingers are (and the page showed the fingers through it). The outfit drawing has the whole
    thing there, so take its pixels wherever the thing closes round and the plain pair has only its grey hand or nothing.
    Then trim it to its own shape (what is left of the outfit's arm and fingers goes), and where a fingertip was drawn over it
    (the pencil), paint the thing's own colour in from around. Returns the mask and the pixels to paint."""
    x0, y0, x1, y1 = box
    sub = lambda a: a[y0:y1, x0:x1]
    mm = sub(m)
    spec = HELD[name]
    yy, xx = np.mgrid[y0:y1, x0:x1]
    spots = lambda key: np.any([np.hypot(xx - x, yy - y) < r for (x, y, r) in spec[key]], axis=0) if spec.get(key) else np.zeros_like(mm)
    keep = spots('keep')
    rgb = sub(X[..., :3])
    opaque = sub(X[..., 3]) > 128
    dark = (rgb.max(2) < 50) & (rgb.max(2) - rgb.min(2) < 30)             # near black (the arm), not her dark greens and greys
    pr = sub(P[..., :3])
    hand = (pr.max(2) - pr.min(2) < 45) | (sub(P[..., 3]) < 128)            # under it: the plain pair's grey hand, or nothing (not the fruit)
    close = lambda a, n: morph(morph(a, ImageFilter.MaxFilter, n), ImageFilter.MinFilter, n)
    open_ = lambda a, n: morph(morph(a, ImageFilter.MinFilter, n), ImageFilter.MaxFilter, n)
    core = mm & (~dark | keep)
    shape = biggest(open_(fill_holes(close(core, 15)), 5))                   # the thing itself: no thin strokes, no black arm
    mm = (mm | (shape & opaque & hand)) & (morph(shape, ImageFilter.MaxFilter, 3) | keep)
    darker = rgb.max(2) < spec['dark']
    mm &= ~(spots('cut') & darker)
    if 'edge' in spec:
        ex, ey, er, ec = spec['edge']
        mm &= ~((np.hypot(xx - ex, yy - ey) < er) & (yy - xx < ec))
    mm = biggest(mm, .05)
    sore = mm & spots('paint') & darker                                      # fingertips drawn over it
    if name in COLOUR:                                                       # and the grey edge of the stroke: anything not its own colour
        sore |= mm & spots('paint') & ~COLOUR[name](*(rgb[..., i] for i in range(3)))
    if spec.get('fill'):
        gap = open_(spots('fill') & round_close(mm, 10) & ~mm, 3)          # no thin spurs
        mm |= gap; sore |= gap
    mm &= ~spots('clear')                                                    # stray crayon specks
    if 'glass' in spec:
        gx, gy, gr = spec['glass']
        pane = (np.hypot(xx - gx, yy - gy) < gr) & shape & (sub(X[..., 3]) < 200)
        mm |= pane; GLASS[name] = np.zeros_like(m); GLASS[name][y0:y1, x0:x1] = pane
    out = np.zeros_like(m); out[y0:y1, x0:x1] = mm
    sp = np.zeros_like(m); sp[y0:y1, x0:x1] = sore
    return out, sp


def round_close(m, r):
    """closes gaps up to 2r wide with a round brush (PIL's filters are square and leave corners)"""
    disk = [(dy, dx) for dy in range(-r, r + 1) for dx in range(-r, r + 1) if dy * dy + dx * dx <= r * r]
    grow = lambda a: np.any([np.roll(np.roll(a, dy, 0), dx, 1) for dy, dx in disk], axis=0)
    return ~grow(~grow(m))


def paint_in(a, sore, m, deep=False):
    """fills `sore` pixels from their neighbours inside the mask, outwards from the edge, with a little of the crayon grain;
    `deep` takes colour only from the darker half of the thing (its body, not the pale crayon edge)"""
    a = a.astype(np.float32); good = m & ~sore & (a[..., 3] > 220); rng = np.random.default_rng(5)   # from solid pixels only
    if deep:
        lum = a[..., :3].sum(2); good &= lum <= np.median(lum[good])
    todo = sore.copy()
    for _ in range(60):
        if not todo.any(): break
        acc = np.zeros(a.shape[:2] + (3,), np.float32); cnt = np.zeros(a.shape[:2], np.float32)
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                if dy == dx == 0: continue
                g = np.roll(np.roll(good, dy, 0), dx, 1); v = np.roll(np.roll(a[..., :3], dy, 0), dx, 1)
                acc += v * g[..., None]; cnt += g
        ready = todo & (cnt >= 2)
        if not ready.any(): ready = todo & (cnt >= 1)
        a[ready, :3] = acc[ready] / cnt[ready, None] + rng.normal(0, 4, (ready.sum(), 1))
        a[ready, 3] = 255
        good |= ready; todo &= ~ready
    soft = np.asarray(Image.fromarray((m * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.2))).astype(np.float32)
    a[sore, 3] = np.minimum(255, soft[sore] * 1.5)                          # a painted edge as soft as the crayon's
    return a.astype(np.int16)


def save(a, path):
    Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).save(path, quality=90, method=6)


def main():
    os.makedirs(OUT, exist_ok=True)
    masks = {}
    for name in PROPS:
        m, outfit, sore = mask_for(name)
        masks[name] = m
        for suffix in ('', '-night'):
            X = load(f'couple-{outfit}{suffix}')
            if sore.any(): X = paint_in(X, sore, m, HELD[name].get('deep', False))
            if name in GLASS: X = X.copy(); X[GLASS[name]] = (*GLASS_RGB, 255)
            part = X.copy(); part[..., 3] = np.where(m, X[..., 3], 0)
            if suffix and name == 'pickle':             # its bitten copies are cut from the day picture: keep all three the same
                if os.path.exists(f'{OUT}/{name}-night.webp'): os.remove(f'{OUT}/{name}-night.webp')
                continue
            if suffix:
                day = load(f'couple-{outfit}')
                if sore.any(): day = paint_in(day, sore, m, HELD[name].get('deep', False))
                if name in GLASS: day = day.copy(); day[GLASS[name]] = (*GLASS_RGB, 255)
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
    ring = morph(hats, ImageFilter.MaxFilter, 9) & ~hats
    for suffix in ('', '-night'):
        X, P = load(f'couple-beret{suffix}'), load(f'couple-plain{suffix}')
        r, g, b = X[..., 0], X[..., 1], X[..., 2]
        tint = ring & (COLOUR['beret-him'](r, g, b) | COLOUR['beret-her'](r, g, b)) & (X[..., 3] > 0)   # a beret's soft edge just outside it
        under = hats & ((X[..., 3] > 200) | ((X[..., 3] > 0) & (P[..., 3] > 200)))   # where a beret is, and its frayed edge on the fruit; round its stalk the leaves stay off
        loose = morph(hats, ImageFilter.MaxFilter, 13) & (P[..., 3] < 30)   # its outline's faint traces beside them, where the plain pair has nothing
        seam = ring & (X[..., 3] > 200) & (P[..., 3] > 200) & (np.abs(X[..., :3] - P[..., :3]).sum(2) > 30)   # the hat's frayed rim on the fruit (not where her leaves were rubbed out)
        save(np.where((under | tint | loose | seam)[..., None], P, X), f'{OUT}/beret-base{suffix}.webp')
    # each of them on their own, so they can move: split down the middle of their joined hands (the page sends a tap left of it to him)
    # the outer arms on their own (arm-him, arm-her): the grey strokes in their box, found on the day picture
    P = load('couple-plain')
    arms = {}
    for who, ((ax0, ay0, ax1, ay1), _, _) in ARMS.items():
        rgb = P[ay0:ay1, ax0:ax1, :3]
        r_, g_, b_ = rgb[..., 0], rgb[..., 1], rgb[..., 2]
        tinted = (g_ - np.maximum(r_, b_) > 8) | (r_ - g_ > 20)            # the lime's dark green, the clementine's orange
        grey = (rgb.max(2) - rgb.min(2) < 40) & (rgb.max(2) < 190) & ~tinted & (P[ay0:ay1, ax0:ax1, 3] > 0)
        grey = biggest(morph(morph(grey, ImageFilter.MaxFilter, 3), ImageFilter.MinFilter, 3), .2)
        soft = ((rgb.max(2) - rgb.min(2) < 40) & ~tinted) | (P[ay0:ay1, ax0:ax1, 3] < 200)    # its rim grows into grey or see-through, never the fruit
        a = np.zeros((H, W), bool); a[ay0:ay1, ax0:ax1] = morph(grey, ImageFilter.MaxFilter) & soft & (P[ay0:ay1, ax0:ax1, 3] > 0)
        arms[who] = a
    yy, xx = np.mgrid[0:H, 0:W]
    for suffix in ('', '-night'):
        X = load(f'couple-plain{suffix}')
        for who, a in arms.items():
            _, (sx, sy), (wx, wy) = ARMS[who]
            L = np.hypot(wx - sx, wy - sy)
            along = ((xx - sx) * (wx - sx) + (yy - sy) * (wy - sy)) / L        # how far down the arm, towards the wrist
            for piece, keep in (('arm', a & (along < L + 2)), ('hand', a & (along > L - 3))):
                part = X.copy(); part[..., 3] = np.where(keep, X[..., 3], 0)
                save(part, f'{OUT}/{piece}-{who}{suffix}.webp')
    for src, name in (('couple-plain', 'body'), ('parts/beret-base', 'beret-body')):
        for suffix in ('', '-night'):
            X = load(f'{src}{suffix}')
            for who, side in (('him', np.arange(W) < SPLIT), ('her', np.arange(W) >= SPLIT)):
                part = X.copy(); part[..., 3] = np.where(side[None, :], X[..., 3], 0)
                if name == 'body':                      # Films keeps its arms: nobody reaches there
                    sx, sy = ARMS[who][1]               # the shoulder stays on the body, so the fruit's outline stays whole
                    gone = arms[who] & (np.hypot(*np.mgrid[0:H, 0:W][::-1] - np.array([sx, sy])[:, None, None]) > 7)
                    part[..., 3] = np.where(gone, 0, part[..., 3])
                save(part, f'{OUT}/{name}-{who}{suffix}.webp')
    print(f'body-him/her, beret-body-him/her: split at {100 * SPLIT / W:.1f}%; arm-*, hand-*: their outer arms')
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
