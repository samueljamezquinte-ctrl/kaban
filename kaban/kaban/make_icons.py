"""Draws the app icons and iPhone splash screens. Needs Pillow."""
from PIL import Image, ImageDraw
GREEN, CREAM = (62, 107, 82), (247, 246, 242)

def mark(size, bg=GREEN, fg=CREAM):
    s = 1024
    im = Image.new('RGB', (s, s), bg)
    d = ImageDraw.Draw(im)
    d.rounded_rectangle([232, 330, 792, 760], 70, outline=fg, width=52)   # chest
    d.line([232, 480, 792, 480], fill=fg, width=44)                        # lid seam
    d.rounded_rectangle([462, 440, 562, 570], 28, fill=fg)                 # clasp
    d.arc([342, 190, 682, 480], 200, 340, fill=fg, width=44)               # lid curve
    return im.resize((size, size), Image.LANCZOS)

for n, name in [(192, 'icon-192'), (512, 'icon-512'), (180, 'apple-touch-icon')]:
    mark(n).save(f'public/icons/{name}.png')

for w, h in [(750, 1334), (1125, 2436), (1170, 2532), (1179, 2556), (1206, 2622),
             (1284, 2778), (1290, 2796), (1320, 2868), (828, 1792), (1242, 2688)]:
    im = Image.new('RGB', (w, h), CREAM)
    s = w // 4
    icon = mark(s)
    m = Image.new('L', (s, s), 0)
    ImageDraw.Draw(m).rounded_rectangle([0, 0, s - 1, s - 1], s // 5, fill=255)
    im.paste(icon, ((w - s) // 2, (h - s) // 2), m)
    im.save(f'public/splash/{w}x{h}.png', optimize=True)
