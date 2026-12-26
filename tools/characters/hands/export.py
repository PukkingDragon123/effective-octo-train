# Step 3: writes public/assets/characters/hands/ (hand.bin + textures).
import os
# after bake.py: fades the forearm end, packs hand.bin + textures
import sys;S=os.environ['HAND_WORK'].rstrip('/')+'/';sys.path[:0]=[os.path.dirname(os.path.abspath(__file__)),S+'py']
import numpy as np,json
from scipy.spatial import cKDTree
from scipy.ndimage import gaussian_filter
from mh import *
from PIL import Image
OUT=os.path.abspath(os.path.dirname(os.path.abspath(__file__))+'/../../..')+'/public/assets/characters/hands/'
import os;os.makedirs(OUT,exist_ok=True)
d=np.load(S+'hero.npz');used=d['used'];n0=len(used);pairs=d['pairs'];n1=n0+len(pairs)
# mirrored base vertices
t=cKDTree(B0);dist,mr=t.query(B0[used]*[-1,1,1]);print('mirror err mm',dist.max()*1000)
# mirrored body triangles
key={tuple(sorted(x)):i for i,x in enumerate(base)}
rtL=d['rt'];rtR=np.array([key.get(tuple(sorted(mr[np.searchsorted(used,base[r])])),-1) for r in rtL]);print('rtR missing',(rtR<0).sum(),len(rtL))
HB=['lowerarm_l','hand_l']+[f'{f}_{k}_l' for f in('thumb','index','middle','ring','pinky') for k in('01','02','03','04_leaf')]
hb=[names.index(x) for x in HB];W1=d['W1'];Wh=W1[:,hb];rest=W1.sum(1)-Wh.sum(1);print('non-hand weight max',rest.max())
Wh[:,0]+=rest
o=np.argsort(-Wh,1)[:,:4];w=np.take_along_axis(Wh,o,1);w/=w.sum(1,keepdims=True);w8=np.round(w*255).astype(int);w8[:,0]+=255-w8.sum(1)
secs={};buf=bytearray()
def put(name,a,t):
    a=np.asarray(a).astype(T[t]).ravel()
    while len(buf)%4: buf.append(0)
    secs[name]=dict(o=len(buf),n=len(a),t=t);buf.extend(a.tobytes())
ds=np.abs(d['delta']).max()/32767
put('baseL',used,'u16');put('baseR',mr,'u16');put('triL',rtL,'u16');put('triR',rtR,'u16');put('pairs',pairs,'u16')
put('lin',np.concatenate([B0[used]]),'f32');put('delta',np.round(d['delta']/ds),'i16')
put('weld',d['weld1'],'u16');put('uv',np.round(d['uv1']*65535),'u16');put('tris0',d['F0'],'u16');put('tris1',d['F1'],'u16')
put('si',o,'u8');put('sw',w8,'u8');put('joints',J0[hb],'f32')
nl=(arr(m['mask'])[used]&8)>0;put('nail',np.concatenate([nl,nl[pairs[:,0]]&nl[pairs[:,1]]]),'u8')
gq=np.array(m['bones']['gq'])[hb];put('gq',gq,'f32')
par=[HB.index(names[parent[i]]) if names[parent[i]] in HB else -1 for i in hb]
meta=dict(version=1,n0=n0,n1=n1,nr0=len(d['weld0']),nr1=len(d['weld1']),deltaScale=ds,bones=HB,parent=par,sections=secs)
hdr=json.dumps(meta,separators=(',',':')).encode();hdr+=b' '*((4-len(hdr)%4)%4)
open(OUT+'hand.bin','wb').write(np.array([0x444e4148,len(hdr)],'<u4').tobytes()+hdr+bytes(buf));print('hand.bin',(8+len(hdr)+len(buf))//1024,'KB')
# ------- textures: fade beyond the scan (forearm strip: v decreasing = toward the elbow)
C=np.asarray(Image.open(S+'b_col.png')).astype(float)/255;N=np.asarray(Image.open(S+'b_nrm.png')).astype(float)/255;R=np.asarray(Image.open(S+'b_rgh.png')).astype(float)/255
SZ=C.shape[0]
import pickle
# per texel T-pose x along the arm for the strip: rasterise via vertices
X=(d['delta']+np.concatenate([B0[used],.5*(B0[used][pairs[:,0]]+B0[used][pairs[:,1]])]))[:,0][d['weld1']]
uv1=d['uv1'];st=np.arange(len(uv1))[(uv1[:,0]<.42)&(uv1[:,1]>.765)&(X<.64)]
from scipy.interpolate import griddata
gy,gx=np.mgrid[0:SZ//4,0:SZ//2];xx=griddata(uv1[st],X[st],(gx/SZ,1-gy/SZ),method='nearest')
k=np.ones((SZ,SZ));g=np.clip((gaussian_filter(xx,SZ/300)-.560)/(.582-.560),0,1);sel=(gx/SZ<.43)&(gy/SZ<.24);k[:SZ//4,:SZ//2][sel]=(g*g*(3-2*g))[sel]
hand=uv1[(uv1[:,1]<.765)]
lin=lambda c:np.where(c<=.04045,c/12.92,((c+.055)/1.055)**2.4);srgb=lambda c:np.where(c<=.0031308,c*12.92,1.055*np.clip(c,0,None)**(1/2.4)-.055)
L=lin(C)
# reference = back of the hand + forearm colour (what uSkinCol stands for)
cy,cx=int(SZ*.60),int(SZ*.42);ref=np.median(L[int(SZ*.42):int(SZ*.62),int(SZ*.25):int(SZ*.55)].reshape(-1,3),0);print('dorsal ref linear',ref.round(4))
L=ref+(L-ref)*k[...,None];C=srgb(L)
N=np.stack([.5+(N[...,0]-.5)*k,.5+(N[...,1]-.5)*k,R],-1)
R0=np.median(R);print('rough median',R0)
Image.fromarray((np.clip(C,0,1)*255+.5).astype('u1')).save(OUT+'hand_col.webp',quality=88,method=6)
Image.fromarray((np.clip(N,0,1)*255+.5).astype('u1')).save(OUT+'hand_nrm.webp',quality=92,method=6)
# ------- tileable skin micro-relief (Skin Human 002): high-passed normal xy + cavity
n2=np.asarray(Image.open(S+'skin/s2n.png').convert('RGB')).astype(float)/255*2-1
c2=np.asarray(Image.open(S+'skin/s2c.png').convert('RGB')).astype(float)/255
hp=lambda a,s:a-gaussian_filter(a,s,mode='wrap')
nx,ny=hp(n2[...,0],40),hp(n2[...,1],40);cv=hp(c2.mean(2),30);print('det std',nx.std(),ny.std(),cv.std())
D=np.stack([.5+nx/(6*nx.std()),.5+ny/(6*ny.std()),.5+cv/(7*cv.std())],-1)
im=Image.fromarray((np.clip(D,0,1)*255).astype('u1')).resize((1024,1024),Image.LANCZOS);im.save(OUT+'skin_detail.webp',quality=72,method=6)
json.dump(dict(ref=ref.tolist(),rough=R0),open(S+'ref.json','w'))
