# Cuts the scanned leaf sheets (ambientCG LeafSet / Foliage / StickSet, Poly Haven plant textures, all CC0) into
# single-leaf sprites for bake_cards.py:  python3 -I cut_sprites.py <source dir>
# <source dir>: acg/<Id>/<Id>_2K-PNG_*.png, ph/<asset>/textures/*_2k.jpg + ph/<asset>/alpha.png, and banana_blade.png
# (a cut-free crop of the project's banana photo). Writes sheets/, boxes.json and sprites.json there: per leaf the
# base, tip and half width (0..1) and its mean linear colour.
import json, os, sys
from collections import deque
import numpy as np
from PIL import Image, ImageFilter
Image.MAX_IMAGE_PIXELS = None
B = os.path.join(os.path.abspath(sys.argv[1]), '')
def acg(n): return (f'{B}acg/{n}/{n}_2K-PNG_Color.png',f'{B}acg/{n}/{n}_2K-PNG_Opacity.png',f'{B}acg/{n}/{n}_2K-PNG_NormalGL.png')
def ph(a,p='_leaves'): return (f'{B}ph/{a}/textures/{a}{p}_diff_2k.jpg',f'{B}ph/{a}/alpha.png',f'{B}ph/{a}/textures/{a}{p}_nor_gl_2k.jpg')
SETS={n:acg(n) for n in 'LeafSet004 LeafSet008 LeafSet011 LeafSet013 LeafSet014 LeafSet018 LeafSet022 LeafSet023 LeafSet024 Foliage001 Foliage002 Foliage006 Foliage008 StickSet001'.split()}
SETS.update(jacaranda=ph('jacaranda_tree'),island=ph('island_tree_01'),shrub02=ph('shrub_02',''),shrub04=ph('shrub_04',''),fern=ph('fern_02',''),pachira=ph('pachira_aquatica_01'),weed=ph('weed_plant_02',''),nettle=ph('nettle_plant',''),grass=ph('grass_medium_01',''))
P=f'{B}ph/potted_plant_02/'
if os.path.exists(P+'leaves_diff.jpg'): SETS['potted']=(P+'leaves_diff.jpg',P+'leaves_alpha.png',P+'leaves_nor_gl.jpg')
P=f'{B}ph/tree_small_02/'
SETS['tsmall']=(P+'leaves_diff.jpg',P+'leaves_alpha.png',P+'leaves_nor_gl.jpg')
def alpha8(p):
    a=Image.open(p)
    if a.mode.startswith('I'): return Image.fromarray((np.asarray(a).astype(np.uint32)//257).clip(0,255).astype(np.uint8))
    if a.mode=='RGBA':
        A=np.asarray(a); return Image.fromarray(A[...,3] if A[...,3].std()>20 else A[...,0])
    return a.convert('L')
def label(m):
    H,W=m.shape;lab=np.zeros((H,W),np.int32);n=0
    ys,xs=np.nonzero(m)
    for y0,x0 in zip(ys,xs):
        if lab[y0,x0]:continue
        n+=1;q=deque([(y0,x0)]);lab[y0,x0]=n
        while q:
            y,x=q.popleft()
            for dy in(-1,0,1):
                for dx in(-1,0,1):
                    yy,xx=y+dy,x+dx
                    if 0<=yy<H and 0<=xx<W and m[yy,xx] and not lab[yy,xx]:lab[yy,xx]=n;q.append((yy,xx))
    return lab,n
out={}
os.makedirs(B+'sheets',exist_ok=True)
for k,(c,a,nm) in SETS.items():
    try:
        A=alpha8(a);small=np.asarray(A.resize((512,512),Image.BOX))>110
    except Exception as e: print(k,e);continue
    lab,n=label(small);sz=A.size[0]/512;boxes=[]
    for i in range(1,n+1):
        ys,xs=np.nonzero(lab==i)
        if len(ys)<60:continue
        boxes.append([float(xs.min()*sz),float(ys.min()*sz),float((xs.max()+1)*sz),float((ys.max()+1)*sz)])
    out[k]=boxes
box=out
W={ # set: (indices, tip direction)
 'LeafSet004':([0,1,2,3,4,5],'U'),'LeafSet008':([0,1,2,3,4,5],'R'),'LeafSet011':([0,1,2,3,4,5],'U'),'LeafSet013':([0,1,2,3,4],'U'),
 'LeafSet014':([0,1,2,3,4,5],'U'),'LeafSet018':([0,1,2],'U'),'LeafSet022':([0,1,2,3,4,5],'U'),'LeafSet023':([0,1,2,3,4,5],'R'),'LeafSet024':([0,1,2,3,4,5,6,7,8],'U'),
 'Foliage001':([0,2,3,4,5,6,8],'U'),'Foliage002':([0,1,2,3],'U'),'Foliage006':([0,2,3,4,6,7,9],'U'),'Foliage008':([0,1,3,4,5,6],'R'),'StickSet001':([0,1,2,3,4,5],'U'),
 'island':([0,1,2,4,5,6,7],'U'),'shrub02':([1,2,3,5,6,7],'U'),'shrub04':([1,2,4,5,7,8,9,10],'U'),'fern':([0,1,2,3,4],'U'),'weed':([0],'D'),
}
MAN={ # hand boxes in 512 px units: jacaranda fronds, potted arrow leaves (base = petiole notch), pachira palmate (centre)
 'jacaranda':[((108,140),(508,118),70),((8,254),(212,262),66),((512,408),(136,442),66)],
 'potted':[((114,304),(110,4),104),((290,215),(296,10),66),((112,420),(112,285),68),((312,504),(318,228),108)],
 'pachira':[((165,193),(165,20),105),((389,155),(389,18),102),((161,398),(161,235),112),((385,380),(385,232),104)],
}
lin=lambda c:np.where(c<=0.04045,c/12.92,((c+0.055)/1.055)**2.4)
out={}
for k,(cp,ap,np_) in SETS.items():
    if k not in W and k not in MAN: continue
    A=alpha8(ap);S,SH=A.size;ar=SH/S;a=np.asarray(A)/255.0
    C=np.asarray(Image.open(cp).convert('RGB').resize((512,512),Image.BOX))/255.0;a5=np.asarray(A.resize((512,512),Image.BOX))/255.0
    L=[]
    if k in W:
        idx,d=W[k]
        for i in idx:
            x0,y0,x1,y1=[int(v) for v in box[k][i]];Y0,Y1=y0,y1;y0=int(y0*ar);y1=int(y1*ar)
            sub=a[y0:y1,x0:x1]
            if d in'UD':
                n=max(3,int(sub.shape[0]*0.03));top=sub[:n].sum(0);bot=sub[-n:].sum(0);xs=np.arange(sub.shape[1])
                tx=(top*xs).sum()/max(top.sum(),1e-6);bx=(bot*xs).sum()/max(bot.sum(),1e-6)
                t=(x0+tx,y0);b=(x0+bx,y1)
                if d=='D':t,b=(x0+bx,y1),(x0+tx,y0)
            else:
                n=max(3,int(sub.shape[1]*0.03));l=sub[:,:n].sum(1);r=sub[:,-n:].sum(1);ys=np.arange(sub.shape[0])
                b=(x0,y0+(l*ys).sum()/max(l.sum(),1e-6));t=(x1,y0+(r*ys).sum()/max(r.sum(),1e-6))
            # half width: extent of the alpha perpendicular to base->tip
            ys,xs=np.nonzero(sub>0.3);px=xs+x0;py=ys+y0
            ax=np.array(t)-np.array(b);ln=np.hypot(*ax);ax/=ln;pr=(px-b[0])*-ax[1]+(py-b[1])*ax[0]
            hw=np.abs(pr).max()+2
            m=a5[int(Y0*512/S):int(Y1*512/S)+1,int(x0*512/S):int(x1*512/S)+1];c=C[int(Y0*512/S):int(Y1*512/S)+1,int(x0*512/S):int(x1*512/S)+1]
            mean=(lin(c)*m[...,None]).sum((0,1))/m.sum()
            L.append(dict(b=[float(v)/S for v in b],t=[float(v)/S for v in t],hw=float(hw)/S,mean=mean.tolist()))
    else:
        for b,t,hw in MAN[k]:
            x0,x1=sorted((b[0],t[0]));y0,y1=sorted((b[1],t[1]))
            if x1-x0<y1-y0:x0-=hw;x1+=hw
            else:y0-=hw;y1+=hw
            s=(slice(max(0,int(y0)),int(y1)),slice(max(0,int(x0)),int(x1)))
            mean=(lin(C[s])*a5[s][...,None]).sum((0,1))/max(a5[s].sum(),1)
            L.append(dict(b=[v/512 for v in b],t=[v/512 for v in t],hw=hw/512,mean=mean.tolist()))
    # one clean alpha png next to the sheet
    ap2=B+f'sheets/{k}_a.png'
    if k in W and k!='Foliage002':
        lab,n=label(np.asarray(A.resize((512,512),Image.BOX))>110);keep=np.zeros((512,512),bool)
        for i in W[k][0]:
            x0,y0,x1,y1=[int(round(v*512/S)) for v in box[k][i]];q=lab[y0:y1,x0:x1];ids,ct=np.unique(q[q>0],return_counts=True);keep|=lab==ids[ct.argmax()]
        mk=Image.fromarray((keep*255).astype(np.uint8)).filter(ImageFilter.MaxFilter(5)).resize((S,SH),Image.BILINEAR)
        A=Image.fromarray(np.minimum(np.asarray(A),np.asarray(mk)))
    A.save(ap2)
    out[k]=dict(color=cp,alpha=ap2,normal=np_,ar=ar,sprites=L)
json.dump(out,open(B+'sprites.json','w'));print({k:len(v['sprites']) for k,v in out.items()})
