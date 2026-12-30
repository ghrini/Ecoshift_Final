import sys,json,csv,os
import numpy as np, netCDF4
B=sys.argv[1]; R=B+"/raw/"; O=B+"/out/"
Y=list(range(1981,2017))
def grid(path,name):
    d=netCDF4.Dataset(path)
    a=np.ma.filled(np.ma.masked_invalid(d[name][:]).astype("f8"),np.nan)
    a=a.reshape(a.shape[-2:]); lat=np.array(d["lat"][:]); lon=np.array(d["lon"][:])
    lon=((lon+180)%360)-180
    a=a[np.argsort(lat)][:,np.argsort(lon)]
    assert np.allclose(np.sort(lat),np.arange(-89.75,90,.5)) and np.allclose(np.sort(lon),np.arange(-179.75,180,.5))
    return a
LAT=np.arange(-89.75,90,.5); LON=np.arange(-179.75,180,.5)
key=lambda i,j:f"{LAT[i]:.2f},{LON[j]:.2f}"
def dump(name,obj):
    json.dump(obj,open(O+name,"w"),separators=(",",":"),allow_nan=False)
# folders in the PANGAEA zip; rice and maize use the main-season folder
G={"maize":"maize_major","rice":"rice_major","maize_second":"maize_second","rice_second":"rice_second","winter_wheat":"wheat_winter","spring_wheat":"wheat_spring","soybean":"soybean"}
mask=np.zeros((360,720),bool)
cubes={}
for c,d in G.items():
    cubes[c]=np.stack([grid(f"{R}gdhy_pangaea/{d}/yield_{y}.nc4","var") for y in Y])
for c,a in cubes.items():
    have=~np.all(np.isnan(a),axis=0); mask|=have
    cells={key(i,j):[None if np.isnan(v) else round(float(v),2) for v in a[:,i,j]] for i,j in zip(*np.nonzero(have))}
    dump(f"gdhy_{c}.json",{"crop":c,"unit":"t/ha","years":[1981,2016],"cell_deg":0.5,"key":"lat,lon of cell centre",
        "source":f"GDHY v1.2+v1.3 aligned version (Iizumi & Sakai 2020), folder {G[c]}, https://doi.org/10.1594/PANGAEA.909132","license":"CC BY 4.0","cells":cells})
    print("gdhy",c,len(cells))
np.save(R+"mask.npy",mask); print("mask cells",int(mask.sum()))
C={"spring_wheat":["swh"],"winter_wheat":["wwh"],"maize":["mai"],"rice":["ri1","ri2"],"sorghum":["sor"],"millet":["mil"],"barley":["bar"],"soybean":["soy"],
"groundnut":["nut"],"beans":["bea"],"peas":["pea"],"potato":["pot"],"cassava":["cas"],"cotton":["cot"],"sugarcane":["sgc"],"sunflower":["sun"],"rapeseed":["rap"]}
for c,codes in C.items():
    fields=[];layers=[]
    for n,code in enumerate(codes):
        for w in ("rf","ir"):
            p=f"{R}ggcmi/{code}_{w}_ggcmi_crop_calendar_phase3_v1.01.nc4"
            suf=f"_season{n+1}" if len(codes)>1 else ""
            for v,l in (("planting_day","planting_doy"),("maturity_day","maturity_doy")):
                fields.append(f"{w}_{l}{suf}"); layers.append(grid(p,v))
    s=np.stack(layers)
    assert np.nanmin(s)>=1 and np.nanmax(s)<=366,(c,np.nanmin(s),np.nanmax(s))
    cells={}
    for i,j in zip(*np.nonzero(mask)):
        v=[None if np.isnan(x) else int(round(float(x))) for x in s[:,i,j]]
        if any(x is not None for x in v): cells[key(i,j)]=v
    dump(f"calendar_{c}.json",{"crop":c,"fields":fields,"cell_deg":0.5,"key":"lat,lon of cell centre",
      "warning":"Gap-filled and extrapolated by the source: a value does not mean the crop is grown in the cell. maturity < planting means the season crosses the new year.",
      "source":"GGCMI Phase 3 crop calendar v1.01 (Jaegermeyr et al. 2021), https://doi.org/10.5281/zenodo.5062513","license":"CC BY 4.0","cells":cells})
    print("cal",c,len(cells))
def at(lat,lon):return f"{lat:.2f},{lon:.2f}"
m=json.load(open(O+"gdhy_maize.json"))["cells"]; k=m.get("42.25,-93.75"); print("Iowa maize",k and k[-8:])
for c in ("maize","winter_wheat","soybean" if os.path.exists(O+"gdhy_soybean.json") else "rice"):
    d=json.load(open(O+f"calendar_{c}.json")); print(c,d["fields"],d["cells"].get("42.25,-93.75"),d["cells"].get("-31.25,-62.25"))
