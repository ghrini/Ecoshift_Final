import sys,json,time,urllib.request,urllib.error,os,hashlib
R=sys.argv[1]+"/raw/"
def get(url,path=None,tries=40):
    for n in range(tries):
        try:
            d=urllib.request.urlopen(url,timeout=300).read()
            if path: open(path,"wb").write(d)
            time.sleep(3); return d
        except Exception as e:
            wait=int(getattr(e,"headers",None) and e.headers.get("Retry-After") or 0) or 90
            print(url[:100],str(e)[:80],"wait",wait,flush=True); time.sleep(min(wait,600))
    raise SystemExit("gave up "+url)
for i in (int(a) for a in sys.argv[2:]):
    d=f"{R}gdhy/{i}/"; os.makedirs(d,exist_ok=True)
    rec=json.loads(get(f"https://zenodo.org/api/records/{i}",d+"record.json"))
    for f in rec["files"]:
        p=d+os.path.basename(f["key"]); want=f["checksum"].split(":")[1]
        if os.path.exists(p) and hashlib.md5(open(p,"rb").read()).hexdigest()==want: continue
        b=get(f["links"]["self"],p); assert hashlib.md5(b).hexdigest()==want,p
    print("done",i,rec["metadata"]["title"],flush=True)
