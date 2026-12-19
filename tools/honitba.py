"""Hranice honitby z Mysliveckého portálu ÚHÚL/NLI (WMS geoportal.nli.gov.cz/wms_mysl, vrstva Honitby_hranice).

WMS neposkytuje geometrii vektorově, proto: GetMap hranic 2 m/px -> vyplnění plochy obsahující
bod honitby -> obrys -> zjednodušení (~1,6 m). Atributy (kód, název, výměra) z GetFeatureInfo.
Výstup: DATA/vec/honitba.json  {kod, nazev, vymera_ha, pts:[[x,y] EPSG:5514]}
"""
import io, json, os, subprocess, sys
import numpy as np
from PIL import Image
from scipy import ndimage as ndi
import cv2
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from box import DATA

B = 'https://geoportal.nli.gov.cz/wms_mysl/service.svc/get'
PX, PY = -736005, -1195013          # bod uvnitř honitby Jedlice
X0, Y0, T, P = -740500, -1199500, 3000, 1500   # okno 9 x 9 km, 2 m/px

def get(url):
    return subprocess.run(['curl', '-s', '-m', '120', url], capture_output=True, check=True).stdout

info = json.loads(get(f'{B}?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetFeatureInfo&LAYERS=Honitby_hranice&QUERY_LAYERS=Honitby_hranice'
                      f'&STYLES=&CRS=EPSG:5514&BBOX={PX-50},{PY-50},{PX+50},{PY+50}&WIDTH=101&HEIGHT=101&I=50&J=50'
                      f'&INFO_FORMAT=application/geo%2Bjson&FORMAT=image/png'))
pr = info['features'][0]['properties']
print(pr)
img = Image.new('RGBA', (3 * P, 3 * P))
for i in range(3):
    for j in range(3):
        xa, ya = X0 + j * T, Y0 + i * T
        t = Image.open(io.BytesIO(get(f'{B}?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=Honitby_hranice&STYLES=&CRS=EPSG:5514'
                                      f'&BBOX={xa},{ya},{xa+T},{ya+T}&WIDTH={P}&HEIGHT={P}&FORMAT=image/png&TRANSPARENT=true'))).convert('RGBA')
        img.paste(t, (j * P, (2 - i) * P))
line = ndi.binary_dilation(np.asarray(img)[..., 3] > 0)
lab, _ = ndi.label(~line)
m = lab == lab[int((Y0 + 3 * T - PY) / 2), int((PX - X0) / 2)]
assert not (m[0].any() or m[-1].any() or m[:, 0].any() or m[:, -1].any()), 'plocha není uzavřená'
m = ndi.binary_dilation(m, iterations=2)
cs, _ = cv2.findContours(m.astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
c = cv2.approxPolyDP(max(cs, key=cv2.contourArea).astype(np.float32), 0.8, True)[:, 0, :]
pts = [[round(X0 + (float(x) + .5) * 2, 1), round(Y0 + 3 * T - (float(y) + .5) * 2, 1)] for x, y in c]
os.makedirs(f'{DATA}/vec', exist_ok=True)
json.dump({'kod': pr.get('Označení'), 'nazev': pr.get('Název'), 'vymera_ha': float(pr.get('Výměra (ha)') or 0), 'pts': pts},
          open(f'{DATA}/vec/honitba.json', 'w'), ensure_ascii=False)
print(len(pts), 'bodů')
