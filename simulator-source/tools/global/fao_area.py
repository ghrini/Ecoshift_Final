"""FAOSTAT harvested area by country and crop, last five years of the file.
usage: python3 -I fao_area.py <dir with the unzipped QCL bulk CSV> <output dir>
Same item codes and country-code rule as fao.py. Used only to say which crop a country grows most of."""
import sys,csv,gzip,io,json,glob
SRC,OUT=sys.argv[1:3]
ISO={c["numeric"]:c["alpha_3"] for c in json.load(open("/usr/share/iso-codes/json/iso_3166-1.json"))["3166-1"]}
CROPS={"56":"maize","27":"rice","15":"wheat","236":"soybean","83":"sorghum","79":"millet","44":"barley","242":"groundnut",
"176":"beans","187":"peas","191":"chickpea","201":"lentil","116":"potato","125":"cassava","328":"cotton",
"267":"sunflower","270":"rapeseed","75":"oats","71":"rye"}
paths=glob.glob(f"{SRC}/**/Production_Crops_Livestock_E_All_Data_(Normalized).csv",recursive=True); assert len(paths)==1,paths
raw=[d for d in csv.DictReader(open(paths[0],encoding="utf-8")) if d["Item Code"] in CROPS and d["Element"]=="Area harvested" and d["Value"]]
assert {d["Unit"] for d in raw}=={"ha"}
last=max(int(d["Year"]) for d in raw); rows=[]
for d in raw:
    # 351 is China including Hong Kong, Macao and Taiwan; those four are listed separately
    if int(d["Year"])<=last-5 or int(d["Area Code"])>=5000 or d["Area Code"]=="351": continue
    c=ISO.get(d["Area Code (M49)"].lstrip("'"))
    if c and float(d["Value"])>0: rows.append((c,CROPS[d["Item Code"]],int(d["Year"]),f'{float(d["Value"]):.0f}',d["Flag"]))
rows.sort(key=lambda r:r[:3]); assert len({r[:3] for r in rows})==len(rows)
with open(f"{OUT}/fao_country_area.csv.gz","wb") as f, gzip.GzipFile(fileobj=f,mode="wb",filename="",mtime=0) as z:
    t=io.TextIOWrapper(z,encoding="utf-8",newline=""); w=csv.writer(t,lineterminator="\n"); w.writerow("iso3 crop year area_ha fao_flag".split()); w.writerows(rows); t.flush()
print("area years",last-4,last,"rows",len(rows))
