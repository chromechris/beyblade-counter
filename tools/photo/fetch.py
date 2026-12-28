"""Fetch every picture used on the blade pages of the Beyblade Wiki, plus which page it is on."""
import json,urllib.request,urllib.parse,time,collections,re
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
UA={"User-Agent":"beycounter-image-fetch/0.1"}
ROOT=Path(__file__).resolve().parents[2]; OUT=ROOT/'tools/photo_data/wiki'; OUT.mkdir(parents=True,exist_ok=True)
def call(**p):
    p['format']='json'
    with urllib.request.urlopen(urllib.request.Request("https://beyblade.fandom.com/api.php?"+urllib.parse.urlencode(p),headers=UA),timeout=30) as r: return json.load(r)
d=json.load(open(ROOT/'web/data/beyblade_x.json',encoding='utf8'))
blades=sorted({m['parts'].get('blade') or m['parts'].get('main_blade') for m in d['models']})
pages=collections.defaultdict(list)
for i in range(0,len(blades),20):
    c={}
    while True:
        r=call(action='query',prop='images',imlimit=500,titles='|'.join(blades[i:i+20]),**c)
        for pg in r['query']['pages'].values():
            for im in pg.get('images',[]): pages[im['title']].append(pg['title'])
        if 'continue' in r: c=r['continue']
        else: break
names=[n for n in pages if not n.endswith('.svg')]; info={}
for i in range(0,len(names),50):
    r=call(action='query',prop='imageinfo',iiprop='url|size',iiurlwidth=700,titles='|'.join(names[i:i+50]))
    for pg in r['query']['pages'].values():
        ii=(pg.get('imageinfo') or [None])[0]
        if ii: info[pg['title']]=ii.get('thumburl') or ii['url']
def get(n):
    f=re.sub(r'[^A-Za-z0-9._-]','_',n[5:]); p=OUT/f
    if not p.exists():
        try:
            with urllib.request.urlopen(urllib.request.Request(info[n],headers=UA),timeout=60) as r: p.write_bytes(r.read())
        except Exception as e: return n,None,str(e)
    return n,f,p.stat().st_size
with ThreadPoolExecutor(4) as ex: res=list(ex.map(get,[n for n in names if n in info]))
json.dump({f:{'title':n,'pages':pages[n]} for n,f,s in res if f},open(OUT.parent/'wiki.json','w'),indent=1)
print(len(res),'files',sum(s for _,f,s in res if f)/1e6,'MB','failed',[r for r in res if not r[1]])
print('on more than one page',[(n,pages[n]) for n in names if len(pages[n])>1])
