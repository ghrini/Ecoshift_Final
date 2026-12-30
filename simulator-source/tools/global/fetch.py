"""Downloads the original GDHY zip from PANGAEA, checks it and unpacks it to <dir>/raw/gdhy_pangaea.
usage: python3 fetch.py <dir>"""
import sys,os,hashlib,urllib.request,zipfile
R=sys.argv[1]+"/raw/"; os.makedirs(R,exist_ok=True)
URL="https://store.pangaea.de/Publications/IizumiT_2019/gdhy_v1.2_v1.3_20190128.zip"
SHA="731d03171ff9a5afb4837f51d6941fb58085ee69c62e767810e9395756648c76"
p=R+"gdhy_v1.2_v1.3_20190128.zip"
if not os.path.exists(p): urllib.request.urlretrieve(URL,p)
assert hashlib.sha256(open(p,"rb").read()).hexdigest()==SHA,"checksum differs from the one in DATA_NOTES.md"
zipfile.ZipFile(p).extractall(R+"gdhy_pangaea")
