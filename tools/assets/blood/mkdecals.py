# thickness maps (one grey channel) from the CC BY 4.0 blood spatter scans of Attinger et al. 2018
import sys,numpy as np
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
    from scipy import ndimage as nd
    L,n=nd.label(a>0.05); b=np.unique(np.concatenate([L[0],L[-1],L[:,0],L[:,-1]])); b=b[b>0]
    return np.where(np.isin(L,b),0,a)
def norm(a,g=1.0,top=99.7):
    v=a[a>0.05]; t=np.percentile(v,top); return np.clip(a/t,0,1)**g
if __name__=='__main__':
    T=[('HP_34',5760,13088,7000),('HP_4',3200,13310,7000),('HP_52',4608,288,7000),('C4',5184,14304,7000)]
    A=np.zeros((2048,2048),np.float32)
    for i,(n,x,y,w) in enumerate(T):
        a=norm(edge(crop(n,x,y,w))); print(n,a.mean(),(a>.1).mean()); A[(i//2)*1024:(i//2)*1024+1024,(i%2)*1024:(i%2)*1024+1024]=a
    im=Image.fromarray((A*255).astype(np.uint8)); im.save('spatter.png'); im.convert('RGB').save('spatter.webp',quality=82,method=6)
    im.crop((300,300,1000,1000)).save('sp_crop.png')
