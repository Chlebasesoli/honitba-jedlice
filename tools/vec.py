import subprocess, json, os
from box import X0,Y0,SIZE,DATA
D=DATA+'/vec'; os.makedirs(D,exist_ok=True)
E=f"{X0},{Y0},{X0+SIZE},{Y0+SIZE}"
B="https://ags.cuzk.gov.cz/arcgis/rest/services/ZABAGED_POLOHOPIS/MapServer"
L={'silnice':79,'silnice_neev':80,'pesina':82,'cesta':83,'ulice':84,'prusek':16,'tok':93,'voda':132,'budova':99,
   'les':142,'louka':139,'orna':138,'krovi':140,'bazina':131,'raseliniste':18,'zahrada':135,'turist':150,
   'liniova_veg':15,'strom_osam':14,'el_vedeni':88,'kriz':24,'zed':39,'brod':68,'propustek':78,'most':73,'kota':9,'zdroj':19,'mokrad_b':17,
   'sidla':115,'arealy':114,'udrz_zelen':134}
def q(url):
  r=subprocess.run(['curl','-s','-m','120',url],capture_output=True,text=True); return json.loads(r.stdout)
for name,lid in L.items():
  feats=[];off=0
  while True:
    d=q(f"{B}/{lid}/query?geometry={E}&geometryType=esriGeometryEnvelope&inSR=5514&spatialRel=esriSpatialRelIntersects&outFields=*&returnGeometry=true&outSR=5514&resultOffset={off}&resultRecordCount=1000&f=geojson")
    if 'features' not in d: print(name,'ERR',str(d)[:200]); break
    feats+=d['features']
    if not d.get('properties',{}).get('exceededTransferLimit') and not d.get('exceededTransferLimit') and len(d['features'])<1000: break
    off+=1000
  json.dump({'type':'FeatureCollection','features':feats},open(f'{D}/{name}.json','w'))
  print(name,len(feats),flush=True)
# State border + KU
R="https://ags.cuzk.gov.cz/arcgis/rest/services/RUIAN/MapServer"
for name,lid in {'stat':19,'ku':7,'obec':12}.items():
  d=q(f"{R}/{lid}/query?geometry={E}&geometryType=esriGeometryEnvelope&inSR=5514&spatialRel=esriSpatialRelIntersects&outFields=*&returnGeometry=true&outSR=5514&f=geojson")
  json.dump(d,open(f'{D}/{name}.json','w')); print(name,len(d.get('features',[])))
# Pomístní názvy (Geonames)
G="https://ags.cuzk.gov.cz/arcgis/rest/services/GEONAMES/Geonames/MapServer"
names=[]
for lid in range(25):
  d=q(f"{G}/{lid}/query?geometry={E}&geometryType=esriGeometryEnvelope&inSR=5514&spatialRel=esriSpatialRelIntersects&outFields=*&returnGeometry=true&outSR=5514&f=geojson")
  for f in d.get('features',[]):
    p=f.get('properties') or {}
    names.append({'layer':lid,'name':p.get('jmeno'),'geom':f.get('geometry'),'props':p})
json.dump(names,open(f'{D}/names.json','w')); print('names',len(names))
