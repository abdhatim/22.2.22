"""Draws the things the scenes bring out (app.js SCENES): the clapperboard, the TV, the book, the map and its pin, the sticky
note, the polaroid and the sparkles. They are drawn the way the props they hold were (beret.py, gear.py): plain filled shapes
in soft colours, no outlines, with her crayon grain and rough edge over them, so they sit with the drawing.
Run from the repo:  python3 art/source/scene.py   It writes art/scene/*.webp and prints where each one goes.

Each thing is drawn in the scene's own units, where it stands in app.js (the frame is 871 x 454; things above them are drawn
in the units of app.js `above`, which shows them twice as big, so they are drawn at 2 pixels a unit to keep the same grain).
Needs Pillow and numpy."""
import math
import os
import sys
import zlib
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

sys.path.insert(0, os.path.dirname(__file__))
from wax import scribble, hand  # noqa: E402  her crayon

OUT = 'art/scene'
S = 4      # drawn this many times bigger, then made smaller, for smooth edges
PAD = 7    # units of room round each thing for the rough edge

CHALK = (60, 54, 52)           # the clapperboard, a soft charcoal
CHALK_LINE = (226, 216, 198)
WOOD = (160, 104, 72)          # the TV, warm wood like the sofa's legs
WOOD_DARK = (116, 74, 52)
WOOD_LIGHT = (196, 146, 108)
KNOB = (74, 60, 54)
COVER = (140, 44, 58)          # the book, maroon like her beret
COVER_DARK = (110, 32, 44)
PAGE = (250, 244, 230)
PAGE_SHADE = (232, 222, 202)
INK = (196, 184, 162)
PAPER = (244, 234, 212)        # the map
PAPER_SHADE = (230, 218, 192)
FOLD = (208, 192, 162)
WATER = (132, 180, 214)
LAND = (176, 206, 128)
LAND_DARK = (150, 186, 104)
PIN = (212, 66, 56)
PIN_DARK = (170, 44, 40)
NOTE = (255, 232, 140)
NOTE_SHADE = (240, 210, 110)
POLA = (252, 248, 238)
POLA_SHADE = (228, 222, 210)
FILM = (48, 46, 52)
SKY = (150, 196, 230)
SAND = (232, 196, 132)
LIME = (126, 184, 70)
CLEM = (232, 120, 44)
STAR = (255, 238, 176)
STAR_EDGE = (236, 184, 84)


def quad(p0, c, p1, n=12):
    """points along a quadratic curve"""
    return [((1 - t) ** 2 * p0[0] + 2 * t * (1 - t) * c[0] + t * t * p1[0], (1 - t) ** 2 * p0[1] + 2 * t * (1 - t) * c[1] + t * t * p1[1])
            for t in np.linspace(0, 1, n)]


def cubic(p0, c0, c1, p1, n=16):
    return [tuple((1 - t) ** 3 * np.array(p0) + 3 * t * (1 - t) ** 2 * np.array(c0) + 3 * t * t * (1 - t) * np.array(c1) + t ** 3 * np.array(p1))
            for t in np.linspace(0, 1, n)]


def thing(name, box, ppu, draw):
    """draws one thing in the units of box (x0, y0, x1, y1) at ppu pixels a unit, with the crayon over it; returns where it goes"""
    x0, y0, x1, y1 = box[0] - PAD, box[1] - PAD, box[2] + PAD, box[3] + PAD
    k = ppu * S
    lay = Image.new('RGBA', (round((x1 - x0) * k), round((y1 - y0) * k)), (0, 0, 0, 0))
    d = ImageDraw.Draw(lay)
    P = lambda x, y: ((x - x0) * k, (y - y0) * k)
    pts = lambda ps: [P(*p) for p in ps]
    w = lambda v: max(1, round(v * k))
    draw(d, P, pts, w)
    lay = scribble(lay, np.random.default_rng(zlib.crc32(name.encode())), S)
    lay = lay.resize((lay.width // S, lay.height // S), Image.LANCZOS)
    lay = hand(lay, ppu, zlib.crc32(name.encode()))
    lay.save(f'{OUT}/{name}.webp', quality=90, method=6)
    return name, (x0, y0, x1 - x0, y1 - y0)


def rrect(d, P, w, x0, y0, x1, y1, r, fill):
    d.rounded_rectangle([P(x0, y0), P(x1, y1)], radius=w(r), fill=fill)


# ---- the clapperboard (Films): the board, and its striped arm on its own, so it can snap shut
def clap(d, P, pts, w):
    rrect(d, P, w, 398, 150, 512, 230, 5, CHALK)
    for y, x1 in ((172, 502), (192, 502), (212, 468)):
        d.line([P(408, y), P(x1, y)], fill=CHALK_LINE, width=w(3))


def clap_top(d, P, pts, w):
    rrect(d, P, w, 396, 126, 514, 148, 4, CHALK)
    for x in (406, 432, 458, 484):
        d.polygon(pts([(x, 127), (x + 12, 127), (x + 24, 147), (x + 12, 147)]), fill=CHALK_LINE)
    d.ellipse([P(396, 144), P(404, 152)], fill=KNOB)                              # the hinge


# ---- the TV (Shows): wood, with a hole for the screen, which app.js colours behind it
def tv(d, P, pts, w):
    for a, b in (((432, 122), (414, 88)), ((478, 122), (498, 88))):
        d.line([P(*a), P(*b)], fill=KNOB, width=w(4))
        d.ellipse([P(b[0] - 4, b[1] - 4), P(b[0] + 4, b[1] + 4)], fill=KNOB)
    for a, b in (((414, 206), (406, 226)), ((496, 206), (504, 226))):
        d.line([P(*a), P(*b)], fill=WOOD_DARK, width=w(6))
    rrect(d, P, w, 396, 120, 514, 210, 14, WOOD)
    d.line(pts(quad((402, 190), (400, 128), (460, 125))), fill=WOOD_LIGHT, width=w(3))   # light along the top
    rrect(d, P, w, 404, 127, 492, 203, 11, WOOD_DARK)
    rrect(d, P, w, 408, 131, 488, 199, 8, (0, 0, 0, 0))                            # the screen
    for y in (146, 166):
        d.ellipse([P(496, y - 5), P(506, y + 5)], fill=KNOB)
    for y in (182, 189, 196):
        d.line([P(496, y), P(506, y)], fill=WOOD_DARK, width=w(2.5))


def tv_glass(d, P, pts, w):
    """neutral grey with the crayon grain, laid over the screen with overlay (app.js): the colour stays, the grain shows"""
    rrect(d, P, w, 401, 124, 495, 206, 10, (128, 128, 128))   # past the screen's edge, under the wood


def tv_shine(d, P, pts, w):
    d.line(pts(quad((416, 150), (418, 138), (430, 136))), fill=(255, 255, 255, 150), width=w(4))


# ---- the book (Books): open, and the page that turns, on its own
LEFT = quad((398, 168), (426, 160), (455, 176)) + [(455, 240)] + quad((455, 240), (426, 226), (398, 234))
RIGHT = quad((512, 168), (484, 160), (455, 176)) + [(455, 240)] + quad((455, 240), (484, 226), (512, 234))
LINES_L = [quad((406, y), (426, y - 5), (446, y + 4)) for y in (186, 200, 214)]
LINES_R = [quad((464, y + 4), (484, y - 5), (504, y)) for y in (186, 200, 214)]


def book(d, P, pts, w):
    d.polygon(pts(quad((392, 170), (423, 160), (455, 176)) + [(455, 246)] + quad((455, 246), (423, 230), (392, 240))), fill=COVER)
    d.polygon(pts(quad((518, 170), (487, 160), (455, 176)) + [(455, 246)] + quad((455, 246), (487, 230), (518, 240))), fill=COVER_DARK)
    d.polygon(pts(LEFT), fill=PAGE); d.polygon(pts(RIGHT), fill=PAGE)
    d.line([P(455, 177), P(455, 239)], fill=PAGE_SHADE, width=w(3))              # the fold between the pages
    for ln in LINES_L + LINES_R:
        d.line(pts(ln), fill=INK, width=w(2.5))


def leaf(d, P, pts, w):
    d.polygon(pts(RIGHT), fill=PAGE)
    d.line([P(457, 178), P(457, 238)], fill=PAGE_SHADE, width=w(2))
    for ln in LINES_R:
        d.line(pts(ln), fill=INK, width=w(2.5))


# ---- the map (Map): folded paper, a river and two green places (the red route is drawn on it by app.js); the pin on its own
def map_(d, P, pts, w):
    rrect(d, P, w, 388, 138, 522, 232, 4, PAPER)
    d.rectangle([P(433, 139), P(477, 231)], fill=PAPER_SHADE)                     # the middle panel, in the fold's shade
    for x in (433, 477):
        d.line([P(x, 140), P(x, 230)], fill=FOLD, width=w(2))
    for (x, y, r) in ((412, 162, 11), (496, 158, 13)):
        d.ellipse([P(x - r, y - r), P(x + r, y + r)], fill=LAND)
        d.ellipse([P(x - r * .5, y - r * .1), P(x + r * .4, y + r * .6)], fill=LAND_DARK)
    river = [(392, 214)] + cubic((392, 214), (414, 204), (422, 220), (444, 208))[1:] + cubic((444, 208), (466, 196), (478, 178), (518, 188))[1:]
    d.line(pts(river), fill=WATER, width=w(7), joint='curve')


def pin(d, P, pts, w):
    body = cubic((0, 0), (-12, -16), (-16, -22), (-16, -30)) + [(16 * np.cos(a), -30 - 16 * np.sin(a)) for a in np.linspace(np.pi, 0, 24)] \
        + cubic((16, -30), (16, -22), (12, -16), (0, 0))
    d.polygon(pts(body), fill=PIN)
    d.polygon(pts([(0, 0)] + [(16 * np.cos(a), -30 - 16 * np.sin(a)) for a in np.linspace(-0.2, 0.9, 10)] + [(4, -14)]), fill=PIN_DARK)   # its shaded side
    d.ellipse([P(-6, -36), P(6, -24)], fill=(255, 250, 244))


# ---- the sticky note (Notebook); her heart is drawn on it by app.js
def note(d, P, pts, w):
    d.polygon(pts([(-25, -22), (25, -22), (25, 16)] + quad((25, 16), (22, 22), (12, 22)) + [(-25, 22)]), fill=NOTE)
    d.polygon(pts([(25, 16)] + quad((25, 16), (18, 14), (12, 22))), fill=NOTE_SHADE)   # a corner lifting
    d.rectangle([P(-25, -22), P(25, -15)], fill=NOTE_SHADE)                         # the sticky strip


# ---- the polaroid (Map), and the photo that comes up on it
def pola(d, P, pts, w):
    rrect(d, P, w, -26, -30, 26, 30, 2, POLA)
    d.rectangle([P(-26, 24), P(26, 30)], fill=POLA_SHADE)
    d.rectangle([P(-20, -24), P(20, 14)], fill=FILM)


def photo(d, P, pts, w):
    for i in range(38):                                                             # sky into sand
        t = i / 37
        c = tuple(int(SKY[j] + (SAND[j] - SKY[j]) * max(0, t - .45) / .55) for j in range(3))
        d.rectangle([P(-18, -22 + i * 34 / 38), P(18, -22 + (i + 1) * 34 / 38)], fill=c)   # a little inside the window
    d.ellipse([P(-13, -13), P(-2, -2)], fill=LIME)                                  # the two of them
    d.ellipse([P(1, -12), P(11, -2)], fill=CLEM)


# ---- a sparkle (Books)
def star(r):
    return [((r if i % 2 == 0 else r * .3) * np.cos(np.pi / 4 * i - np.pi / 2), (r if i % 2 == 0 else r * .3) * np.sin(np.pi / 4 * i - np.pi / 2)) for i in range(8)]


def spark(d, P, pts, w):
    d.polygon(pts(star(16)), fill=STAR_EDGE)
    d.polygon(pts(star(11)), fill=STAR)


# ---- the hearts that float up from them (hearts() in app.js), one picture for each of HEART_INK's colours
HEART_INK = ['#E4572E', '#F08A24', '#8DB83A', '#E87A8C']


def heart_shape(r):
    pts = []
    for k in range(72):
        t = 2 * math.pi * k / 72
        pts.append((r * math.sin(t) ** 3, -r / 16 * (13 * math.cos(t) - 5 * math.cos(2 * t) - 2 * math.cos(3 * t) - math.cos(4 * t)) + r * .1))
    return pts


def heart(ink):
    c = tuple(int(ink[i:i + 2], 16) for i in (1, 3, 5))
    def draw(d, P, pts, w):
        d.polygon(pts(heart_shape(11.5)), fill=tuple(int(v * .78) for v in c) + (255,))
        d.polygon(pts([(x * .78, y * .78 - .6) for x, y in heart_shape(11.5)]), fill=c + (255,))
    return draw


def main():
    os.makedirs(OUT, exist_ok=True)
    out = [
        thing('clap', (398, 150, 512, 230), 2, clap),
        thing('clap-top', (396, 126, 514, 152), 2, clap_top),
        thing('tv', (396, 84, 514, 228), 2, tv),
        thing('tv-glass', (401, 124, 495, 206), 2, tv_glass),
        thing('tv-shine', (414, 134, 432, 152), 2, tv_shine),
        thing('book', (392, 160, 518, 248), 2, book),
        thing('leaf', (455, 160, 512, 240), 2, leaf),
        thing('map', (388, 138, 522, 232), 2, map_),
        thing('pin', (-16, -46, 16, 0), 2, pin),
        thing('note', (-25, -22, 25, 22), 1.5, note),
        thing('pola', (-26, -30, 26, 30), 1.5, pola),
        thing('photo', (-18, -22, 18, 12), 1.5, photo),
        thing('spark', (-16, -16, 16, 16), 1.5, spark),
        *[thing(f'heart-{i}', (-12, -12, 12, 12), 4, heart(ink)) for i, ink in enumerate(HEART_INK)],
    ]
    for name, (x, y, wd, ht) in out:
        print(f'{name}: x {x:g} y {y:g} width {wd:g} height {ht:g}')


if __name__ == '__main__':
    main()
