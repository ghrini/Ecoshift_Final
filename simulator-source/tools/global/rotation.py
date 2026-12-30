"""Writes rotation_effects.csv. verified=yes means the number was read in the paper's own full text.
usage: python3 rotation.py <output dir>"""
import csv,sys
F="preceding_crop_group following_crop comparison effect unit ci_low ci_high se n conditions paper page_or_figure verified url".split()
A="Angus et al. 2015, Crop and Pasture Science 66:523, doi:10.1071/CP14252"
C="Cernay, Makowski & Pelzer 2018, Environmental Chemistry Letters 16:631, doi:10.1007/s10311-017-0698-z"
Z="Zhao et al. 2022, Nature Communications 13:4926, doi:10.1038/s41467-022-32464-0"
S="Seifert, Roberts & Lobell 2017, Agronomy Journal 109:541, doi:10.2134/agronj2016.03.0134"
M="Mudare et al. 2025, Nature Communications 16:9552, doi:10.1038/s41467-025-64567-9"
rows=[]
def r(pc,fc,cmp,eff,cond,paper,where,url,ci=("",""),n="",unit="percent",ok="yes"):
    rows.append(dict(zip(F,[pc,fc,cmp,eff,unit,*ci,"",n,cond,paper,where,ok,url])))

z="https://pmc.ncbi.nlm.nih.gov/articles/PMC9395539/"
nl="legume pre-crop vs non-legume pre-crop"
g="global, 53 countries, field experiments 1959-2020"
res="Results, text"
r("legumes","all main crops",nl,20.4,g+"; median 10.2",Z,res+"; Fig. 2a",z,(17.7,23.1),"11768 pairs, 462 studies")
r("legumes","maize",nl,28.9,g,Z,res+"; Fig. 5",z,(25.5,32.2))
r("legumes","rapeseed",nl,3.9,g+"; interval reaches zero",Z,res+"; Fig. 5",z,(0.0,7.8))
r("legumes","cotton",nl,-1.3,g+"; not significant",Z,res+"; Fig. 5",z,(-12.0,9.5))
r("legumes","buckwheat",nl,5.4,g+"; not significant",Z,res+"; Fig. 5",z,(-3.5,14.2))
r("legumes","cereals","legume-cereal vs non-legume-cereal sequence",21,g,Z,res+"; Supplementary Fig. 5 (quoted in text)",z,(18.8,23.7))
r("pigeon pea","all main crops",nl,32.4,g,Z,res,z,(23.8,41.0))
r("common bean","all main crops",nl,14.5,g,Z,res,z,(9.5,19.5))
r("pea","rapeseed",nl,2,g+"; lowest of 60 sequences",Z,res+"; Fig. 5",z,(-2.9,7.7))
r("mucuna","maize",nl,78,g+"; highest of 60 sequences",Z,res+"; Fig. 5",z,(59.1,99.4))
for where,v in (("Africa",43),("North America",19),("Asia",12)):
    r("legumes","all main crops",nl,v,where+" subset",Z,res+"; Fig. 4b",z)
r("legumes","all main crops",nl,32,"low-yielding sites (below the database average)",Z,"Abstract",z)
r("legumes","all main crops",nl,7,"high-yielding sites (above the database average)",Z,"Abstract",z)
for cond,v,w in (("main crop grown in monoculture, no N fertilizer",41.0,"Fig. 3a"),):
    r("legumes","all main crops",nl,v,cond,Z,res+"; "+w,z)
r("legumes","all main crops","change in legume advantage for each extra 50 kg N/ha on the main crop",-7,"slope of the fitted response",Z,res+"; Fig. 2c",z,unit="percent")
r("legumes","all main crops","change in legume advantage for each extra unit of crop diversity",-3.5,"slope of the fitted response",Z,res+"; Fig. 2d",z,unit="percent")
r("legumes","all main crops","N rate above which the legume advantage is zero",236,"regardless of crop diversity",Z,res+"; Fig. 3a",z,unit="kg N/ha")

m="https://pmc.ncbi.nlm.nih.gov/articles/PMC12572145/"
mono="rotation vs monoculture (same crop as the one before)"
mg="global, field trials 1980-2024, unweighted mixed model"
r("any different crop","subsequent crop",mono,20,mg,M,"Results, text; Fig. 1b",m,(16,24),"3663 pairs, 162 publications (whole data set)")
r("legumes","subsequent crop",mono,23,mg,M,"Results, text; Fig. 1c",m,(19,28))
r("non-legumes","subsequent crop",mono,16,mg,M,"Results, text; Fig. 1d",m,(11,21))
r("any different crop","subsequent crop",mono,27,"Oceania subset",M,"Results, text; Fig. 1e",m,(6,53))
r("legumes","subsequent crop",mono,29,"Africa subset",M,"Results, text; Fig. 1e",m,(13,47))
r("legumes","subsequent crop",mono,16,"North America subset",M,"Results, text; Fig. 1e",m,(10,22))
r("legumes","cereals",mono,20,mg,M,"Results, text; Fig. 2a",m,(15,25))
r("fodder legumes","cereals",mono,26,mg,M,"Results, text; Fig. 2b",m,(20,32))
r("fodder legumes","maize",mono,83,mg+"; strongest case in this group",M,"Results, text; Fig. 2b",m,(48,128))
r("non-legume, non-cereal groups (tubers, oil, grass fodder, fibre)","cereals",mono,15,mg,M,"Results, text; Fig. 2a",m,(4,27))
r("crop mixtures","cereals",mono,60,mg,M,"Results, text; Fig. 2a",m,(44,79))

# not read in the paper: kept for follow-up, must not be shown to farmers as fact
s="search-engine summary; paper not opened"
for pc,v in (("oats",0.5),("temperate oilseeds",0.8),("temperate grain legumes",1.2)):
    r(pc,"wheat","vs wheat after wheat",v,s+"; mostly temperate",A,"not checked","https://doi.org/10.1071/CP14252",unit="t/ha",ok="no")
r("grain legumes","cereals","vs cereal after cereal",29,s+"; Zhao 2022 also quotes 29% from 1181 observations for this paper",C,"not checked","https://doi.org/10.1007/s10311-017-0698-z",n="1181 observations",ok="no")
r("grain legumes","cereals","N rate on the cereal above which the advantage is negligible",150,s,C,"not checked","https://doi.org/10.1007/s10311-017-0698-z",unit="kg N/ha",ok="no")
for c,v,water in (("maize",-4.3,"rainfed"),("soybean",-10.3,"rainfed"),("maize",-1.7,"irrigated"),("soybean",-9.6,"irrigated")):
    r(c,c,"same crop again vs rotated",v,s+"; US Midwest, "+water,S,"not checked","https://doi.org/10.2134/agronj2016.03.0134",ok="no")
w=csv.DictWriter(open(sys.argv[1]+"/rotation_effects.csv","w",newline=""),F,lineterminator="\n");w.writeheader();w.writerows(rows)
print(sum(x["verified"]=="yes" for x in rows),"verified",sum(x["verified"]=="no" for x in rows),"not")
