import subprocess, os, concurrent.futures as cf, sys
from box import X0,Y0,N,TILE,DATA as D
import os; os.makedirs(D,exist_ok=True)
jobs=[]
for i in range(N):
  for j in range(N):
    xa=X0+j*1300; ya=Y0+i*1300
    for s in ['dmr5g','dmp1g']:
      jobs.append((f"{D}/{s}_{i}_{j}.tif",f"https://ags.cuzk.gov.cz/arcgis2/rest/services/{s}/ImageServer/exportImage?bbox={xa},{ya},{xa+1300},{ya+1300}&bboxSR=5514&imageSR=5514&size=1300,1300&format=tiff&pixelType=F32&noData=-9999&interpolation=RSP_BilinearInterpolation&f=image",2000))
    jobs.append((f"{D}/orto_{i}_{j}.jpg",f"https://ags.cuzk.gov.cz/arcgis1/rest/services/ORTOFOTO/MapServer/export?bbox={xa},{ya},{xa+1300},{ya+1300}&bboxSR=5514&imageSR=5514&size=2600,2600&format=jpg&f=image",50000))
def get(j):
  p,u,minsz=j
  if os.path.exists(p) and os.path.getsize(p)>=minsz : return p,'cached'
  for k in range(5):
    r=subprocess.run(['curl','-s','-m','240','-o',p,u])
    if r.returncode==0 and os.path.exists(p) and os.path.getsize(p)>=minsz: return p,os.path.getsize(p)
  return p,'FAIL'
with cf.ThreadPoolExecutor(3) as ex:
  for r in ex.map(get,jobs): print(r,flush=True)
