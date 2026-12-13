"""Puts every pair on one frame, so the lime and the clementine are the same size, in the same place, on every page.
Run from the repo after cut.py:  python3 art/source/frame.py
Each drawing was cut to its own box (a beret or a camera makes the box bigger), and the page fits each box to the same space,
so the fruit came out a different size on each tab. This finds the two of them in each art/couple-*.webp (by their colour,
below the hats), scales the drawing so they match the smallest pair (only ever shrinking), lines up his middle and where
they stand, and puts all of them, day and night, on one canvas that holds every outfit. style.css's .couple aspect-ratio is
the canvas's: the script prints it. Safe to run again. Needs Pillow and numpy."""
import glob, re, sys
import numpy as np
from PIL import Image

PAD = 6

def measure(im):
    a = np.asarray(im.convert('RGBA')).astype(int)
    r, g, b, al = a[..., 0], a[..., 1], a[..., 2], a[..., 3]
    vis = al > 128
    found = []
    for m in (vis & (g > r + 15) & (g > b + 25), vis & (r > g + 60) & (r > b + 90) & (g > 60)):   # lime green, clementine orange
        cols = m.sum(0); xs = np.where(cols > cols.max() * .3)[0]
        rows = m[:, xs.min():xs.max() + 1].sum(1); ys = np.where(rows > rows.max() * .3)[0]
        found.append((xs.min(), xs.max(), ys.max()))
    (l0, l1, lb), (c0, c1, cb) = found
    size = ((l1 - l0) + (c1 - c0) + ((c0 + c1) - (l0 + l1)) / 2) / 3   # his width, hers, and the space between their middles
    return size, (l0 + l1) / 2, (lb + cb) / 2

OWN = {'sofa'}   # sofa.py draws round the framed plain pair, past the frame: it is not put on the frame again
names = sorted(n for n in (re.match(r'art/couple-(.+)\.webp', f).group(1) for f in glob.glob('art/couple-*.webp') if not f.endswith('-night.webp')) if n not in OWN)
day = {n: Image.open(f'art/couple-{n}.webp').convert('RGBA') for n in names}
night = {n: Image.open(f'art/couple-{n}-night.webp').convert('RGBA') for n in names}
m = {n: measure(day[n]) for n in names}
size = min(v[0] for v in m.values())
if all(v[0] / size < 1.01 for v in m.values()) and len({day[n].size for n in names}) == 1:
    print('already on one frame: nothing to do'); sys.exit(0)
# where each drawing lands, with his middle at x = 0 and where they stand at y = 0
place = {}
for n in names:
    s = size / m[n][0]; w, h = day[n].size
    place[n] = (s, -m[n][1] * s, -m[n][2] * s, w * s, h * s)
left = min(p[1] for p in place.values()); top = min(p[2] for p in place.values())
right = max(p[1] + p[3] for p in place.values()); bottom = max(p[2] + p[4] for p in place.values())
W, H = round(right - left) + 2 * PAD, round(bottom - top) + 2 * PAD
for n in names:
    s, x, y, w, h = place[n]
    for im, fn in ((day[n], f'couple-{n}'), (night[n], f'couple-{n}-night')):
        canvas = Image.new('RGBA', (W, H), (0, 0, 0, 0))
        canvas.alpha_composite(im.resize((round(w), round(h)), Image.LANCZOS) if abs(s - 1) > .002 else im, (round(x - left) + PAD, round(y - top) + PAD))
        canvas.save(f'art/{fn}.webp', quality=88, method=6)
    print(f'{n:10} x{s:.3f}')
print(f'canvas {W}x{H}: in style.css, .couple{{aspect-ratio:{W}/{H}}}')
