# Blood scans -> thickness maps (spatter.webp, prints.webp). usage, in the folder with the downloads: mkblood.py outdir
# Sources and licences: docs/credits/textures.md, "Blood". 1 spatters (Attinger et al. 2018), 2 ink hands, strokes and
# the pool, 3 darkness -> liquid height: a drop stands higher the wider it is, so the height follows the distance to
# the scanned outline.
import sys,numpy as np
from scipy import ndimage as nd
from PIL import Image,ImageFilter
Image.MAX_IMAGE_PIXELS=None
X='dl_spatter/x/'
def dens(im):
    a=np.asarray(im.convert('RGB')).astype(np.float32)/255
    p=np.percentile(a.reshape(-1,3),90,axis=0)
    a=np.clip(a/p,0.02,1)
    d=-np.log(a[...,1])*0.62-np.log(a[...,0])*0.9   # green: thin film; red only falls where it is thick
    return np.clip(d-0.07,0,None)
def crop(n,x,y,w,S=1024):
    im=Image.open(f'{X}{n}/{n}.jpg'); s=im.size; im.draft('RGB',(s[0]//2,s[1]//2)); k=s[0]/im.size[0]
    im=im.crop(tuple(int(v/k) for v in (x,y,x+w,y+w)))
    d=dens(im); 
    im=Image.fromarray(d).resize((S,S),Image.BOX if d.shape[0]>S else Image.LANCZOS)
    return np.asarray(im).copy()
def edge(a,m=70):
    S=a.shape[0]; u=np.minimum(np.arange(S),np.arange(S)[::-1])/m
    # drops that touch the tile border are dropped whole (connected parts), never cut or faded
    L,n=nd.label(a>0.05); b=np.unique(np.concatenate([L[0],L[-1],L[:,0],L[:,-1]])); b=b[b>0]
    return np.where(np.isin(L,b),0,a)
def norm(a,g=1.0,top=99.7):
    v=a[a>0.05]; t=np.percentile(v,top); return np.clip(a/t,0,1)**g
def hand(pg,plate_top,plate_bot):
    a=np.asarray(Image.open(f'dl_hand/h{pg}-{pg}.png').convert('L')).astype(np.float32)
    h,w=a.shape
    # inside the black plate
    ys,xs=np.where(nd.minimum_filter(a,3)<30); 
    x0,x1,y0,y1=int(np.percentile(xs,.5))+10,int(np.percentile(xs,99.5))-10,int(np.percentile(ys,.5))+10,int(np.percentile(ys,99.5))-10
    a=a[y0:y1,x0:x1]
    lo,hi=(88,168) if pg==281 else (74,128)
    t=np.clip((a-lo)/(hi-lo),0,1)          # contact areas only: the drawn-round grey background goes
    m=nd.binary_opening(t>.12,iterations=3); L,n=nd.label(nd.binary_dilation(m,iterations=4))
    sz=nd.sum(m,L,range(1,n+1)); keep=np.isin(L,1+np.where(sz>350)[0]); t=t*keep
    return t
def square(t,S=1024,pad=0.06,flip=False):
    ys,xs=np.where(t>.15); t=t[ys.min():ys.max()+1,xs.min():xs.max()+1]; h,w=t.shape; s=max(h,w); s=int(s*(1+pad*2))
    c=np.zeros((s,s),np.float32); y=(s-h)//2; x=(s-w)//2; c[y:y+h,x:x+w]=t
    if flip: c=c[:,::-1]
    return np.asarray(Image.fromarray(c).resize((S,S),Image.LANCZOS)).clip(0,1).copy()
def stroke(path,box,ang,W=1024,H=512):
    im=Image.open(path).convert('L'); k=im.size[0]/560
    im=im.crop(tuple(int(v*k) for v in box)); a=255-np.asarray(im).astype(np.float32); a=np.clip((a-26)/170,0,1)
    L,n=nd.label(nd.binary_dilation(a>.12,iterations=2)); sz=nd.sum(a,L,range(1,n+1)); a=a*(L==1+int(np.argmax(sz)))
    a=np.asarray(Image.fromarray(a).rotate(ang,expand=True,resample=Image.BICUBIC)); ys,xs=np.where(a>.1); a=a[ys.min():ys.max()+1,xs.min():xs.max()+1]
    c=np.zeros((H,W),np.float32); b=np.asarray(Image.fromarray(a).resize((W-40,H-40),Image.LANCZOS)); c[20:-20,20:-20]=b
    return c.clip(0,1)
def pool():
    # one large drip stain at the scanner's full 600 dpi: its outline is what a pool's edge looks like
    im=Image.open(f'{X}HP_50/HP_50.jpg'); d=dens(im.reduce(4)); L,n=nd.label(d>.08); sz=nd.sum(d>.08,L,range(1,n+1)); i=1+int(np.argmax(sz)); o=nd.find_objects(L)[i-1]
    ys,xs=[(s.start*4,s.stop*4) for s in o]; cx,cy=(xs[0]+xs[1])//2,(ys[0]+ys[1])//2; r=int(max(xs[1]-xs[0],ys[1]-ys[0])*.72); print('pool',cx,cy,r)
    d=dens(im.crop((cx-r,cy-r,cx+r,cy+r))); d=np.asarray(Image.fromarray(d/np.percentile(d[d>.1],97)).resize((1024,1024),Image.LANCZOS)).clip(0,1)
    m=nd.binary_fill_holes(nd.gaussian_filter(d,1.2)>.035); L,n=nd.label(m); b=np.unique(np.concatenate([L[0],L[-1],L[:,0],L[:,-1]])); m&=~np.isin(L,b[b>0])
    e=nd.distance_transform_edt(m); return np.clip((1-np.exp(-e/26))*.86+.14*d,0,1)*m
def dome(a, d0):
    m = a > 0.07
    d = nd.gaussian_filter(nd.distance_transform_edt(m), 1.0) * m
    h = 1 - np.exp(-d / d0)
    return np.clip(h * (0.55 + 0.45 * a) + 0.10 * a * m, 0, 1)
if __name__=='__main__':
    T=[('HP_34',5760,13088,7000),('HP_4',3200,13310,7000),('HP_52',4608,288,7000),('C4',5184,14304,7000)]
    A=np.zeros((2048,2048),np.float32)
    for i,(n,x,y,w) in enumerate(T):
        a=norm(edge(crop(n,x,y,w))); print(n,a.mean(),(a>.1).mean()); A[(i//2)*1024:(i//2)*1024+1024,(i%2)*1024:(i%2)*1024+1024]=a
    im=Image.fromarray((A*255).astype(np.uint8)); im.save('spatter.png'); im.convert('RGB').save('spatter.webp',quality=82,method=6)
    im.crop((300,300,1000,1000)).save('sp_crop.png')
    A=np.zeros((2048,2048),np.float32)
    A[:1024,:1024]=square(hand(281,0,0)); A[:1024,1024:]=square(hand(293,0,0))
    A[1024:1536,:1024]=stroke('dl_grunge/grunge_brushes/raw_scans/scan1.jpg',(636,268,750,520) if False else (76,268,190,520),-107+180)
    A[1536:,:1024]=stroke('dl_grunge/grunge_brushes/raw_scans/scan0.jpg',(212,495,392,740),-123+180)
    A[1024:,1024:]=pool()
    im=Image.fromarray((A*255).astype(np.uint8)); im.save('prints.png'); im.convert('RGB').save('prints.webp',quality=82,method=6); im.resize((900,900)).save('prints_s.png')
    sp, pr, out = 'spatter.png', 'prints.png', sys.argv[1]
    A = np.asarray(Image.open(sp).convert('L')).astype(np.float32) / 255
    for j in range(2):
        for i in range(2):
            s = np.s_[j * 1024:(j + 1) * 1024, i * 1024:(i + 1) * 1024]
            A[s] = dome(A[s], 6.5 if (j, i) != (1, 1) else 5.0)
    Image.fromarray((A * 255).astype(np.uint8)).convert('RGB').save(out + '/spatter.webp', quality=84, method=6)
    B = np.asarray(Image.open(pr).convert('L')).astype(np.float32) / 255
    s = np.s_[1024:, 1024:]
    B[s] = dome(B[s], 26.0)
    Image.fromarray((B * 255).astype(np.uint8)).convert('RGB').save(out + '/prints.webp', quality=84, method=6)
