# objget.py <uid> <outdir>  -> downloads <uid>.glb and prints name / author / licence / source URL, plus
# every OTHER uploader in the index whose model has the same face+vertex count (a sign it is not original work)
import sys,json,gzip,os,pickle,subprocess
here=os.environ.get('OBJAVERSE_DIR','/tmp/claude-0/-home-user-effective-octo-train/a0910a86-1464-533c-bd6b-3f5c3909f33b/scratchpad/objaverse'); uid,out=sys.argv[1:3]
R=pickle.load(open(here+'/all.pkl','rb')); r=next(x for x in R if x['uid']==uid)
P=json.load(gzip.open(here+'/object-paths.json.gz')); os.makedirs(out,exist_ok=True); f=f'{out}/{uid}.glb'
if not os.path.exists(f): subprocess.run(['curl','-sSL','--retry','4','-m','200','-o',f,'https://huggingface.co/datasets/allenai/objaverse/resolve/main/'+P[uid]],check=True)
print(json.dumps({k:r[k] for k in('name','user','lic','url','faces','verts','anim','tags','desc')},ensure_ascii=False,indent=1)); print(f, os.path.getsize(f)//1024,'KB')
same=[(x['user'],x['name'],x['url']) for x in R if x['faces']==r['faces'] and x['verts']==r['verts'] and x['user']!=r['user']]
print('SAME MESH UPLOADED BY OTHERS:',same or 'none found')
