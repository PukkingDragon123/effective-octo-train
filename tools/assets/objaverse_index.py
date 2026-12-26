# usage: objidx.py <n>  -> download metadata shard n, keep only CC0 / CC BY rows
import sys, os, gzip, json, subprocess
n=int(sys.argv[1]); base=sys.argv[2]
out=f'{base}/meta/{n:03d}.jsonl'
if os.path.exists(out): sys.exit()
url=f'https://huggingface.co/datasets/allenai/objaverse/resolve/main/metadata/000-{n:03d}.json.gz'
raw=subprocess.run(['curl','-sSL','--retry','4','-m','100',url],capture_output=True).stdout
d=json.loads(gzip.decompress(raw))
rows=[]
for uid,m in d.items():
    if m.get('license') not in ('by','cc0'): continue
    rows.append(dict(uid=uid,shard=n,name=m.get('name'),lic=m['license'],user=(m.get('user') or {}).get('displayName') or (m.get('user') or {}).get('username'),
      likes=m.get('likeCount'),views=m.get('viewCount'),faces=m.get('faceCount'),verts=m.get('vertexCount'),anim=m.get('animationCount'),
      tags=[t['name'] for t in m.get('tags',[])],cats=[c['name'] for c in m.get('categories',[])],desc=(m.get('description') or '')[:400],url=m.get('viewerUrl'),
      thumb=max((m.get('thumbnails') or {}).get('images') or [{}],key=lambda i:i.get('width',0)).get('url')))
with open(out+'.t','w') as f:
    for r in rows: f.write(json.dumps(r,ensure_ascii=False)+'\n')
os.rename(out+'.t',out)
