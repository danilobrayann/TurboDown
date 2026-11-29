import os
import sys
from PIL import Image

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
r, g, b, a = base_img.split()
rgb = Image.merge('RGB', (r, g, b))
hsv = rgb.convert('HSV')
h, s, v = hsv.split()

VARIANTS = [
    {
        'id': 'blue',
        'name': 'Azul Cyber',
        'primary': '#00b4d8',
        'shift': 0,
        'silver': False
    },
    {
        'id': 'purple',
        'name': 'Roxo Neon',
        'primary': '#a855f7',
        'shift': 44,
        'silver': False
    },
    {
        'id': 'pink',
        'name': 'Rosa Choque',
        'primary': '#ec4899',
        'shift': 72,
        'silver': False
    },
    {
        'id': 'red',
        'name': 'Vermelho Carmesim',
        'primary': '#ef4444',
        'shift': 104,
        'silver': False
    },
    {
        'id': 'orange',
        'name': 'Laranja Solar',
        'primary': '#f97316',
        'shift': 130,
        'silver': False
    },
    {
        'id': 'green',
        'name': 'Verde Esmeralda',
        'primary': '#10b981',
        'shift': 197,
        'silver': False
    },
    {
        'id': 'cyan',
        'name': 'Ciano Aqua',
        'primary': '#06b6d4',
        'shift': 233,
        'silver': False
    },
    {
        'id': 'silver',
        'name': 'Prata Metálico',
        'primary': '#94a3b8',
        'shift': 0,
        'silver': True
    }
]

ico_sizes = [(16,16), (24,24), (32,32), (48,48), (64,64), (128,128), (256,256)]

for item in VARIANTS:
    vid = item['id']
    if item['silver']:
        new_s = s.point(lambda p: 0)
        new_hsv = Image.merge('HSV', (h, new_s, v))
    else:
        shift = item['shift']
        new_h = h.point(lambda p: (p + shift) % 256)
        new_hsv = Image.merge('HSV', (new_h, s, v))

    new_rgb = new_hsv.convert('RGB')
    new_rgba = Image.merge('RGBA', (*new_rgb.split(), a))

    # Save PNG in icons/
    png_path = os.path.join(ICONS_DIR, f"logo-{vid}.png")
    new_rgba.save(png_path, format="PNG")

    # Save ICO in icons/
    ico_path = os.path.join(ICONS_DIR, f"icon-{vid}.ico")
    new_rgba.save(ico_path, format="ICO", sizes=ico_sizes)

    # If blue, also update default assets/turbodown-logo.png and assets/icon.ico
    if vid == 'blue':
        main_png = os.path.join(ASSETS_DIR, 'turbodown-logo.png')
        main_ico = os.path.join(ASSETS_DIR, 'icon.ico')
        new_rgba.save(main_png, format="PNG")
        new_rgba.save(main_ico, format="ICO", sizes=ico_sizes)

    print(f"OK: {vid} ({item['name']}) -> {png_path} & {ico_path}")

print("All icon variants generated successfully!")
