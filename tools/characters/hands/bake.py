# Step 2: bake.py [size]: colour, tangent normal and roughness from the scan into the hand atlas.
import os
import sys;S=os.environ['HAND_WORK'].rstrip('/')+'/';sys.path[:0]=[os.path.dirname(os.path.abspath(__file__)),S+'py']
import numpy as np,trimesh,pickle,scipy.sparse as sp,scipy.sparse.linalg as spl
from scipy.spatial import cKDTree
from scipy.ndimage import distance_transform_edt
from krload import kr
from mh import *
from PIL import Image
SZ=int(sys.argv[1]) if len(sys.argv)>1 else 1024
d=np.load(S+'fit1.npz');C0,used=d['C'],d['used'];X0=d['X'];Fw0=d['F'];f=pickle.load(open(S+'fit.pkl','rb'));Xf=f['Xf']
I=lambda n:names.index(n)
P,U,T=kr();tm=trimesh.Trimesh(P,T,process=False);w=tm.copy();w.merge_vertices(merge_tex=True,merge_norm=True);KV,KN=np.asarray(w.vertices),np.asarray(w.vertex_normals)
kvid=cKDTree(KV).query(P)[1];PN=KN[kvid]
idx=-np.ones(nb,int);idx[used]=np.arange(len(used))
# render tris of the region (body triangle order)
rt=np.where((idx[base]>=0).all(1)&np.isin(np.arange(len(base)),np.where((idx[base]>=0).all(1))[0]))[0]
rt=np.array([t for t in rt if (B0[base[t]][:,0]>.50).all()])
assert len(rt)==len(Fw0) and (idx[base[rt]]==Fw0).all()
Rt=tris[rt];rvu=np.unique(Rt);ri=-np.ones(len(rv),int);ri[rvu]=np.arange(len(rvu));F0=ri[Rt];weld0=idx[rv[rvu]];uv0=uv[rvu].astype(float)
# islands
par=np.arange(len(rvu))
def find(a):
    while par[a]!=a: par[a]=par[par[a]];a=par[a]
    return a
for t in F0:
    for k in(1,2):
        a,b=find(t[0]),find(t[k])
        if a!=b: par[b]=a
root=np.array([find(i) for i in range(len(rvu))]);isl=[np.where(root==r)[0] for r in np.unique(root)];isl.sort(key=len,reverse=True)
print('islands',[(len(i),uv0[i].min(0).round(3).tolist(),uv0[i].max(0).round(3).tolist()) for i in isl])
A=np.zeros_like(uv0);h=isl[0];lo,hi=uv0[h].min(0),uv0[h].max(0);s=.965/max(hi-lo)
A[h]=(uv0[h]-lo)*s+.0175
for k,o in enumerate(isl[1:]):
    q=uv0[o];l2,h2=q.min(0),q.max(0);t=(q-l2)/(h2-l2)
    if k==0: A[o]=np.stack([.012+t[:,1]*.40,.985-(1-t[:,0])*.215],1)   # forearm strip: top-left corner
    else: A[o]=np.stack([.012+t[:,1]*.03+.05*k,.75+t[:,0]*.02],1)
# ---- one subdivision level (render + weld), Hermite midpoints
def subdiv(V,Fr,weld,uvr):
    Fw=weld[Fr];N=np.asarray(trimesh.Trimesh(V,Fw,process=False).vertex_normals)
    em={};pairs=[];rm={};rweld=list(weld);ruv=[tuple(x) for x in uvr];out=[]
    def m(a,b):
        k=(a,b) if a<b else (b,a)
        if k in rm: return rm[k]
        wa,wb=weld[a],weld[b];e=(wa,wb) if wa<wb else (wb,wa)
        if e not in em: em[e]=len(V)+len(pairs);pairs.append(e)
        rm[k]=len(rweld);rweld.append(em[e]);ruv.append(tuple((uvr[a]+uvr[b])/2));return rm[k]
    for a,b,c in Fr:
        ab,bc,ca=m(a,b),m(b,c),m(c,a);out+=[(a,ab,ca),(ab,b,bc),(ca,bc,c),(ab,bc,ca)]
    pairs=np.array(pairs);a,b=pairs.T;dd=V[b]-V[a];d0=(dd*N[a]).sum(1)[:,None];d1=(dd*N[b]).sum(1)[:,None]
    mid=.5*(V[a]+V[b])+.125*(d1*N[b]-d0*N[a])
    return np.concatenate([V,mid]),np.array(out),np.array(rweld),np.array(ruv),pairs
C1,F1,weld1,uv1,pairs=subdiv(C0,F0,weld0,A)
X1lin=np.concatenate([X0,.5*(X0[pairs[:,0]]+X0[pairs[:,1]])])
W0_=W[used];W1=np.concatenate([W0_,.5*(W0_[pairs[:,0]]+W0_[pairs[:,1]])])
Fw1=weld1[F1];n=len(C1);print('level1 verts',n,'render',len(weld1),'tris',len(F1))
fore=X1lin[:,0]<.578
kt=cKDTree(KV)
E_=np.unique(np.sort(np.concatenate([Fw1[:,[0,1]],Fw1[:,[1,2]],Fw1[:,[2,0]]]),1),axis=0);Ei=np.concatenate([E_,E_[:,::-1]])
el=np.linalg.norm(C1[Ei[:,0]]-C1[Ei[:,1]],axis=1);we=np.median(el)/np.maximum(el,np.median(el)*.3)
Lp=(sp.diags(np.bincount(Ei[:,0],we,n))-sp.coo_matrix((we,(Ei[:,0],Ei[:,1])),shape=(n,n))).tocsr()
C=C1.copy();lap0=Lp@C1
for it in range(12):
    N=np.asarray(trimesh.Trimesh(C,Fw1,process=False).vertex_normals)
    dd,i=kt.query(C,k=16);cos=np.einsum('nd,nkd->nk',N,KN[i]);j=(dd+(cos<.6)*10).argmin(1);r=np.arange(n);ii=i[r,j];ok=(cos[r,j]>.6)&(dd[r,j]<.05)&~fore
    tgt=C-KN[ii]*((C-KV[ii])*KN[ii]).sum(1)[:,None]
    a=.25;AA=a*(Lp.T@Lp)+sp.diags(ok*1.+2e-3);bb=a*(Lp.T@lap0)+(ok*1.)[:,None]*tgt+2e-3*C
    C=spl.splu(AA.tocsc()).solve(bb)
print('level1 dist mm',np.round(np.percentile(np.linalg.norm(C-KV[kt.query(C)[1]],axis=1)[~fore],[50,95])*90,2))
# ---- unpose to the T-pose
M=np.zeros((n,3,3));tt=np.zeros((n,3));sw=np.zeros(n)
for nme in Xf:
    R,sc,a,ka,q=Xf[nme];wv=W1[:,I(nme)].copy()
    if nme.endswith('_03_l'): wv=wv+W1[:,I(nme.replace('_03_','_04_leaf_'))]
    B=sc*np.eye(3)
    if q is not None: L,ax=q;B=sc*(np.eye(3)-np.outer(ax,ax))+L*np.outer(ax,ax)
    B=R@B;M+=wv[:,None,None]*B;tt+=wv[:,None]*(ka-B@a);sw+=wv
M/=sw[:,None,None];tt/=sw[:,None]
X1=np.linalg.solve(M,(C-tt)[:,:,None])[:,:,0]
X1h=X1.copy()
# fade to the MakeHuman forearm beyond the scan
k=np.clip((X1lin[:,0]-.552)/(.588-.552),0,1);k=k*k*(3-2*k)
delta=(X1-X1lin)*k[:,None]
print('delta mm max',np.linalg.norm(delta,axis=1).max()*1000,'median',np.median(np.linalg.norm(delta,axis=1))*1000)
np.savez(S+'hero.npz',X1lin=X1lin,delta=delta,F1=F1,weld1=weld1,uv1=uv1,pairs=pairs,used=used,rt=rt,F0=F0,weld0=weld0,uv0=A,C=C,W1=W1)
trimesh.Trimesh(X1lin+delta,Fw1,process=False).export(S+'hero_t.ply')
# ---- texel bake
h_,w_=SZ,SZ
N1=np.asarray(trimesh.Trimesh(C,Fw1,process=False).vertex_normals)
tri=-np.ones((SZ,SZ),int);bar=np.zeros((SZ,SZ,3))
px=uv1*SZ;px[:,1]=SZ-px[:,1]
for t,(a,b,c) in enumerate(F1):
    p=px[[a,b,c]];x0,y0=np.floor(p.min(0)-1).astype(int);x1,y1=np.ceil(p.max(0)+1).astype(int);x0,y0=max(x0,0),max(y0,0);x1,y1=min(x1,SZ-1),min(y1,SZ-1)
    if x1<x0 or y1<y0: continue
    yy,xx=np.mgrid[y0:y1+1,x0:x1+1];q=np.stack([xx+.5,yy+.5],-1)-p[0];e1,e2=p[1]-p[0],p[2]-p[0];D=e1[0]*e2[1]-e1[1]*e2[0]
    if abs(D)<1e-9: continue
    v=(q[...,0]*e2[1]-q[...,1]*e2[0])/D;w2=(e1[0]*q[...,1]-e1[1]*q[...,0])/D;u=1-v-w2;mm=(u>-.02)&(v>-.02)&(w2>-.02)
    tri[y0:y1+1,x0:x1+1][mm]=t;bar[y0:y1+1,x0:x1+1][mm]=np.stack([u,v,w2],-1)[mm]
yy,xx=np.where(tri>=0);t=tri[yy,xx];b=bar[yy,xx]
p=(C[Fw1[t]]*b[:,:,None]).sum(1);nn=(N1[Fw1[t]]*b[:,:,None]).sum(1);nn/=np.linalg.norm(nn,axis=1)[:,None]
# smooth tangents
e1=C[Fw1[:,1]]-C[Fw1[:,0]];e2=C[Fw1[:,2]]-C[Fw1[:,0]];d1=uv1[F1[:,1]]-uv1[F1[:,0]];d2=uv1[F1[:,2]]-uv1[F1[:,0]];D=d1[:,0]*d2[:,1]-d1[:,1]*d2[:,0];D=np.where(abs(D)<1e-12,1e-12,D)
Tu=(e1*d2[:,1:]-e2*d1[:,1:])/D[:,None];Tv=(e2*d1[:,:1]-e1*d2[:,:1])/D[:,None];ar=np.linalg.norm(np.cross(e1,e2),axis=1)[:,None]
VT=np.zeros((len(uv1),3));VB=VT.copy()
for q in range(3): np.add.at(VT,F1[:,q],Tu*ar);np.add.at(VB,F1[:,q],Tv*ar)
den=np.zeros((len(uv1),1));[np.add.at(den,F1[:,q],ar) for q in range(3)];VT/=den;VB/=den
Tt=(VT[F1[t]]*b[:,:,None]).sum(1);Bt=(VB[F1[t]]*b[:,:,None]).sum(1)
Tt-=nn*(Tt*nn).sum(1)[:,None];Bt-=nn*(Bt*nn).sum(1)[:,None];sc=1/np.sqrt(np.maximum((Tt**2).sum(1),(Bt**2).sum(1)))[:,None];Tt*=sc;Bt*=sc
ray=trimesh.ray.ray_pyembree.RayMeshIntersector(tm)
def cast(o,dr):
    ti=np.asarray(ray.intersects_first(o,dr));H=np.full((len(o),3),1e9);ok=ti>=0;tv=P[T[ti[ok]]]
    n_=np.cross(tv[:,1]-tv[:,0],tv[:,2]-tv[:,0]);tt_=((tv[:,0]-o[ok])*n_).sum(1)/((dr[ok]*n_).sum(1)+1e-20);H[ok]=o[ok]+dr[ok]*tt_[:,None];return ti,H,np.linalg.norm(H-o,axis=1)
eps=nn*2e-4
i1,h1,l1=cast(p-eps,nn);i2,h2,l2=cast(p+eps,-nn)
fn_=np.asarray(tm.face_normals)
def comp(i): return np.where(i>=0,(fn_[i]*nn).sum(1),-1)
l1=np.where(comp(i1)>.15,l1,9);l2=np.where(comp(i2)>.15,l2,9);use1=l1<l2;hi=np.where(use1,i1,i2);hp=np.where(use1[:,None],h1,h2);dist=np.minimum(l1,l2);good=dist<.07;print('texels',len(p),'hit',good.mean())
tv=P[T[hi]];v0,v1,v2=tv[:,1]-tv[:,0],tv[:,2]-tv[:,0],hp-tv[:,0];d00,d01,d11,d20,d21=[(a_*b_).sum(1) for a_,b_ in((v0,v0),(v0,v1),(v1,v1),(v2,v0),(v2,v1))];dn=d00*d11-d01**2+1e-30;bv=np.clip((d11*d20-d01*d21)/dn,0,1);bw=np.clip((d00*d21-d01*d20)/dn,0,1);kb=np.stack([1-bv-bw,bv,bw],1)
kuv=(U[T[hi]]*kb[:,:,None]).sum(1);kn=(PN[T[hi]]*kb[:,:,None]).sum(1);kn/=np.linalg.norm(kn,axis=1)[:,None]+1e-20
def samp(f,srgb=False):
    from scipy.ndimage import map_coordinates
    im=np.asarray(Image.open(S+f).convert('RGB')).astype(float)/255;H,W_=im.shape[:2]
    return np.stack([map_coordinates(im[:,:,c],[kuv[:,1]*H-.5,kuv[:,0]*W_-.5],order=3,mode='nearest') for c in range(3)],1)
col=samp('kr/0.peg');orm=samp('kr/1.png');nmk=samp('kr/2.png')*2-1
e1=v0;e2=v1;u_=U[T[hi]];d1=u_[:,1]-u_[:,0];d2=u_[:,2]-u_[:,0];D=d1[:,0]*d2[:,1]-d1[:,1]*d2[:,0];D=np.where(abs(D)<1e-14,1e-14,D)
kT=(e1*d2[:,1:]-e2*d1[:,1:])/D[:,None];kB=-(e2*d1[:,:1]-e1*d2[:,:1])/D[:,None]
kT-=kn*(kT*kn).sum(1)[:,None];kT/=np.linalg.norm(kT,axis=1)[:,None]+1e-20;s_=np.sign((np.cross(kn,kT)*kB).sum(1))[:,None];kB=np.cross(kn,kT)*s_
wn=kT*nmk[:,:1]+kB*nmk[:,1:2]+kn*nmk[:,2:];wn/=np.linalg.norm(wn,axis=1)[:,None]
Mx=np.stack([Tt,Bt,nn],2);ln=np.linalg.solve(Mx+np.eye(3)*1e-9,wn[:,:,None])[:,:,0];ln[:,2]=np.maximum(ln[:,2],.12);ln/=np.linalg.norm(ln,axis=1)[:,None]
def put(v,fill):
    im=np.tile(np.array(fill,float),(SZ,SZ,1));ok=np.zeros((SZ,SZ),bool);im[yy[good],xx[good]]=v[good];ok[yy[good],xx[good]]=True
    ix=distance_transform_edt(~ok,return_distances=False,return_indices=True);return im[ix[0],ix[1]]
C_=put(np.clip(col*(.45+.55*orm[:,:1]),0,1),(.5,.35,.28));N_=put(ln*.5+.5,(.5,.5,1));R_=put(orm[:,1:2],(.5,))
Image.fromarray((np.clip(C_,0,1)*255).astype('u1')).save(S+'b_col.png');Image.fromarray((np.clip(N_,0,1)*255).astype('u1')).save(S+'b_nrm.png');Image.fromarray((np.clip(R_[:,:,0],0,1)*255).astype('u1')).save(S+'b_rgh.png')
