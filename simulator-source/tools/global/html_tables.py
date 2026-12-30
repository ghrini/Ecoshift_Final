import sys,re
from html.parser import HTMLParser
class P(HTMLParser):
    def __init__(s): super().__init__(); s.t=[]; s.stack=[]; s.cell=None; s.last=[]
    def handle_starttag(s,tag,a):
        a=dict(a)
        if tag=="table": s.stack.append({"rows":[],"before":" ".join(s.last[-12:])}); s.t.append(s.stack[-1])
        elif tag=="tr" and s.stack: s.stack[-1]["rows"].append([])
        elif tag in("td","th") and s.stack:
            if not s.stack[-1]["rows"]: s.stack[-1]["rows"].append([])
            s.cell={"x":"","c":int(a.get("colspan",1) or 1),"r":int(a.get("rowspan",1) or 1),"a":a.get("align","")}
            s.stack[-1]["rows"][-1].append(s.cell)
        elif tag=="br" and s.cell is not None: s.cell["x"]+="\n"
        elif tag in("p","div") and s.cell is not None and s.cell["x"].strip(): s.cell["x"]+="\n"
        elif tag=="sup" and s.cell is not None: s.cell["x"]+="^"
    def handle_endtag(s,tag):
        if tag in("td","th"): s.cell=None
        elif tag=="table" and s.stack: s.stack.pop()
        elif tag=="sup" and s.cell is not None: s.cell["x"]+="^"
    def handle_data(s,d):
        d=re.sub(r"[ \t\r\n\xa0]+"," ",d)
        if s.cell is not None: s.cell["x"]+=d
        elif d.strip(): s.last.append(d.strip())
def tables(path):
    p=P(); p.feed(open(path,encoding="cp1252",errors="replace").read()); return p.t
if __name__=="__main__":
    for i,t in enumerate(tables(sys.argv[1])):
        print("=== TABLE",i,len(t["rows"]),"|",t["before"][-200:])
        for r in t["rows"][:int(sys.argv[2])]:
            print(" | ".join((f"[c{c['c']}]" if c['c']>1 else "")+(f"[r{c['r']}]" if c['r']>1 else "")+c["x"].strip().replace("\n"," / ") for c in r))
