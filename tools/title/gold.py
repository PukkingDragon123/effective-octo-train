"""gold.py [px per unit] [extra weight]: the lettering cut in relief and gilded: old gold leaf over black lacquer (CC0 scans ambientCG Foil002/Metal034, light: Poly Haven studio)"""
import numpy as np, json, sys
from PIL import Image, ImageDraw
from scipy import ndimage as nd
S=json.load(open('letter.json')); K=float(sys.argv[1]) if len(sys.argv)>1 else 0.8; EX=float(sys.argv[2]) if len(sys.argv)>2 else 0; OUT=sys.argv[3] if len(sys.argv)>3 else 'gold.png'
A=np.concatenate([np.array(s['o']) for s in S]); M=150; x0,y0=A.min(0)-M; x1,y1=A.max(0)+M; W,H=int((x1-x0)*K),int((y1-y0)*K); SS=2
im=Image.new('L',(W*SS,H*SS),0); dr=ImageDraw.Draw(im); T=lambda r:[((a-x0)*K*SS,(y1-b)*K*SS) for a,b in r]
for s in S:
    dr.polygon(T(s['o']),fill=255)
    for h in s['h']: dr.polygon(T(h),fill=0)
m=np.array(im)>127
if EX: m=nd.distance_transform_edt(~m)<EX*K*SS
u=K*SS; d=nd.distance_transform_edt(m)/u                       # units from the edge
R=30.0; p=np.clip(d/R,0,1); h=np.where(p<1,0.62*p+0.38*np.sin(p*np.pi/2),1)*R*0.80+np.minimum(d,60)*0.16   # a chisel's slope, rounded by the lacquer
h=nd.gaussian_filter(h,1.7*u)
gy,gx=np.gradient(h*u); n=np.dstack([-gx,gy,np.ones_like(h)])
def tex(f,scale,rot=0,c=3):
    t=Image.open(f).convert('RGB' if c==3 else 'L'); t=t.rotate(rot,expand=False) if rot else t; t=np.asarray(t.resize((int(2048*scale*u/1.6),)*2,Image.LANCZOS),np.float32)/255
    ry,rx=-(-m.shape[0]//t.shape[0]),-(-m.shape[1]//t.shape[1]); return np.tile(t,(ry,rx)+((1,) if c==3 else ()))[:m.shape[0],:m.shape[1]]
F='tex/Foil002_2K-JPG/Foil002_2K-JPG_'; G='tex/Metal034_2K-JPG/Metal034_2K-JPG_'
nf=tex(F+'NormalGL.jpg',0.62)*2-1; nm=tex(G+'NormalGL.jpg',0.9)*2-1; rf=tex(F+'Roughness.jpg',0.62,c=1); hf=tex(F+'Displacement.jpg',0.62,c=1); rm=tex(G+'Roughness.jpg',0.9,c=1)
n[...,0]+=nf[...,0]*0.55+nm[...,0]*0.25; n[...,1]+=nf[...,1]*0.55+nm[...,1]*0.25; n/=np.linalg.norm(n,axis=2)[...,None]
import subprocess
raw=subprocess.run(['ffmpeg','-v','error','-i','tex/hdr/studio.hdr','-f','rawvideo','-pix_fmt','gbrpf32le','-'],capture_output=True).stdout
E=np.frombuffer(raw,np.float32).reshape(3,512,1024)[[2,0,1]].transpose(1,2,0).copy(); E=np.minimum(E,14); L=E@[.3,.6,.1]; E=E*0.35+L[...,None]*0.65
def blur(s): return np.dstack([nd.gaussian_filter(E[...,c],(s,s*1.2),mode=('nearest','wrap')) for c in range(3)])
E1,E2=blur(9),blur(34)
r=2*n[...,2:3]*n-np.array([0,0,1]); a=0.95                      # the room turned so that its big light stands high at the left
def env(e,r):
    lon=np.arctan2(r[...,0],r[...,2])+YAW; lat=np.arcsin(np.clip(r[...,1],-1,1)); return e[(np.clip(0.5-lat/np.pi,0,.999)*512).astype(int),((lon/(2*np.pi)+0.5)%1*1024).astype(int)]
WEAR=float(__import__('os').environ.get('WEAR','0.12')); YAW=float(__import__('os').environ.get('YAW','2.4'))
rough=np.clip(0.25+rf*0.6+rm*0.25-0.2,0,1)[...,None]; refl=env(E1,r)*(1-rough)+env(E2,r)*rough
key=np.array([-0.42,0.66,0.62]); key/=np.linalg.norm(key); hv=key+np.array([0,0,1]); hv/=np.linalg.norm(hv); rim=np.array([0.85,-0.12,0.42]); rim/=np.linalg.norm(rim); hr=rim+np.array([0,0,1]); hr/=np.linalg.norm(hr)
spec=lambda hh,e: np.clip(n@hh,0,1)[...,None]**e
gold=np.array([1.0,0.655,0.235]); light=refl*0.62+spec(hv,38)*2.4*np.array([1,.93,.8])+np.clip(n@key,0,1)[...,None]*0.34+spec(hr,26)*0.75*np.array([.45,.62,1.0])+0.05
lum=light.mean(2,keepdims=True); q=np.clip(lum/1.5,0,1)**0.8; gold=np.array([0.95,0.46,0.095])*(1-q)+np.array([1.0,0.80,0.42])*q   # gold in its own shadow turns to amber
c_gold=light*gold*(0.80+0.40*hf[...,None])
# where the leaf has rubbed off: along edges and in patches of the scan
big=nd.gaussian_filter(np.random.default_rng(5).normal(size=(m.shape[0]//16+1,m.shape[1]//16+1)),2.4*u); big=np.asarray(Image.fromarray((big/big.std()).astype(np.float32)).resize((m.shape[1],m.shape[0]),Image.BICUBIC))
wear=hf*0.9+(rm-rm.mean())*1.4+big*0.10-0.30*np.exp(-d/5); w=np.clip((wear-WEAR)/0.09,0,1)[...,None]
lac=np.array([0.055,0.014,0.010]); c_lac=lac*(0.35+1.3*np.clip(n@key,0,1)[...,None])+spec(hv,70)*0.30+refl*0.018
c=c_lac*(1-w)+c_gold*w; ao=(0.42+0.58*np.clip(d/16,0,1)**0.8)[...,None]; c=c*ao
c=c*0.98; c=c*(1+c/5.0)/(1+c); c=np.clip(c,0,1)**(1/2.2)
al=np.clip(nd.gaussian_filter(m.astype(np.float32),0.5),0,1); o=np.dstack([c,al]); o[...,:3]*=o[...,3:4]
o=o.reshape(H,SS,W,SS,4).mean((1,3)); o[...,:3]/=np.maximum(o[...,3:4],1e-4); Image.fromarray((np.clip(o,0,1)*255).astype(np.uint8),'RGBA').save(OUT)
print(W,H,'gold',round(float(w[m].mean()),2))
