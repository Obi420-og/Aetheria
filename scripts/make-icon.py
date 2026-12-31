#!/usr/bin/env python3
"""Generate the Aetheria app icon (build/icon.png) procedurally with Pillow."""
from PIL import Image, ImageDraw, ImageFilter, ImageChops
import math, random

S = 1024
SS = 2
W = S * SS
rng = random.Random(7)

def col(hexstr, a=255):
    h = hexstr.lstrip('#')
    return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16), a)

def scale(points):
    return [(x * SS, y * SS) for x, y in points]

# --- Rounded-square background with a soft radial glow ---------------------
bg = Image.new('RGBA', (W, W), (0, 0, 0, 0))
px = bg.load()
cx = cy = W / 2
for y in range(W):
    for x in range(W):
        dx, dy = (x - cx) / (W / 2), (y - cy) / (W / 2)
        r = min(1.0, math.sqrt(dx * dx + dy * dy))
        # navy center, near-black rim
        rr = int(9 + 6 * (1 - r))
        gg = int(15 + 16 * (1 - r))
        bb = int(34 + 40 * (1 - r))
        px[x, y] = (rr, gg, bb, 255)

mask = Image.new('L', (W, W), 0)
ImageDraw.Draw(mask).rounded_rectangle([18 * SS, 18 * SS, (S - 18) * SS, (S - 18) * SS], radius=210 * SS, fill=255)
bg.putalpha(mask)

# --- Rift halo and crystal glow --------------------------------------------
glow = Image.new('RGBA', (W, W), (0, 0, 0, 0))
gd = ImageDraw.Draw(glow)
gd.ellipse([170 * SS, 250 * SS, 854 * SS, 900 * SS], fill=col('#67f2ff', 70))
gd.ellipse([300 * SS, 330 * SS, 724 * SS, 830 * SS], fill=col('#b37bff', 80))
glow = glow.filter(ImageFilter.GaussianBlur(110 * SS))
bg = Image.alpha_composite(bg, glow)

# --- Orbit rings ------------------------------------------------------------
rings = Image.new('RGBA', (W, W), (0, 0, 0, 0))
rd = ImageDraw.Draw(rings)
for k, alpha in ((1.0, 80), (0.72, 45)):
    bbox = [512 - 390 * k, 540 - 150 * k, 512 + 390 * k, 540 + 150 * k]
    rd.ellipse([v * SS for v in bbox], outline=col('#67f2ff', alpha), width=int(5 * k * SS))
rings = rings.rotate(-24, resample=Image.BICUBIC, center=(512 * SS, 540 * SS))
bg = Image.alpha_composite(bg, rings)

# --- Crystals --------------------------------------------------------------
def crystal_poly(cx, cy, w, h, lean=0.0):
    return [(cx + lean * h, cy - h), (cx - w, cy - h * 0.05), (cx - w * 0.35, cy + h), (cx + w * 0.2, cy + h * 0.86), (cx + w, cy - h * 0.1)]

# back shards
shard_layer = Image.new('RGBA', (W, W), (0, 0, 0, 0))
sd = ImageDraw.Draw(shard_layer)
sd.polygon(scale(crystal_poly(330, 610, 78, 240, -0.20)), fill=col('#6a45c8', 190))
sd.polygon(scale(crystal_poly(706, 620, 70, 215, 0.22)), fill=col('#3b8fba', 185))
shard_layer = shard_layer.filter(ImageFilter.GaussianBlur(2 * SS))
bg = Image.alpha_composite(bg, shard_layer)

# main crystal: glow first
def make_glow(layer, radius):
    return layer.filter(ImageFilter.GaussianBlur(radius * SS))

main = Image.new('RGBA', (W, W), (0, 0, 0, 0))
md = ImageDraw.Draw(main)
main_poly = crystal_poly(512, 542, 168, 348)
md.polygon(scale(main_poly), fill=col('#67f2ff', 255))
# facets
left_facet = [(512, 194), (344, 524), (438, 880), (512, 880)]
right_facet = [(512, 194), (680, 517), (590, 880), (512, 880)]
md.polygon(scale(left_facet), fill=col('#2ac7e6', 255))
md.polygon(scale(right_facet), fill=col('#1c6fa7', 255))
md.polygon(scale([(512, 194), (438, 880), (512, 830), (512, 520)]), fill=col('#85fbff', 255))
md.polygon(scale([(512, 194), (512, 520), (680, 517)]), fill=col('#c5ffff', 255))
md.line(scale([(512, 220), (360, 500), (448, 840)]), fill=(255, 255, 255, 210), width=7 * SS)
md.line(scale([(512, 220), (650, 500), (575, 830)]), fill=col('#e6ffff', 190), width=3 * SS)
md.polygon(scale([(512, 80), (534, 128), (512, 166), (490, 128)]), fill=col('#e9ffff', 240))

halo = main.copy().filter(ImageFilter.GaussianBlur(26 * SS))
# create cyan halo by tinting alpha
halo_rgb = Image.new('RGBA', (W, W), col('#67f2ff', 0))
halo_rgb.putalpha(halo.getchannel('A').point(lambda a: int(a * 0.55)))
bg = Image.alpha_composite(bg, halo_rgb)
bg = Image.alpha_composite(bg, main)

# --- Sparkles ---------------------------------------------------------------
spark = Image.new('RGBA', (W, W), (0, 0, 0, 0))
spd = ImageDraw.Draw(spark)
for _ in range(42):
    x, y = rng.uniform(100, 924) * SS, rng.uniform(80, 944) * SS
    if (x / SS - 512) ** 2 + (y / SS - 540) ** 2 < 350 ** 2:
        continue
    r = rng.uniform(1.2, 4.0) * SS
    colr = col(rng.choice(['#b7fdff', '#c9a8ff', '#ffffff']), rng.randint(90, 220))
    spd.ellipse([x - r, y - r, x + r, y + r], fill=colr)
spark = spark.filter(ImageFilter.GaussianBlur(1.2 * SS))
bg = Image.alpha_composite(bg, spark)

# --- Border -----------------------------------------------------------------
border = Image.new('RGBA', (W, W), (0, 0, 0, 0))
bd = ImageDraw.Draw(border)
bd.rounded_rectangle([18 * SS, 18 * SS, (S - 18) * SS, (S - 18) * SS], radius=210 * SS, outline=col('#67f2ff', 150), width=8 * SS)
bd.rounded_rectangle([40 * SS, 40 * SS, (S - 40) * SS, (S - 40) * SS], radius=190 * SS, outline=col('#b37bff', 70), width=3 * SS)
bg = Image.alpha_composite(bg, border)

# --- Final downsample --------------------------------------------------------
bg = bg.resize((S, S), Image.LANCZOS)
bg.save('build/icon.png')
print('Wrote build/icon.png', bg.size)
