import sys,csv,re
sys.path.insert(0,sys.argv[1]+"/tools")
from html_tables import tables
base=sys.argv[1]; R=base+"/raw/fao56/"; U="https://www.fao.org/4/x0490e/"
tb=tables(R+"x0490e0b.htm"); te=tables(R+"x0490e0e.htm")
clean=lambda s:re.sub(r"\^[^^]*\^","",s).strip().replace("\n"," ")
def notes(s): return " ".join(re.findall(r"\^([^^]*)\^",s))
def named(rows):
    """-> (group, name, subrow cells) ; handles rowspans and '- variant' rows"""
    group=None; parent=""; span=0; groupvals=[]
    for r in rows[1:]:
        t=r[0]["x"].strip()
        if not t and len(r)>2 and r[1]["x"].strip().startswith("-"): t="|"+r[1]["x"].strip(); r=[dict(r[0],x=t)]+r[2:]
        if re.match(r"[a-p]\. ",t): group=t; groupvals=r[1:]; continue
        if r[0]["c"]==2 or t.startswith("|-"):
            if t.startswith("|-"): name=parent+" "+t[1:]
            else: name=parent=t; span=r[0]["r"]-1
            yield group,groupvals,name,r[1:]
        elif span>0: span-=1; yield group,groupvals,parent,r
        else:
            name=clean(t) ; yield group,groupvals,name,r[1:]
# crop -> FAO-56 row names (prefix match on cleaned name)
C={"spring_wheat":["Barley/Oats/Wheat","Spring Wheat"],"winter_wheat":["Winter Wheat"],"maize":["Maize (grain)","Maize, Field"],
"rice":["Rice"],"sorghum":["Sorghum"],"millet":["Millet"],"barley":["Barley/Oats/Wheat","Barley"],"soybean":["Soybeans"],
"groundnut":["Groundnut"],"beans":["Beans (dry)","Beans, dry"],"chickpea":["Chick pea","Grabanzo"],"lentil":["Lentil"],"peas":["Peas"],
"potato":["Potato"],"cassava":["Cassava"],"cotton":["Cotton"],"sugarcane":["Sugarcane","Sugar Cane"],"sunflower":["Sunflower"],"rapeseed":["Rapeseed"]}
def match(n):
    n=clean(n)
    for c,keys in C.items():
        if any(n==k or n.startswith(k+" ") or n.startswith(k+",") or n.startswith(k+":") for k in keys): yield c
    if n=="year 2": yield "cassava"
out=[]
F="crop table fao_row group init_days dev_days mid_days late_days total_days plant_date region kc_ini kc_ini_source kc_mid kc_end max_height_m root_depth_m depletion_p ky footnote_refs note source_url".split()
def add(**k): out.append({f:k.get(f,"") for f in F})
t11=next(t for t in tb if len(t["rows"])>150 and "TABLE 11" in t["before"])
last=""
for g,gv,n,c in named(t11["rows"]):
    if clean(n)=="year 2": n="Cassava: year 2"
    for crop in match(n):
        if crop=="winter_wheat" or len(c)>=5:
            v=[clean(x["x"]) for x in c]+[""]*7
            add(crop=crop,table="11",fao_row=clean(n),group=g,init_days=v[0],dev_days=v[1],mid_days=v[2],late_days=v[3],total_days=v[4],plant_date=v[5],region=v[6],
                footnote_refs=" ".join(notes(x["x"]) for x in c).strip(),source_url=U+"x0490e0b.htm",
                note="shared Barley/Oats/Wheat row" if n.startswith("Barley/") else "")
t12=next(t for t in tb if len(t["rows"])>150 and t is not t11 and "Kc mid" in str(t["rows"][0]))
for g,gv,n,c in named(t12["rows"]):
    for crop in match(n):
        if len(c)<4 or not any(x["x"].strip() for x in c): continue
        own=c[0]["x"].strip(); gi=gv[0]["x"].strip()
        add(crop=crop,table="12",fao_row=clean(n),group=g,kc_ini=clean(own or gi),kc_ini_source="crop row" if own else "group default",
            kc_mid=clean(c[1]["x"]),kc_end=clean(c[2]["x"]),max_height_m=clean(c[3]["x"]),footnote_refs=" ".join(notes(x["x"]) for x in c).strip(),source_url=U+"x0490e0b.htm")
t22=next(t for t in te if len(t["rows"])>100)
for g,gv,n,c in named(t22["rows"]):
    for crop in match(n):
        if len(c)<2 or not c[0]["x"].strip(): continue
        add(crop=crop,table="22",fao_row=clean(n),group=g,root_depth_m=clean(c[0]["x"]),depletion_p=clean(c[1]["x"]),footnote_refs=notes(c[1]["x"]),
            note="p is for ETc about 5 mm/day"+("; rice value is a fraction of saturation" if crop=="rice" else ""),source_url=U+"x0490e0e.htm")
for tab,t,f in (("12",t12,"x0490e0b.htm"),("22",t22,"x0490e0e.htm")):
    r=[x["x"].strip() for x in next(r for r in t["rows"] if r[0]["x"].strip().startswith("k. Sugar Cane"))]
    if tab=="12": add(crop="sugarcane",table=tab,fao_row="Sugar Cane",group=r[0],kc_ini=r[1],kc_ini_source="crop row",kc_mid=r[2],kc_end=r[3],max_height_m=r[4],source_url=U+f)
    else: add(crop="sugarcane",table=tab,fao_row="Sugar Cane",group=r[0],root_depth_m=r[1],depletion_p=r[2],note="p is for ETc about 5 mm/day",source_url=U+f)
t24=next(t for t in te if "TABLE 24" in t["before"][-400:])
K={"Beans":"beans","Cotton":"cotton","Groundnet":"groundnut","Maize":"maize","Peas":"peas","Potato":"potato","Sorghum":"sorghum","Soybean":"soybean","Spring Wheat":"spring_wheat","Sugarcane":"sugarcane","Sunflower":"sunflower","Winter wheat":"winter_wheat"}
for r in t24["rows"][1:]:
    n=r[0]["x"].strip()
    if n in K: add(crop=K[n],table="24 (Ky, FAO I&D Paper 33)",fao_row=n,ky=r[1]["x"].strip().replace(",","."),source_url=U+"x0490e0e.htm")
import html
tx=re.sub(r"\s+"," ",html.unescape(re.sub(r"<[^>]+>"," ",open(R+"x0490e0b.htm",encoding="cp1252").read())))
seg=tx[tx.find("p. Special",tx.find("TABLE 12.")):]; seg=seg[seg.find(" 1 These are general"):seg.find(" 19 Refer to")]
pos=[];start=0
for i in range(1,19):
    j=seg.find(f" {i} ",start); pos.append(j); start=j+1
foot={str(i+1):seg[pos[i]:(pos[i+1] if i<17 else None)].split(" ",2)[2] for i in range(18)}
F.insert(-1,"footnote_text")
for d in out:
    d["footnote_text"]=" | ".join(f"{n}: {foot[n]}" for n in dict.fromkeys(d["footnote_refs"].split()) if n in foot) if d["table"]=="12" else ""
w=csv.DictWriter(open(base+"/out/fao56_crops.csv","w",newline=""),F); w.writeheader(); w.writerows(sorted(out,key=lambda d:(d["crop"],d["table"])))
for c in C: print(c,{t:sum(1 for d in out if d["crop"]==c and d["table"].startswith(t)) for t in ("11","12","22","24")})
