"""Síť cest pro plánování tras (autem / pěšky).

Čte web/data/vectors.json (silnice, cesty, průseky), napojí konce cest na
nejbližší cestu (T-křižovatky v ZABAGED často nekončí přesně na čáře),
rozdělí čáry v křižovatkách a uloží graf do vectors.json jako vrstvu `sit`:
  n: [[x, y], …]                 uzly (lokální metry modelu)
  e: [[a, b, trida, delka, [x0, y0, x1, y1, …]], …]
třídy: 0 silnice, 1 ulice, 2 udržovaná cesta, 3 neudržovaná cesta, 4 průsek
Spouští se po build_data.py (ten ho volá sám na konci).
"""
import json, os, math
from shapely.geometry import LineString, Point, MultiLineString
from shapely.ops import unary_union, substring
from shapely.strtree import STRtree

HERE = os.path.dirname(os.path.abspath(__file__))
VEC = os.path.join(HERE, '..', 'web', 'data', 'vectors.json')
SNAP = 12.0          # m – konec cesty blíž než tohle se napojí


def main(path=VEC):
    v = json.load(open(path))
    src = []
    for it in v.get('silnice', []):
        src.append((0 if it.get('k') == 'silnice' else 1, it['c']))
    for it in v.get('cesty', []):
        src.append((2 if it.get('k') == 'udr' else 3, it['c']))
    for it in v.get('pruseky', []):
        src.append((4, it['c']))
    lines = [(k, LineString(c)) for k, c in src if len(c) >= 2 and LineString(c).length > 0.5]
    geoms = [g for _, g in lines]
    tree = STRtree(geoms)

    # 1) napojení volných konců na nejbližší jinou čáru
    fixed = []
    for i, (k, g) in enumerate(lines):
        cs = list(g.coords)
        for end in (0, -1):
            p = Point(cs[end])
            best, bd = None, SNAP
            for j in tree.query(p.buffer(SNAP)):
                if j == i: continue
                d = geoms[j].distance(p)
                if d < bd: bd, best = d, j
            if best is not None and bd > 0.01:
                q = geoms[best].interpolate(geoms[best].project(p))
                if end == 0: cs.insert(0, (q.x, q.y))
                else: cs.append((q.x, q.y))
        fixed.append((k, LineString(cs)))

    # 2) rozdělení v křižovatkách
    merged = unary_union([g for _, g in fixed])
    segs = list(merged.geoms) if isinstance(merged, MultiLineString) else [merged]
    ftree = STRtree([g for _, g in fixed])
    fg = [g for _, g in fixed]

    nodes, nidx, edges = [], {}, []
    def node(x, y):
        key = (round(x, 1), round(y, 1))
        if key not in nidx:
            nidx[key] = len(nodes); nodes.append([round(x, 1), round(y, 1)])
        return nidx[key]
    for s in segs:
        if s.length < 0.3: continue
        mid = s.interpolate(0.5, normalized=True)
        cand = [(fg[j].distance(mid), fixed[j][0]) for j in ftree.query(mid.buffer(1.0))]
        k = min(cand)[1] if cand else 3
        cs = list(s.coords)
        a, b = node(*cs[0]), node(*cs[-1])
        if a == b and s.length < 2: continue
        flat = []
        for x, y in cs: flat += [round(x, 1), round(y, 1)]
        edges.append([a, b, k, round(s.length, 1), flat])

    # komponenty – jen pro kontrolu
    par = list(range(len(nodes)))
    def f(x):
        while par[x] != x: par[x] = par[par[x]]; x = par[x]
        return x
    for a, b, *_ in edges: par[f(a)] = f(b)
    comps = {}
    for i in range(len(nodes)): comps[f(i)] = comps.get(f(i), 0) + 1
    big = sorted(comps.values(), reverse=True)[:5]
    v['sit'] = {'n': nodes, 'e': edges}
    json.dump(v, open(path, 'w'), ensure_ascii=False, separators=(',', ':'))
    tot = sum(e[3] for e in edges) / 1000
    print(f'síť: {len(nodes)} uzlů, {len(edges)} úseků, {tot:.1f} km, největší komponenty {big}')


if __name__ == '__main__':
    main()
