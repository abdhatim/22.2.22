"""The app icon: her drawing of the two cats in a heart (icon-cats.jpg), on the app's cream, as icon.png (512 x 512).
Run from the repo:  python3 art/source/icon.py [full|tails|heart]   (default: tails)
  full   the whole drawing, tails and all, small
  tails  the tails cut where they leave the frame, so the cats and the heart are bigger
  heart  the heart and their faces only
The white paper becomes the cream of the page (multiplied, so the crayon keeps its grain). Needs Pillow.
After changing the icon, bump icon.png?v= in index.html, manifest.webmanifest and sw.js."""
import sys
from PIL import Image, ImageChops

CREAM = (242, 236, 225)   # manifest background_color, #F2ECE1
SIZE = 512
CROPS = {   # boxes in the source drawing (1162 x 1610): left, top, right, bottom
    'full': (59, 34, 1090, 1460),
    'tails': (40, 330, 1110, 1470),
    'heart': (120, 560, 1050, 1340),
}


def make(kind):
    src = Image.open('art/source/icon-cats.jpg').convert('RGB')
    l, t, r, b = CROPS[kind]
    side = max(r - l, b - t)
    cx, cy = (l + r) / 2, (t + b) / 2
    # a square around the crop, with room for the rounded corners a phone cuts off
    side = int(side / (0.86 if kind == 'full' else 0.92))
    box = (int(cx - side / 2), int(cy - side / 2), int(cx + side / 2), int(cy + side / 2))
    sq = Image.new('RGB', (side, side), (255, 255, 255))
    sq.paste(src.crop(box), (0, 0))
    # outside the source, crop() gives black: paint those parts white before the cream goes on
    px0, py0 = max(0, -box[0]), max(0, -box[1])
    px1, py1 = min(side, src.width - box[0]), min(side, src.height - box[1])
    mask = Image.new('L', (side, side), 255)
    mask.paste(0, (px0, py0, px1, py1))
    sq.paste((255, 255, 255), (0, 0), mask)
    # lift the scanner's near-white to pure white, so the background is one even cream
    sq = sq.point(lambda v: min(255, int(v * 255 / 246)))
    sq = ImageChops.multiply(sq, Image.new('RGB', sq.size, CREAM))
    return sq.resize((SIZE, SIZE), Image.LANCZOS)


if __name__ == '__main__':
    kind = sys.argv[1] if len(sys.argv) > 1 else 'tails'
    out = sys.argv[2] if len(sys.argv) > 2 else 'icon.png'
    make(kind).save(out, optimize=True)
    print('wrote', out, f'({kind})')
