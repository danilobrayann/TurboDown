#!/usr/bin/env python3
"""Gera variacoes de cor dos mascotes do TurboDown (assets/mascote -> assets/mascote/variacoes).

Para cada mascote, detecta o matiz dominante e rotaciona o matiz (HSV) para
atingir cada cor alvo da paleta. Transparencia e detalhes escuros sao preservados.
"""
import os
import sys
import unicodedata
from PIL import Image

BASE = os.path.join(os.path.dirname(__file__), '..', 'assets', 'mascote')
# uso: generate-mascot-variations.py [pasta_origem] [pasta_saida] [max_px]
# padrao: mascotes originais -> variacoes/ a 640px
SRC_DIR = os.path.abspath(sys.argv[1]) if len(sys.argv) > 1 else os.path.join(BASE, '')
OUT_DIR = os.path.abspath(sys.argv[2]) if len(sys.argv) > 2 else os.path.join(SRC_DIR, 'variacoes')
MAX_SIZE = int(sys.argv[3]) if len(sys.argv) > 3 else 640

# matiz alvo em graus (0-360) -> nome do arquivo
PALETTE = {
    'azul': 220,
    'celeste': 195,
    'ciano': 175,
    'verde': 140,
    'lima': 90,
    'amarelo': 55,
    'mostarda': 40,
    'laranja': 25,
    'coral': 10,
    'vermelho': 355,
    'vinho': 340,
    'rosa': 330,
    'magenta': 315,
    'roxo': 270,
    'violeta': 285,
}


def slugify(name):
    norm = unicodedata.normalize('NFKD', name).encode('ascii', 'ignore').decode('ascii')
    return norm.lower().replace(' ', '-')


def dominant_hue(img):
    """Matiz medio ponderado pela saturacao (amostra 1 a cada 8 px, ignora transparente)."""
    rgba = img.convert('RGBA')
    hsv = rgba.convert('HSV')
    alpha = rgba.getchannel('A')
    step = 8
    data = hsv.load()
    adata = alpha.load()
    import math
    cx = cy = 0.0
    sum_w = 0.0
    for y in range(0, hsv.size[1], step):
        for x in range(0, hsv.size[0], step):
            if adata[x, y] < 128:
                continue
            h, s, v = data[x, y]
            if s < 40 or v < 30:
                continue
            deg = h * 360.0 / 255.0
            rad = math.radians(deg)
            wt = s / 255.0
            cx += math.cos(rad) * wt
            cy += math.sin(rad) * wt
            sum_w += wt
    if sum_w == 0:
        return 200.0  # fallback: azul
    return math.degrees(math.atan2(cy, cx)) % 360.0


def shift_hue(img, delta_deg):
    """Rotaciona o canal H do HSV por delta_deg (wraparound 0-255), preserva alpha."""
    rgba = img.convert('RGBA')
    alpha = rgba.getchannel('A')
    hsv = rgba.convert('HSV')
    h, s, v = hsv.split()
    shift = int(round(delta_deg * 255.0 / 360.0)) % 256
    lut = [(i + shift) % 256 for i in range(256)]
    h2 = h.point(lut)
    out = Image.merge('HSV', (h2, s, v)).convert('RGB')
    out.putalpha(alpha)
    return out


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    srcs = [f for f in sorted(os.listdir(SRC_DIR)) if f.lower().endswith('.png')]
    if not srcs:
        print('Nenhum PNG em', SRC_DIR)
        return 1
    for fname in srcs:
        path = os.path.join(SRC_DIR, fname)
        img = Image.open(path)
        if img.mode != 'RGBA':
            img = img.convert('RGBA')
        w, h = img.size
        scale = MAX_SIZE / max(w, h)
        if scale < 1:
            img = img.resize((round(w * scale), round(h * scale)), Image.LANCZOS)
        base = slugify(os.path.splitext(fname)[0])
        hue0 = dominant_hue(img)
        print(f'{fname}: matiz dominante {hue0:.0f}°')
        for cor, alvo in PALETTE.items():
            delta = (alvo - hue0 + 180) % 360 - 180  # menor rotacao
            out = shift_hue(img, delta)
            out_path = os.path.join(OUT_DIR, f'{base}-{cor}.webp')
            out.save(out_path, 'WEBP', quality=88, method=6)
            print(f'  -> {cor} (delta {delta:+.0f}°)  {os.path.getsize(out_path)//1024} KB')
    return 0


if __name__ == '__main__':
    sys.exit(main())
