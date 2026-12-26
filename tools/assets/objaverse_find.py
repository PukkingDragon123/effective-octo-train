# objfind.py "<regex on name/tags>" [--not regex] [--anim] [--min faces] [--max faces] [--n 20] [--sheet out.jpg]
import sys,re,json,argparse,glob,io,urllib.request,concurrent.futures as cf,pickle,os
a=argparse.ArgumentParser(); a.add_argument('q'); a.add_argument('--no',default='(?!)'); a.add_argument('--anim',action='store_true'); a.add_argument('--min',type=int,default=1500); a.add_argument('--max',type=int,default=3000000); a.add_argument('--n',type=int,default=20); a.add_argument('--sheet'); a.add_argument('--nameonly',action='store_true')
a=a.parse_args(); here=os.environ.get('OBJAVERSE_DIR','/tmp/claude-0/-home-user-effective-octo-train/a0910a86-1464-533c-bd6b-3f5c3909f33b/scratchpad/objaverse')
P=here+'/all.pkl'
if not os.path.exists(P):
    R=[json.loads(l) for f in sorted(glob.glob(here+'/meta/*.jsonl')) for l in open(f)]; pickle.dump(R,open(P,'wb'))
R=pickle.load(open(P,'rb')); q=re.compile(a.q,re.I); no=re.compile(a.no,re.I); hit=[]
for r in R:
    t=(r['name'] or '')+('' if a.nameonly else ' '+' '.join(r['tags']))
    if q.search(t) and not no.search(t+' '+r['desc']) and a.min<=(r['faces'] or 0)<=a.max and (not a.anim or r['anim']): hit.append(r)
hit.sort(key=lambda r:-(r['likes'] or 0)); hit=hit[:a.n]
for i,r in enumerate(hit): print(i,r['uid'],r['lic'],f"{r['faces']}f a{r['anim']} L{r['likes']}",r['name'][:60],'|',r['user'],'|',r['desc'][:90].replace('\n',' '))
if a.sheet:
    from PIL import Image,ImageDraw
    def g(r):
        try: return Image.open(io.BytesIO(urllib.request.urlopen(urllib.request.Request(r['thumb'],headers={'User-Agent':'asset-browser'}),timeout=20).read())).convert('RGB').resize((320,200))
        except Exception as e: return Image.new('RGB',(320,200),(60,0,0))
    with cf.ThreadPoolExecutor(8) as ex: ims=list(ex.map(g,hit))
    W=Image.new('RGB',(320*5,200*((len(ims)+4)//5)))
    for i,m in enumerate(ims):
        ImageDraw.Draw(m).text((4,4),str(i),fill=(255,255,0)); W.paste(m,((i%5)*320,(i//5)*200))
    W.save(a.sheet,quality=80)
