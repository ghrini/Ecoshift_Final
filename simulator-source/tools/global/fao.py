"""FAOSTAT country yields and producer prices.
usage: python3 -I fao.py <dir with the unzipped QCL, PP and PE (exchange rate) bulk CSVs> <output dir>
Country codes: FAOSTAT area files give UN M49 numbers; M49 is turned into ISO3 with the ISO 3166-1
table of Debian's iso-codes package (same numbers). Areas with no ISO 3166-1 number are dropped."""
import sys,csv,gzip,io,json,glob,collections
SRC,OUT=sys.argv[1:3]
ISO={c["numeric"]:c["alpha_3"] for c in json.load(open("/usr/share/iso-codes/json/iso_3166-1.json"))["3166-1"]}
CROPS={"56":"maize","27":"rice","15":"wheat","236":"soybean","83":"sorghum","79":"millet","44":"barley","242":"groundnut",
"176":"beans","187":"peas","191":"chickpea","201":"lentil","116":"potato","125":"cassava","328":"cotton","156":"sugarcane",
"267":"sunflower","270":"rapeseed","75":"oats","71":"rye"}
def read(pattern):
    paths=glob.glob(f"{SRC}/**/{pattern}",recursive=True); assert len(paths)==1,(pattern,paths)
    return csv.DictReader(open(paths[0],encoding="utf-8"))
dropped={}
def iso(d):
    code=ISO.get(d["Area Code (M49)"].lstrip("'"))
    # 351 is China including Hong Kong, Macao and Taiwan; those four are listed separately
    if int(d["Area Code"])>=5000 or d["Area Code"]=="351": return None
    if not code: dropped[d["Area"]]=d["Area Code (M49)"].lstrip("'")
    return code
def write(name,head,rows):
    with open(f"{OUT}/{name}","wb") as f, gzip.GzipFile(fileobj=f,mode="wb",filename="",mtime=0) as z:
        t=io.TextIOWrapper(z,encoding="utf-8",newline=""); w=csv.writer(t,lineterminator="\n"); w.writerow(head); w.writerows(rows); t.flush()
num=lambda x:f"{x:.6g}"

# yields
raw=[d for d in read("Production_Crops_Livestock_E_All_Data_(Normalized).csv") if d["Item Code"] in CROPS and d["Element"]=="Yield" and d["Value"]]
assert {d["Unit"] for d in raw}=={"kg/ha"}
last=max(int(d["Year"]) for d in raw); rows=[]
for d in raw:
    if int(d["Year"])>last-15 and (c:=iso(d)) and float(d["Value"])>0:
        rows.append((c,d["Area"],d["Item"],CROPS[d["Item Code"]],int(d["Year"]),num(float(d["Value"])/1000),d["Flag"]))
rows.sort(key=lambda r:(r[0],r[3],r[4])); assert len({(r[0],r[3],r[4]) for r in rows})==len(rows)
write("fao_country_yield.csv.gz","iso3 country fao_item crop year yield_t_ha fao_flag".split(),rows)
yields=rows; print("yield years",last-14,last,"rows",len(rows))

# currency of each country and year, from the exchange-rate file (units per USD)
fx={}
for d in read("Exchange_rate_E_All_Data_(Normalized).csv"):
    if d["Months Code"]=="7021" and d["Value"]:
        fx.setdefault((d["Area Code"],int(d["Year"]),d["Element Code"]),[]).append((d["ISO Currency Code"],float(d["Value"])))
def currency(area,year,lcu,usd):
    """code whose official rate turns the local price into the USD price (within 2%)"""
    cands=fx.get((area,year,"LCU"),[])+fx.get((area,year,"SLC"),[])
    if lcu and usd:
        for code,rate in cands:
            if abs(lcu/rate/usd-1)<0.02: return code,"yes"
        return "","no"   # no official rate explains the pair, so the currency is not known
    codes={c for c,_ in fx.get((area,year,"LCU"),[])}
    return (codes.pop() if len(codes)==1 else ""),"no"

# prices
P={}
for d in read("Prices_E_All_Data_(Normalized).csv"):
    if d["Item Code"] in CROPS and d["Months Code"]=="7021" and d["Element Code"] in("5530","5532") and d["Value"] and float(d["Value"])>0:
        P.setdefault((d["Area Code"],d["Item Code"],int(d["Year"])),{})[d["Element Code"]]=(float(d["Value"]),d["Flag"],d)
last=max(k[2] for k in P); rows=[]
for (area,item,year),v in P.items():
    if year<=last-10: continue
    d=next(iter(v.values()))[2]
    if not (c:=iso(d)): continue
    lcu=v.get("5530",(None,""))[0]; usd=v.get("5532",(None,""))[0]
    code,ok=currency(area,year,lcu,usd) if lcu else ("","no")
    rows.append((c,CROPS[item],year,num(usd) if usd else "",num(lcu) if lcu else "",code,ok,v.get("5532",v.get("5530"))[1]))
rows.sort(key=lambda r:r[:3]); assert len({r[:3] for r in rows})==len(rows)
write("fao_country_price.csv.gz","iso3 crop year usd_per_t lcu_per_t currency currency_confirmed fao_flag".split(),rows)
prices=rows; print("price years",last-9,last,"rows",len(rows))
print("dropped areas",dropped)
chk=collections.Counter((r[6],bool(r[3]),bool(r[4]),bool(r[5])) for r in prices); print("confirmed,usd,lcu,code",chk)
ally={r[0] for r in yields}; allp={r[0] for r in prices}
print("countries yield",len(ally),"price",len(allp))
print("crop countries_yield countries_price yield_but_no_price")
for c in CROPS.values():
    y={r[0] for r in yields if r[3]==c}; p={r[0] for r in prices if r[1]==c}
    print(c,len(y),len(p),len(y-p))
missing=[(i,c,"yes" if (i,c) in {(r[0],r[3]) for r in yields} else "no","yes" if (i,c) in {(r[0],r[1]) for r in prices} else "no") for i in sorted(ally|allp) for c in CROPS.values()]
write("fao_missing.csv.gz","iso3 crop has_yield has_price".split(),[m for m in missing if "no" in m[2:]])
