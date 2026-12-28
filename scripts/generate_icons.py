from PIL import Image, ImageDraw, ImageFont
import os

OUT = os.path.join(os.path.dirname(__file__), '..', 'public')
os.makedirs(OUT, exist_ok=True)

FONT_CANDIDATES = [
    r'C:\Windows\Fonts\segoeuib.ttf',
    r'C:\Windows\Fonts\arialbd.ttf',
    r'C:\Windows\Fonts\bahnschrift.ttf',
]


def load_font(size):
    for p in FONT_CANDIDATES:
        if os.path.exists(p):
            try:
                return ImageFont.truetype(p, size)
            except Exception:
                pass
    return ImageFont.load_default()


def make_icon(size, rounded=True, text=True):
    scale = size / 512
    img = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    # fondo verde bosque
    if rounded:
        d.rounded_rectangle([0, 0, size, size], radius=int(112 * scale), fill=(16, 59, 45, 255))
    else:
        d.rectangle([0, 0, size, size], fill=(16, 59, 45, 255))
    # plate crema
    px0, py0, px1, py1 = int(56 * scale), int(140 * scale), int(456 * scale), int(372 * scale)
    d.rounded_rectangle([px0, py0, px1, py1], radius=int(40 * scale), fill=(246, 242, 230, 255))
    # franja lima arriba
    d.rounded_rectangle([px0, py0, px1, py0 + int(58 * scale)], radius=int(28 * scale), fill=(216, 243, 109, 255))
    d.rectangle([px0, py0 + int(30 * scale), px1, py0 + int(58 * scale)], fill=(216, 243, 109, 255))
    # perforaciones tipo chapa patente
    for cx in (int(94 * scale), int(418 * scale)):
        d.ellipse([cx - int(11 * scale), py0 + int(26 * scale), cx + int(11 * scale), py0 + int(48 * scale)],
                  fill=(16, 59, 45, 255))
    if text:
        font_big = load_font(int(122 * scale))
        # KLN
        d.text((int(64 * scale), int(212 * scale)), 'KLN', fill=(16, 59, 45, 255), font=font_big)
        # 989 a la derecha
        bbox = d.textbbox((0, 0), '989', font=font_big)
        w = bbox[2] - bbox[0]
        d.text((int(456 * scale) - w, int(212 * scale)), '989', fill=(16, 59, 45, 255), font=font_big)
    # detalle inferior: acento
    d.rounded_rectangle([int(190 * scale), int(410 * scale), int(322 * scale), int(426 * scale)],
                        radius=int(8 * scale), fill=(216, 243, 109, 255))
    return img


# iconos PWA
make_icon(192).save(os.path.join(OUT, 'icon-192.png'))
make_icon(512).save(os.path.join(OUT, 'icon-512.png'))
make_icon(180, rounded=False, text=True).resize((180, 180), Image.LANCZOS).save(os.path.join(OUT, 'apple-touch-icon.png'))
print('icons created in', OUT)
