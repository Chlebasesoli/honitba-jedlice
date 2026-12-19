"""Připraví data pro 3D mapu honitby z podkladů ČÚZK (DMR 5G, DMP 1G, ortofoto, ZABAGED, Geonames).

Vstup:  stažené dlaždice v DATA (viz fetch.py, vec.py)
Výstup: web/data/*  (terrain.png, trees.bin, map.jpg, orto.jpg, vectors.json, meta.json)

Souřadnice ve výstupu: lokální metry, x = východ od X0, y = sever od Y0 (S-JTSK / EPSG:5514).
"""
import json, os, sys, math
import numpy as np
import tifffile
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage as ndi
from shapely.geometry import shape, mapping
from shapely.ops import transform as shp_transform

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from box import X0, Y0, SIZE, N, TILE, DATA as _D
DATA = sys.argv[1] if len(sys.argv) > 1 else _D
OUT = os.path.join(os.path.dirname(__file__), '..', 'web', 'data')
os.makedirs(OUT, exist_ok=True)
Image.MAX_IMAGE_PIXELS = None

TEX = 4096     # textura podkladu (px)
GRID = 4       # krok výškové mřížky pro web (m)

def mosaic(prefix, px_per_tile):
    full = np.zeros((N * px_per_tile, N * px_per_tile), np.float32)
    for i in range(N):          # i = řada od jihu
        for j in range(N):      # j = sloupec od západu
            a = tifffile.imread(f'{DATA}/{prefix}_{i}_{j}.tif').astype(np.float32)
            r0 = (N - 1 - i) * px_per_tile   # obrázek: řádek 0 = sever
            full[r0:r0 + px_per_tile, j * px_per_tile:(j + 1) * px_per_tile] = a
    return full

print('mozaika výšek…')
dtm = mosaic('dmr5g', TILE)
dsm = mosaic('dmp1g', TILE)
valid = (dtm > 0) & (dsm > 0)
print('platných pixelů', valid.mean())

# Vyplnění oblasti mimo ČR (Rakousko) – nejbližší hodnota + vyhlazení, ať terén nemá útes
# vícestupňová normalizovaná konvoluce (bez pruhů, které dělalo „nejbližší hodnota“)
K = 4
vs = valid[::K, ::K].astype(np.float32); ds = np.where(valid, dtm, 0)[::K, ::K]
fill = np.full_like(ds, float(dtm[valid].mean())); have = np.zeros_like(ds, bool)
for sg in (1200, 400, 160, 64, 24, 8):
    wsum = ndi.gaussian_filter(vs, sg / K); val = ndi.gaussian_filter(ds, sg / K) / np.maximum(wsum, 1e-6)
    ok = wsum > 0.02
    fill = np.where(ok, val, fill); have |= ok
fill = ndi.zoom(fill, K, order=1)[:dtm.shape[0], :dtm.shape[1]]
dist = ndi.distance_transform_edt(~valid)
w = np.clip(dist / 40.0, 0, 1)
idx = ndi.distance_transform_edt(~valid, return_distances=False, return_indices=True)
dtm_f = np.where(valid, dtm, dtm[tuple(idx)] * (1 - w) + fill * w)
chm = np.where(valid, np.clip(dsm - dtm, 0, 60), 0).astype(np.float32)

# ---------- stromy ----------
# DMP 1G je vyhlazený povrch – jednotlivé koruny v něm nejsou rozlišitelné. Stromy proto
# rozmísťujeme podle skutečné výšky porostu (CHM): rozestup roste s výškou stromů,
# výška každého stromu = lokální maximum CHM v jeho okolí, druh podle barvy ortofota.
print('stromy…')
rng = np.random.default_rng(42)
chm_top = ndi.maximum_filter(chm, size=3)
CELL = 2.0
gx, gy = np.meshgrid(np.arange(0, SIZE, CELL), np.arange(0, SIZE, CELL))
px = gx + rng.random(gx.shape) * CELL; py = gy + rng.random(gy.shape) * CELL   # pixel souřadnice (řádek 0 = sever)
ix = np.clip(px.astype(int), 0, SIZE - 1); iy = np.clip(py.astype(int), 0, SIZE - 1)
h_at = chm_top[iy, ix]; v_at = valid[iy, ix]
spacing = np.clip(2.2 + 0.18 * h_at, 2.5, 7.5)
prob = (CELL * CELL) / (spacing ** 2)
keep = (h_at >= 2.5) & v_at & (rng.random(h_at.shape) < prob)
xs = px[keep]; ys = py[keep]; hs = h_at[keep] * (0.88 + 0.12 * rng.random(keep.sum())); sp = spacing[keep]
print('stromů', len(xs))

# barva z ortofota (0,5 m => 2x)
print('ortofoto…')
OPX = 2600
orto = Image.new('RGB', (N * OPX, N * OPX), (255, 255, 255))
for i in range(N):
    for j in range(N):
        t = Image.open(f'{DATA}/orto_{i}_{j}.jpg').convert('RGB')
        orto.paste(t, (j * OPX, (N - 1 - i) * OPX))
oa = np.asarray(orto)
o_small = ndi.uniform_filter(oa.astype(np.float32), size=(5, 5, 1))
oy = np.clip((ys * 2).astype(int), 0, oa.shape[0] - 1); ox = np.clip((xs * 2).astype(int), 0, oa.shape[1] - 1)
rgb = o_small[oy, ox]
bri = rgb.mean(1)
# jehličnany na leteckém snímku tmavší a modravější, listnáče světlejší a žlutozelené
score = bri * 0.6 + (rgb[:, 1] - rgb[:, 2]) * 1.2
# práh metodou Otsu
hist, edges = np.histogram(score, 256); w0 = np.cumsum(hist); w1 = w0[-1] - w0
m0 = np.cumsum(hist * edges[:-1]) / np.maximum(w0, 1); mt = (hist * edges[:-1]).sum()
m1 = (mt - np.cumsum(hist * edges[:-1])) / np.maximum(w1, 1)
thr = edges[np.argmax(w0 * w1 * (m0 - m1) ** 2)]
conifer = score < thr
print('jehličnany', conifer.mean(), 'práh', thr)

crown = np.where(conifer, 0.5 * sp, 0.62 * sp) * (0.85 + 0.3 * rng.random(len(sp)))
crown = np.where(hs < 6, np.minimum(crown, 0.35 * hs + 0.6), crown)
crown = np.clip(crown, 0.8, 9)
tx = xs; ty = SIZE - ys   # lokální metry, y na sever
rec = np.zeros(len(xs), dtype=[('x', '<u2'), ('y', '<u2'), ('h', 'u1'), ('r', 'u1'), ('t', 'u1'), ('c', 'u1')])
rec['x'] = np.round(tx * 10); rec['y'] = np.round(ty * 10)
rec['h'] = np.clip(np.round(hs * 4), 0, 255)
rec['r'] = np.clip(np.round(crown * 10), 0, 255)
rec['t'] = np.where(conifer, 0, 1)
rec['c'] = np.clip(bri, 0, 255).astype(np.uint8)
raw = rec.tobytes()                       # 8 B na strom -> 3 RGB pixely (9 B)
n = len(rec); W = 2048
buf = np.zeros(n * 9, np.uint8); b8 = np.frombuffer(raw, np.uint8).reshape(n, 8)
buf.reshape(n, 9)[:, :8] = b8
px = (n * 3 + W - 1) // W
rgb = np.zeros(px * W * 3, np.uint8); rgb[:n * 9] = buf
Image.fromarray(rgb.reshape(px, W, 3), 'RGB').save(f'{OUT}/trees.png', optimize=True)
if os.path.exists(f'{OUT}/trees.bin'): os.remove(f'{OUT}/trees.bin')

# ---------- výšková mřížka pro web ----------
print('mřížka…')
G = SIZE // GRID + 1  # 1301
# rychleji: převzorkování po blocích
def block(a, fn):
    pad = np.pad(a, ((0, GRID), (0, GRID)), mode='edge')
    h = (pad.shape[0] // GRID) * GRID
    b = pad[:h, :h].reshape(h // GRID, GRID, h // GRID, GRID)
    return fn(b, axis=(1, 3))[:G, :G]
dtm_g = block(dtm_f, np.mean)
chm_g = block(chm, np.max)
base = math.floor(float(dtm_g.min())) - 1
cm = np.clip(np.round((dtm_g - base) * 100), 0, 65535).astype(np.uint16)
img = np.zeros((G, G, 4), np.uint8)
img[..., 0] = cm >> 8; img[..., 1] = cm & 255
img[..., 2] = np.clip(np.round(chm_g * 4), 0, 255)
img[..., 3] = 255
vgrid = block(valid.astype(np.float32), np.mean) > 0.5
Image.fromarray(img, 'RGBA').save(f'{OUT}/terrain.png', optimize=True)

# ---------- stínování reliéfu (1 m) ----------
print('stínování…')
def hillshade(z, az, alt, zf=1.0):
    gy, gx = np.gradient(z * zf)
    slope = np.pi / 2 - np.arctan(np.hypot(gx, gy))
    aspect = np.arctan2(-gx, gy)
    azr = np.radians(360 - az + 90); altr = np.radians(alt)
    return np.clip(np.sin(altr) * np.sin(slope) + np.cos(altr) * np.cos(slope) * np.cos(azr - aspect), 0, 1)
hs1 = 0.55 * hillshade(dtm_f, 315, 40, 2) + 0.25 * hillshade(dtm_f, 225, 50, 2) + 0.2 * hillshade(dtm_f, 0, 70, 2)
hs_img = Image.fromarray(np.clip(hs1 * 255, 0, 255).astype(np.uint8)).resize((TEX, TEX), Image.LANCZOS)
hs_t = np.asarray(hs_img).astype(np.float32) / 255.0
# normalizace kolem rovinné hodnoty
flat = float(np.median(hs_t))
shade = np.clip(0.62 + (hs_t - flat) * 1.25, 0.25, 1.25)

valid_t = np.asarray(Image.fromarray((valid * 255).astype(np.uint8)).resize((TEX, TEX), Image.BILINEAR)).astype(np.float32) / 255
chm_t = np.asarray(Image.fromarray(np.clip(chm * 4, 0, 255).astype(np.uint8)).resize((TEX, TEX), Image.BILINEAR)).astype(np.float32) / 4

# ---------- vektory ----------
print('vektory…')
V = f'{DATA}/vec'
def loc(x, y, z=None):
    return (x - X0, y - Y0)
def load(name, tol=0.6):
    out = []
    p = f'{V}/{name}.json'
    if not os.path.exists(p): return out
    for f in json.load(open(p)).get('features', []):
        if not f.get('geometry'): continue
        g = shp_transform(loc, shape(f['geometry']))
        g = g.simplify(tol, preserve_topology=True)
        out.append((g, f['properties']))
    return out

def coords_of(g):
    if g.geom_type in ('LineString', 'LinearRing'):
        return [list(g.coords)]
    if g.geom_type == 'Polygon':
        return [list(g.exterior.coords)] + [list(r.coords) for r in g.interiors]
    if g.geom_type.startswith('Multi') or g.geom_type == 'GeometryCollection':
        r = []
        for gg in g.geoms: r += coords_of(gg)
        return r
    return []
def rnd(cs): return [[round(x, 1), round(y, 1)] for x, y in cs]

layers = {}
def lines(name, src, attr=None):
    arr = []
    for g, p in load(src):
        for cs in coords_of(g):
            item = {'c': rnd(cs)}
            if attr: item.update(attr(p))
            arr.append(item)
    layers.setdefault(name, []).extend(arr)

lines('silnice', 'silnice', lambda p: {'k': 'silnice', 'n': p.get('typsil_p')})
lines('silnice', 'ulice', lambda p: {'k': 'ulice'})
lines('cesty', 'cesta', lambda p: {'k': 'udr' if 'neudr' not in (p.get('typcesty_p') or '') else 'neudr'})
lines('pruseky', 'prusek')
lines('toky', 'tok', lambda p: {'n': p.get('jmeno'), 's': 1 if p.get('vydattok_p') == 'stálý' else 0})
lines('vedeni', 'el_vedeni')
lines('liniova_veg', 'liniova_veg')

def polys(name, src, tol=0.6):
    arr = []
    for g, p in load(src, tol):
        gs = list(g.geoms) if g.geom_type.startswith('Multi') else [g]
        for pg in gs:
            if pg.geom_type != 'Polygon': continue
            arr.append({'c': [rnd(pg.exterior.coords)] + [rnd(r.coords) for r in pg.interiors]})
    layers[name] = arr
for n in ['voda', 'budova', 'les', 'louka', 'orna', 'krovi', 'bazina', 'zahrada', 'sidla', 'udrz_zelen']:
    polys(n, n)

def points(name, src, attr=None):
    arr = []
    for g, p in load(src, 0):
        pts = [g] if g.geom_type == 'Point' else (list(g.geoms) if hasattr(g, 'geoms') else [])
        for pt in pts:
            if pt.geom_type != 'Point': continue
            item = {'c': [round(pt.x, 1), round(pt.y, 1)]}
            if attr: item.update(attr(p))
            arr.append(item)
    layers[name] = arr
points('krize', 'kriz', lambda p: {'n': p.get('jmeno')})
points('stromy_vyzn', 'strom_osam')
points('prameny', 'zdroj', lambda p: {'n': p.get('jmeno'), 't': p.get('typzdroj_p')})
points('koty', 'kota', lambda p: {'v': p.get('vyska')})

# státní hranice (průsečík s výřezem) a katastry
from shapely.geometry import box
bb = box(0, 0, SIZE, SIZE)
st = []
for g, p in load('stat', 0.5):
    st += [rnd(cs) for cs in coords_of(g.boundary.intersection(bb.buffer(5)))]
layers['stat'] = [{'c': c} for c in st]
ku = []
for g, p in load('ku', 0.5):
    for cs in coords_of(g.boundary.intersection(bb.buffer(5))):
        ku.append({'c': rnd(cs), 'n': p.get('nazev')})
layers['ku'] = ku
ku_lab = []
for g, p in load('ku', 0.5):
    c = g.intersection(bb).representative_point() if not g.intersection(bb).is_empty else None
    if c is not None: ku_lab.append({'c': [round(c.x), round(c.y)], 'n': p.get('nazev')})
layers['ku_nazvy'] = ku_lab

# hranice honitby (ÚHÚL/NLI, viz honitba.py)
if os.path.exists(f'{V}/honitba.json'):
    h = json.load(open(f'{V}/honitba.json'))
    layers['honitba'] = {'kod': h['kod'], 'nazev': h['nazev'], 'vymera': h['vymera_ha'], 'zdroj': 'ÚHÚL / NLI – Myslivecký portál',
                         'pts': [[round(x - X0, 1), round(y - Y0, 1)] for x, y in h['pts']]}
    # souhrn honitby (z 1m rastru a vektorů)
    from shapely.geometry import Polygon, LineString
    hp = Polygon(layers['honitba']['pts'])
    mimg = Image.new('L', (SIZE, SIZE), 0)
    ImageDraw.Draw(mimg).polygon([(x, SIZE - y) for x, y in layers['honitba']['pts']], fill=1)
    hm = np.asarray(mimg, bool)
    les = hm & (ndi.uniform_filter((chm >= 3).astype(np.float32), 15) > 0.5)
    hz = dtm_f[hm]
    def delka(items, filt=lambda it: True):
        return sum(LineString(it['c']).intersection(hp).length for it in items if filt(it) and len(it['c']) > 1)
    layers['honitba']['stat'] = {
        'plocha': round(hp.area / 1e4, 1), 'les': round(les.sum() / 1e4, 1), 'bezlesi': round((hm.sum() - les.sum()) / 1e4, 1),
        'vys_min': round(float(hz.min())), 'vys_max': round(float(hz.max())), 'obvod': round(hp.length / 1000, 2),
        'cesty_udr': round(delka(layers.get('cesty', []), lambda it: it.get('k') == 'udr') / 1000, 1),
        'cesty_ost': round(delka(layers.get('cesty', []), lambda it: it.get('k') != 'udr') / 1000, 1),
        'silnice': round(delka(layers.get('silnice', [])) / 1000, 1),
        'toky': round(delka(layers.get('toky', [])) / 1000, 1),
    }
    print('honitba', layers['honitba']['stat'])

# pomístní názvy
names = []
seen = set()
LAYER_KIND = {0: 'obec', 1: 'obec', 2: 'obec', 5: 'voda', 6: 'voda', 7: 'voda', 8: 'teren', 9: 'teren',
              10: 'misto', 11: 'cesta', 17: 'sakral', 3: 'chu', 24: 'voda'}
for it in json.load(open(f'{V}/names.json')):
    g = it['geom']
    if g['type'] != 'Point' or not it['name']: continue
    x, y = g['coordinates'][0] - X0, g['coordinates'][1] - Y0
    if not (0 <= x <= SIZE and 0 <= y <= SIZE): continue
    if it['layer'] in (3, 8): continue  # chráněná území / velké celky – mimo měřítko
    key = it['name']
    # u vodních toků stačí 1–2 popisky
    if key in seen and it['layer'] in (5, 6, 24):
        if any(abs(n['c'][0] - x) < 900 and abs(n['c'][1] - y) < 900 for n in names if n['n'] == key):
            continue
    if it['layer'] not in (5, 6, 24) and key in seen:
        if any(abs(n['c'][0] - x) < 60 and abs(n['c'][1] - y) < 60 for n in names if n['n'] == key):
            continue
    seen.add(key)
    names.append({'n': key, 'c': [round(x), round(y)], 'k': LAYER_KIND.get(it['layer'], 'misto')})
inv = ~valid[::8, ::8]
if inv.mean() > 0.05:
    yy, xx = np.nonzero(ndi.binary_erosion(inv, iterations=20) if ndi.binary_erosion(inv, iterations=20).any() else inv)
    k = len(xx) // 2
    names.append({'n': 'Rakousko', 'c': [int(np.median(xx) * 8), int(SIZE - np.median(yy) * 8)], 'k': 'obec'})
layers['nazvy'] = names

json.dump(layers, open(f'{OUT}/vectors.json', 'w'), ensure_ascii=False, separators=(',', ':'))
import network; network.main(f'{OUT}/vectors.json')   # síť cest pro trasy

# ---------- textura „mapa“ ----------
print('textura mapy…')
S = TEX / SIZE
def to_px(c): return [(x * S, (SIZE - y) * S) for x, y in c]
lc = Image.new('RGB', (TEX, TEX), (164, 180, 106))       # výchozí: ostatní plochy (většinou tráva)
d = ImageDraw.Draw(lc)
# barvy podle fotek z honitby: louky slámově žlutozelené (konec léta), pole světlejší
FILL = {'orna': (196, 186, 128), 'louka': (164, 176, 96), 'zahrada': (150, 176, 100), 'udrz_zelen': (150, 178, 96),
        'krovi': (104, 146, 74), 'les': (70, 104, 62), 'bazina': (118, 152, 120), 'sidla': (205, 196, 180)}
for n in ['orna', 'louka', 'zahrada', 'udrz_zelen', 'sidla', 'krovi', 'les', 'bazina']:
    for p in layers.get(n, []):
        d.polygon(to_px(p['c'][0]), fill=FILL[n])
        for hole in p['c'][1:]:
            d.polygon(to_px(hole), fill=(164, 180, 106))
lca = np.asarray(lc).astype(np.float32)
# porost podle výšky (CHM): mladé porosty světlejší, vzrostlé tmavší
canopy = np.clip(chm_t / 30.0, 0, 1)[..., None]
treecol = np.array([92, 128, 78], np.float32) * (1 - canopy) + np.array([40, 74, 46], np.float32) * canopy
has_tree = np.clip((chm_t - 1.5) / 3.0, 0, 1)[..., None]
lca = lca * (1 - has_tree * 0.85) + treecol * has_tree * 0.85
mapimg = lca * shade[..., None]
# mimo ČR – vybledlé
vt = valid_t[..., None]
mapimg = mapimg * vt + (np.array([226, 226, 218], np.float32) * (0.75 + 0.25 * shade[..., None])) * (1 - vt)
_im = Image.fromarray(np.clip(mapimg, 0, 255).astype(np.uint8)); _im.save(f'{OUT}/map.jpg', quality=86, optimize=True, progressive=True)
_im.resize((2048, 2048), Image.LANCZOS).save(f'{OUT}/map_m.jpg', quality=84, optimize=True, progressive=True)   # mobil

# ---------- textura „ortofoto“ ----------
print('textura ortofota…')
ot = np.asarray(orto.resize((TEX, TEX), Image.LANCZOS)).astype(np.float32)
soft = np.clip(0.8 + (hs_t - flat) * 0.7, 0.55, 1.15)[..., None]
ot = ot * soft
ot = ot * vt + (np.array([226, 226, 218], np.float32) * (0.75 + 0.25 * shade[..., None])) * (1 - vt)
_im = Image.fromarray(np.clip(ot, 0, 255).astype(np.uint8)); _im.save(f'{OUT}/orto.jpg', quality=84, optimize=True, progressive=True)
_im.resize((2048, 2048), Image.LANCZOS).save(f'{OUT}/orto_m.jpg', quality=82, optimize=True, progressive=True)   # mobil

meta = {
    'crs': 'EPSG:5514', 'x0': X0, 'y0': Y0, 'size': SIZE,
    'grid': {'step': GRID, 'n': int(G), 'base': base, 'scale': 0.01, 'chmScale': 0.25},
    'trees': int(len(rec)), 'treeRecord': 8, 'tex': TEX,
    'zmin': float(dtm_g[vgrid].min()), 'zmax': float(dtm_g[vgrid].max()),
    'zdroje': 'ČÚZK: DMR 5G, DMP 1G, Ortofoto ČR, ZABAGED, Geonames',
}
json.dump(meta, open(f'{OUT}/meta.json', 'w'), ensure_ascii=False, indent=1)
print(meta)
