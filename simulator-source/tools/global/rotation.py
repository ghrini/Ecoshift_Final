import csv,sys
F="study following_crop preceding_crop comparison effect unit ci_low ci_high n_observations n_studies region evidence_level citation url".split()
A="Angus JF, Kirkegaard JA, Hunt JR, Ryan MH, Ohlander L, Peoples MB (2015). Break crops and rotations for wheat. Crop and Pasture Science 66(6):523-552. doi:10.1071/CP14252"
C="Cernay C, Makowski D, Pelzer E (2018). Preceding cultivation of grain legumes increases cereal yields under low nitrogen input conditions. Environmental Chemistry Letters 16:631-636. doi:10.1007/s10311-017-0698-z"
Z="Zhao J, Chen J, Beillouin D, Lambers H, Yang Y, Smith P, Zeng Z, Olesen JE, Zang H (2022). Global systematic review with meta-analysis reveals yield advantage of legume-based rotations and its drivers. Nature Communications 13:4926. doi:10.1038/s41467-022-32464-0"
S="Seifert CA, Roberts MJ, Lobell DB (2017). Continuous corn and soybean yield penalties across hundreds of thousands of fields. Agronomy Journal 109:541-548. doi:10.2134/agronj2016.03.0134"
N="Crop rotations synergize yield, nutrition, and revenue: a meta-analysis (2025). Nature Communications. doi:10.1038/s41467-025-64567-9 (authors not retrieved)"
W="search-engine summary of the abstract; original page not opened"
rows=[]
def r(study,fc,pc,cmp,eff,unit,cite,url,lo="",hi="",n="",ns="",region="",lev=W): rows.append(dict(zip(F,[study,fc,pc,cmp,eff,unit,lo,hi,n,ns,region,lev,cite,url])))
ua="https://doi.org/10.1071/CP14252"
for pc,v in (("oats",0.5),("temperate oilseeds",0.8),("temperate grain legumes",1.2)):
    r("Angus2015","wheat",pc,"vs wheat after wheat",v,"t/ha",A,ua,region="mostly temperate; >900 comparisons across all break crops",n=">900 (all break crops pooled)")
r("Angus2015","wheat","two successive break crops","vs after a single break crop","0.1-0.3","t/ha",A,ua)
uc="https://doi.org/10.1007/s10311-017-0698-z"
r("Cernay2018","cereals","grain legumes","vs cereal after cereal",29,"percent",C,uc,n=1181,region="15 countries")
r("Cernay2018","cereals","grain legumes","advantage becomes negligible above this N rate on the cereal",150,"kg N/ha",C,uc)
uz="https://doi.org/10.1038/s41467-022-32464-0"
r("Zhao2022","main crops","legumes","vs non-legume pre-crop",20,"percent",Z,uz,15,25,11768,462,"global, 53 countries",W+"; CI seen only in a secondary search summary")
r("Zhao2022","main crops","legumes","change in advantage per +50 kg N/ha",-7,"percent points (as summarised)",Z,uz)
r("Zhao2022","main crops","legumes","change in advantage per +1 unit initial crop diversity",-3.5,"percent points (as summarised)",Z,uz)
us="https://agris.fao.org/search/en/records/65df2e2663b8185d9cab64c7"
r("Seifert2017","maize","maize","continuous vs rotated, rainfed",-4.3,"percent",S,us,n="748374 yield records",region="US Midwest 2007-2012")
r("Seifert2017","soybean","soybean","continuous vs rotated, rainfed",-10.3,"percent",S,us,region="US Midwest 2007-2012")
uu="https://cropwatch.unl.edu/2020/yield-penalties-continuous-corn-and-soybean-midwest-us"
for fc,v in (("maize",-1.7),("soybean",-9.6)):
    r("Seifert2017",fc,fc,"continuous vs rotated, irrigated",v,"percent",S,uu,region="US Midwest",lev="search-engine summary of a secondary extension article")
un="https://www.nature.com/articles/s41467-025-64567-9"
r("NatComms2025","subsequent crop","any (rotation)","rotation vs continuous/no rotation as defined by authors",20,"percent",N,un,16,24,region="global")
r("NatComms2025","subsequent cereal","fodder legumes","vs control as defined by authors",26,"percent",N,un,20,32,region="global")
w=csv.DictWriter(open(sys.argv[1]+"/out/rotation_effects.csv","w",newline=""),F);w.writeheader();w.writerows(rows);print(len(rows))
