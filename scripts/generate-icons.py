import os
import sys
from PIL import Image, ImageFilter, ImageChops

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_DIR = os.path.dirname(SCRIPT_DIR)
ASSETS_DIR = os.path.join(PROJECT_DIR, 'assets')
ICONS_DIR = os.path.join(ASSETS_DIR, 'icons')
os.makedirs(ICONS_DIR, exist_ok=True)

USER_UPLOAD = r"C:/Users/danil/.gemini/antigravity/brain/36e41b13-2656-489e-b9fa-0a0204fa5264/.user_uploaded/media_1795951789507_7636e1e9.webp"

if os.path.exists(USER_UPLOAD):
    source_path = USER_UPLOAD
else:
    source_path = os.path.join(ASSETS_DIR, 'turbodown-logo.png')

base_img = Image.open(source_path).convert('RGBA')
# Normaliza para quadrado com padding (icones ficam melhores)
w0, h0 = base_img.size
side = max(w0, h0)
if w0 != h0:
    canvas = Image.new('RGBA', (side, side), (0, 0, 0, 0))
    canvas.paste(base_img, ((side - w0) // 2, (side - h0) // 2))
    base_img = canvas

r, g, b, a = base_img.split()
rgb = Image.merge('RGB', (r, g, b))
hsv = rgb.convert('HSV')
h, s, v = hsv.split()
alpha = a

ico_sizes = [(16,16), (24,24), (32,32), (48,48), (64,64), (128,128), (256,256)]
W, H = base_img.size


def colorize(shift=0, desaturate=False):
    """Aplica rotacao de matiz (ou dessaturacao) no logo, mantendo alpha."""
    if desaturate:
        new_hsv = Image.merge('HSV', (h, s.point(lambda p: 0), v))
    else:
        new_h = h.point(lambda p: (p + shift) % 256)
        new_hsv = Image.merge('HSV', (new_h, s, v))
    new_rgb = new_hsv.convert('RGB')
    return Image.merge('RGBA', (*new_rgb.split(), alpha))


def apply_neon(img):
    """Halo luminoso atras do logo."""
    glow = img.filter(ImageFilter.GaussianBlur(18))
    ga = glow.split()[3].point(lambda p: min(255, int(p * 1.8)))
    glow.putalpha(ga)
    canvas = glow.copy()
    canvas.paste(img, (0, 0), img)
    # segunda camada de glow mais apertada para efeito neon
    glow2 = img.filter(ImageFilter.GaussianBlur(6))
    ga2 = glow2.split()[3].point(lambda p: min(255, int(p * 1.4)))
    glow2.putalpha(ga2)
    canvas = Image.alpha_composite(canvas, glow2)
    canvas.paste(img, (0, 0), img)
    return canvas


def apply_glossy3d(img):
    """Brilho glossy vertical + sombra projetada (fake-3D)."""
    # Sombra projetada
    sil = Image.new('RGBA', img.size, (0, 0, 0, 0))
    sil.putalpha(alpha.point(lambda p: int(p * 0.55)))
    shadow = sil.filter(ImageFilter.GaussianBlur(10))
    ox, oy = int(W * 0.03), int(H * 0.045)
    canvas = Image.new('RGBA', (W + ox * 2, H + oy * 2), (0, 0, 0, 0))
    canvas.paste(shadow, (ox, oy), shadow)
    canvas.paste(img, (ox, oy), img)

    # Gloss: gradiente branco no topo fading para baixo
    grad = Image.new('L', (1, H))
    grad.putdata([max(0, 110 - int(i * 110 / H)) for i in range(H)])
    grad = grad.resize((W, H))
    gloss = Image.new('RGBA', img.size, (255, 255, 255, 255))
    gloss.putalpha(grad)
    canvas.paste(gloss, (ox, oy), gloss)
    return canvas


def apply_huegrad(img, h0, h1):
    """Logo multicolorido: matiz varia verticalmente, luminosidade original preservada."""
    gray = rgb.convert('L')
    # gradiente de matiz de h0 (topo) a h1 (base), HSV full sat/val — em baixa res + resize
    gw = max(2, W // 8)
    small = Image.new('HSV', (gw, H))
    px = small.load()
    for y in range(H):
        hv = int(h0 + (h1 - h0) * y / max(1, H - 1)) % 256
        for x in range(gw):
            px[x, y] = (hv, 255, 255)
    grad_img = small.resize((W, H), Image.BILINEAR)
    grad_rgb = grad_img.convert('RGB')
    # preserva shading do logo: multiplicado por luminancia mapeada 70..255
    shade = gray.point(lambda p: int(70 + 185 * p / 255))
    shaded = ImageChops.multiply(grad_rgb, Image.merge('RGB', (shade, shade, shade)))
    return Image.merge('RGBA', (*shaded.split(), alpha))


def apply_mono(img, level):
    """Monocromatico: level=255 branco, level=30 quase preto."""
    mono = Image.new('RGB', (W, H), (level, level, level))
    return Image.merge('RGBA', (*mono.split(), alpha))


def apply_pixel(img, factor=9):
    """Pixel art: reduz drasticamente e amplia com NEAREST."""
    small = img.resize((max(8, W // factor), max(8, H // factor)), Image.NEAREST)
    return small.resize((W, H), Image.NEAREST)


VARIANTS = [
    # --- Cores classicas (existentes) ---
    {'id': 'blue',    'name': 'Azul Cyber',       'shift': 0,   'style': 'color'},
    {'id': 'purple',  'name': 'Roxo Neon',        'shift': 44,  'style': 'color'},
    {'id': 'pink',    'name': 'Rosa Choque',      'shift': 72,  'style': 'color'},
    {'id': 'red',     'name': 'Vermelho Ruby',    'shift': 104, 'style': 'color'},
    {'id': 'orange',  'name': 'Laranja Solar',    'shift': 130, 'style': 'color'},
    {'id': 'green',   'name': 'Verde Esmeralda',  'shift': 197, 'style': 'color'},
    {'id': 'cyan',    'name': 'Ciano Aqua',       'shift': 233, 'style': 'color'},
    {'id': 'silver',  'name': 'Prata Metalico',   'shift': 0,   'style': 'color', 'desat': True},
    # --- Novas cores ---
    {'id': 'gold',    'name': 'Dourado Real',     'shift': 42,  'style': 'color'},
    {'id': 'lime',    'name': 'Verde Limao',      'shift': 185, 'style': 'color'},
    {'id': 'indigo',  'name': 'Indigo Royal',     'shift': 165, 'style': 'color'},
    {'id': 'magenta', 'name': 'Magenta Neon',     'shift': 220, 'style': 'color'},
    # --- Estilos especiais ---
    {'id': 'neon-cyan',    'name': 'Neon Ciano',      'shift': 233, 'style': 'neon'},
    {'id': 'neon-purple',  'name': 'Neon Roxo',       'shift': 44,  'style': 'neon'},
    {'id': 'neon-pink',    'name': 'Neon Rosa',       'shift': 72,  'style': 'neon'},
    {'id': '3d-blue',      'name': '3D Azul',         'shift': 0,   'style': 'glossy3d'},
    {'id': '3d-purple',    'name': '3D Roxo',         'shift': 44,  'style': 'glossy3d'},
    {'id': '3d-red',       'name': '3D Rubi',         'shift': 104, 'style': 'glossy3d'},
    {'id': 'grad-ocean',   'name': 'Oceano',          'style': 'huegrad', 'h0': 200, 'h1': 250},
    {'id': 'grad-sunset',  'name': 'Por do Sol',      'style': 'huegrad', 'h0': 8,   'h1': 150},
    {'id': 'grad-candy',   'name': 'Algodao Doce',    'style': 'huegrad', 'h0': 140, 'h1': 230},
    {'id': 'mono-white',   'name': 'Branco Puro',     'style': 'mono', 'level': 255},
    {'id': 'mono-black',   'name': 'Preto Grafite',   'style': 'mono', 'level': 35},
    {'id': 'pixel-blue',   'name': 'Pixel Art',       'shift': 0,   'style': 'pixel'},
]

for item in VARIANTS:
    vid = item['id']
    style = item.get('style', 'color')

    if style == 'color':
        out = colorize(item.get('shift', 0), item.get('desat', False))
    elif style == 'neon':
        out = apply_neon(colorize(item.get('shift', 0)))
    elif style == 'glossy3d':
        out = apply_glossy3d(colorize(item.get('shift', 0)))
    elif style == 'huegrad':
        out = apply_huegrad(None, item['h0'], item['h1'])
    elif style == 'mono':
        out = apply_mono(None, item['level'])
    elif style == 'pixel':
        out = apply_pixel(colorize(item.get('shift', 0)))
    else:
        out = colorize(0)

    # estilos com canvas expandido (sombra 3D) precisam de trim do alpha vazio
    bbox = out.split()[3].getbbox()
    if bbox:
        out = out.crop(bbox)

    png_path = os.path.join(ICONS_DIR, f"logo-{vid}.png")
    out.save(png_path, format="PNG")

    # ICO precisa ser quadrado >=256px: centraliza em canvas quadrado
    iw, ih = out.size
    side = max(iw, ih)
    square = Image.new('RGBA', (side, side), (0, 0, 0, 0))
    square.paste(out, ((side - iw) // 2, (side - ih) // 2), out)

    ico_path = os.path.join(ICONS_DIR, f"icon-{vid}.ico")
    square.save(ico_path, format="ICO", sizes=ico_sizes)

    if vid == 'blue':
        out.save(os.path.join(ASSETS_DIR, 'turbodown-logo.png'), format="PNG")
        square.save(os.path.join(ASSETS_DIR, 'icon.ico'), format="ICO", sizes=ico_sizes)

    print(f"OK: {vid} ({item['name']}) [{style}]")

print("All icon variants generated successfully!")
