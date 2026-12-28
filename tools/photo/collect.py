"""List the distinct pictures of every blade -> tools/photo_data/items.json, plus contact sheets to look them over."""
import json,re,collections,hashlib
from pathlib import Path
from PIL import Image,ImageDraw,ImageFont
import numpy as np
ROOT=Path(__file__).resolve().parents[2]; H=ROOT/'tools/photo_data'
d=json.load(open(ROOT/'web/data/beyblade_x.json',encoding='utf8'))
loc=lambda n: re.sub(r'[^A-Za-z0-9._-]','_',n)
items=collections.defaultdict(list)
for p in d['parts']:
    if p['classification'] in('Blade','Main Blade') and p.get('image'): items[p['id']].append(ROOT/'web/img/parts'/loc(p['image']))
for m in d['models']:
    if m.get('image'): items[m['parts'].get('blade') or m['parts'].get('main_blade')].append(ROOT/'web/img/models'/loc(m['image']))
for f,v in json.load(open(H/'wiki.json')).items():
    for pg in v['pages']: items[pg].append(H/'wiki'/f)
blades=sorted({m['parts'].get('blade') or m['parts'].get('main_blade') for m in d['models']})
def load(p):
    i=Image.open(p).convert('RGBA'); b=Image.new('RGBA',i.size,'white'); b.alpha_composite(i); return b.convert('RGB')
out={}
for b in blades:
    seen=[];keep=[]
    for p in items[b]:
        if not p.exists(): continue
        t=np.asarray(load(p).resize((16,16)).convert('L'),float)
        if any(np.abs(t-s).mean()<4 for s in seen): continue
        seen.append(t); keep.append(str(p.relative_to(ROOT)).replace('\\','/'))
    out[b]=keep
json.dump(out,open(H/'items.json','w'),indent=1)
print(sum(map(len,out.values())),'distinct pictures',collections.Counter(len(v) for v in out.values()),[b for b in out if not out[b]])
n=0; cells=[(b,k,p) for b in blades for k,p in enumerate(out[b])]; W,C=12,132
for s in range(0,len(cells),W*8):
    im=Image.new('RGB',(W*C,8*(C+26)),'white'); dr=ImageDraw.Draw(im); f=ImageFont.truetype('arial.ttf',11)
    for i,(b,k,p) in enumerate(cells[s:s+W*8]):
        x,y=i%W*C,i//W*(C+26); t=load(ROOT/p); t.thumbnail((C-4,C-4)); im.paste(t,(x+2,y+2))
        dr.text((x+3,y+C-2),f'{b.split(" - ")[1][:17]} {k}',fill='black' if k else 'red',font=f); dr.text((x+3,y+C+10),Path(p).stem[-21:],fill='gray',font=f)
    im.save(H/f'sheet{n}.png'); n+=1
print(n,'sheets')
