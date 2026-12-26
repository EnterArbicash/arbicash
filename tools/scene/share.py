# The picture shown when someone shares a link: python3 share.py (reads and writes web/img). Needs Pillow and fontTools.
import io, os
from fontTools.ttLib import TTFont
from PIL import Image, ImageDraw, ImageFont
R = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../web/'); W, H = 1200, 630
t = TTFont(R + 'fonts/archivo-var.woff2'); t.flavor = None; raw = io.BytesIO(); t.save(raw)
def font(px): f = ImageFont.truetype(io.BytesIO(raw.getvalue()), px * 2); f.set_variation_by_axes([400]); return f
im = Image.open(R + 'img/range.webp').convert('RGB'); mask = Image.open(R + 'img/sky.webp').split()[3]; s = 2 * W / im.width
im = im.resize((2 * W, round(im.height * s)), Image.LANCZOS); mask = mask.resize(im.size, Image.LANCZOS); lo = round(im.height * .292)
sky = mask.point(lambda v: 255 if v > 127 else 0); none = Image.new('L', im.size, 0)
for y, tone in ((lo, (63, 227, 164)), (lo - 110, (255, 138, 60))): # green for the cheapest pool, orange for the dearest, fading to white as on the page
    line = none.copy(); ImageDraw.Draw(line).rectangle((0, y, im.width, y + 2), fill=255)
    fade = Image.new('RGB', (im.width, 1)); fade.putdata([tuple(round(c + (255 - c) * max(0, x / im.width - .46) / .54) for c in tone) for x in range(im.width)])
    im.paste(fade.resize(im.size), (0, 0), Image.composite(line, none, sky))
im = im.crop((0, 0, 2 * W, 2 * H)); d = ImageDraw.Draw(im); y = 96
for row in ('Two prices.', 'One stock.'):
    x = 88; f = font(84)
    for c in row: d.text((x, y), c, font=f, fill='white'); x += f.getlength(c) - 5
    y += 166
d.text((90, 2 * H - 116), 'arbicash.de', font=font(24), fill='white')
im.resize((W, H), Image.LANCZOS).save(R + 'img/share.jpg', quality=88, optimize=True, progressive=True)
