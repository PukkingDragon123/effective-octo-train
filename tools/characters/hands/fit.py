# Step 1: registers the MakeHuman hand on the scan (posed joints, non-rigid ICP), un-poses it to the T-pose.
import os
import sys;S=os.environ['HAND_WORK'].rstrip('/')+'/';sys.path[:0]=[os.path.dirname(os.path.abspath(__file__)),S+'py']
import numpy as np,trimesh,scipy.sparse as sp,scipy.sparse.linalg as spl
from scipy.spatial import cKDTree
from krload import kr
from mh import *
from PIL import Image
P,U,T=kr()
tm=trimesh.Trimesh(P,T,process=False);tm.merge_vertices(merge_tex=True,merge_norm=True)
KV=np.asarray(tm.vertices);KN=np.asarray(tm.vertex_normals);print('kr welded',len(KV))
ray=trimesh.ray.ray_pyembree.RayMeshIntersector(tm)
def mid(o,d,near=0):
    loc,_,_=ray.intersects_location([o],[d],multiple_hits=True);t=np.sort((loc-o)@d);return o+d*(t[near]+t[near+1])/2
def px(u,v,near=0): return mid(np.array([3.,(u-700)*.001,-.35+(700-v)*.001]),np.array([-1.,0,0]),near)
def ny(u,v,near=0): return mid(np.array([(u-700)*.001,-3.,-.35+(700-v)*.001]),np.array([0,1.,0]),near)
K={}
K['index']=[px(405,460),px(338,775),px(330,1012),px(312,1262)]
K['middle']=[px(565,460),px(553,815),px(545,1080),px(545,1330)]
K['ring']=[px(755,465),px(748,780),px(748,1035),px(732,1218)]
K['pinky']=[px(905,500),px(925,755),px(915,925),px(868,1085)]
K['thumb']=[None,ny(690,350),ny(715,610),ny(732,900)]
for f in ('index','middle','ring','pinky'):  # MCP: the joint sits ~0.10 under the knuckle, not mid palm
    p=K[f][0];loc,_,_=ray.intersects_location([[3.,p[1],p[2]]],[[-1.,0,0]]);xs=loc[:,0].max();K[f][0]=np.array([xs-.115,p[1],p[2]-.03])
wr=np.array([-.07,.10,.40]);el=np.array([-.556,.30,.767])
K['thumb'][0]=np.array([.02,-.16,.22])
for k,v in K.items(): print(k,np.round(v,3).tolist(),'len',[round(float(np.linalg.norm(v[i+1]-v[i])),3) for i in range(3)])
# ---------------- MH region
B,J=B0,J0
reg=B[:,0]>.50;reg&=B[:,1]>.9
bt=base[reg[base].all(1)]
used=np.unique(bt);idx=-np.ones(nb,int);idx[used]=np.arange(len(used));F=idx[bt];X=B[used].copy();Wh=W[used];mask=arr(m['mask'])[used]
print('region verts',len(used),'tris',len(F))
I=lambda n:names.index(n)
s=1/.09
bones={}  # name -> (mh a, mh b, kr a, kr b)
Rp=None
# palm: rigid (Kabsch) from wrist + mcps
fn=['index','middle','ring','pinky']
A=np.array([J[I('hand_l')]]*3+[J[I(f+'_01_l')] for f in fn]);Bk=np.array([wr]*3+[K[f][0] for f in fn])
def kabsch(A,B):
    a,b=A.mean(0),B.mean(0);H=(A-a).T@(B-b);u,_,vt=np.linalg.svd(H);D=np.diag([1,1,np.sign(np.linalg.det(vt.T@u.T))]);R=vt.T@D@u.T;return R,((B-b)*((A-a)@R.T)).sum()/((A-a)**2).sum()
Rp,sp_=kabsch(A,Bk);print('palm scale',sp_)
def minrot(a,b):
    a=a/np.linalg.norm(a);b=b/np.linalg.norm(b);v=np.cross(a,b);c=a@b;K_=np.array([[0,-v[2],v[1]],[v[2],0,-v[0]],[-v[1],v[0],0]]);return np.eye(3)+K_+K_@K_/(1+c)
Xf={}
Xf['hand_l']=(Rp,sp_,J[I('hand_l')],wr,None)
da=J[I('hand_l')]-J[I('lowerarm_l')];R=minrot(Rp@da,wr-el)@Rp
Xf['lowerarm_l']=(R,sp_,J[I('hand_l')],wr,None)
for f in fn+['thumb']:
    R=Rp
    for k in range(3):
        a=J[I(f'{f}_0{k+1}_l')];b=J[I(f'{f}_0{k+2}_l' if k<2 else f'{f}_04_leaf_l')];ka,kb=K[f][k],K[f][k+1]
        R=minrot(R@(b-a),kb-ka)@R
        L=np.linalg.norm(kb-ka)/np.linalg.norm(b-a)
        Xf[f'{f}_0{k+1}_l']=(R,min(L,sp_*1.15) if 0 else sp_*.5+L*.5,a,ka,(L,(b-a)/np.linalg.norm(b-a)))
# nail segmentation in kr + nail frames -----------------
def frame(pts,nrm,ax):
    n=nrm/np.linalg.norm(nrm);a=ax-n*(ax@n);a/=np.linalg.norm(a);return np.stack([a,np.cross(n,a),n])
im=np.asarray(Image.open(S+'kr/0.peg').convert('RGB')).astype(float)/255;h,w=im.shape[:2]
col=im[np.clip((U[:,1]*h).astype(int),0,h-1),np.clip((U[:,0]*w).astype(int),0,w-1)]
PN=np.asarray(trimesh.Trimesh(P,T,process=False).vertex_normals)
seeds=dict(thumb=(568,313),index=(552,468),middle=(453,548),ring=(357,538),pinky=(307,496))
nailk={}
for f,(x,y) in seeds.items():
    d=np.hypot(*(U-np.array([x/600,y/600])).T);m_=(d<.034)&(col[:,2]>col[:,1]-.005)&(col[:,0]>.55)
    p=P[m_];c0=np.median(p,0);keep=np.linalg.norm(p-c0,axis=1)<.13;p=p[keep];n=PN[m_][keep].mean(0)
    fr=frame(p,n,K[f][3]-K[f][2]);q=(p-c0)@fr.T;lo,hi=np.percentile(q,3,0)*1.16,np.percentile(q,97,0)*1.16;nailk[f]=(c0,fr,lo,hi);print('nail',f,len(p),'size along/across',np.round((hi-lo)[:2],3),'n',np.round(fr[2],2))
# thumb roll from the nails
nm_mh=trimesh.Trimesh(X,F,process=False).vertex_normals
nl=(mask>>3)&1
def nailset(f): return np.where((nl==1)&(Wh[:,[I(f'{f}_0{k}_l') for k in (2,3)]].sum(1)>.4))[0]
for f in fn+['thumb']:
    ns=nailset(f);n=nm_mh[ns].mean(0)
    ax=(K[f][3]-K[f][2]);ax/=np.linalg.norm(ax)
    R=Xf[f'{f}_03_l'][0];nn=R@n;nn-=ax*(nn@ax);nn/=np.linalg.norm(nn);t=nailk[f][1][2];t=t-ax*(t@ax);t/=np.linalg.norm(t)
    ang=np.arctan2(np.cross(nn,t)@ax,nn@t);print(f,'nail verts',len(ns),'roll deg',round(np.degrees(ang),1))
    for k,g in ((1,.5),(2,.9),(3,1.)) if f=='thumb' else ((1,.0),(2,.6),(3,1.)):
        R,sc,a,ka,q=Xf[f'{f}_0{k}_l'];d=(K[f][k]-K[f][k-1]);d/=np.linalg.norm(d);g*=ang;C=np.array([[0,-d[2],d[1]],[d[2],0,-d[0]],[-d[1],d[0],0]]);Q=np.eye(3)+np.sin(g)*C+(1-np.cos(g))*C@C
        Xf[f'{f}_0{k}_l']=(Q@R,sc,a,ka,q)
def applyb(n,X):
    R,sc,a,ka,q=Xf[n];d=X-a
    if q is not None: L,ax=q;t=d@ax;d=d-np.outer(t,ax);return ka+(d*sc)@R.T+np.outer(t*L,ax)@R.T
    return ka+(d*sc)@R.T
Y=np.zeros_like(X);ws=np.zeros(len(X))
for n in Xf:
    wv=Wh[:,I(n)].copy()
    if n.endswith('_03_l'): wv+=Wh[:,I(n.replace('_03_','_04_leaf_'))]
    Y+=wv[:,None]*applyb(n,X);ws+=wv
print('w',ws.min());Y/=np.maximum(ws,1e-6)[:,None]
np.savez(S+'fit0.npz',X=X,F=F,Y=Y,used=used,mask=mask)
trimesh.Trimesh(Y,F,process=False).export(S+'fit0.ply')
# ---------------- non-rigid registration
E_=np.unique(np.sort(np.concatenate([F[:,[0,1]],F[:,[1,2]],F[:,[2,0]]]),1),axis=0)
n=len(Y);Ei=np.concatenate([E_,E_[:,::-1]]);elen=np.linalg.norm(Y[Ei[:,0]]-Y[Ei[:,1]],axis=1);
we=1/np.maximum(elen,np.median(elen)*.3)*np.median(elen)
fc=tm.triangles_center;fnn=tm.face_normals
kt=cKDTree(KV)
rest=Y.copy();C=Y.copy()
# landmarks: nails
import pickle
lm_i=[];lm_t=[]
for f in fn+['thumb']:
    ns=nailset(f);nq=nm_mh[ns].mean(0);ax=J[I(f'{f}_04_leaf_l')]-J[I(f'{f}_03_l')];fr=frame(X[ns],nq,ax);q=(X[ns]-X[ns].mean(0))@fr.T;lo,hi=q.min(0),q.max(0)
    c0,fk,l2,h2=nailk[f]
    ab=l2[:2]+(q[:,:2]-lo[:2])/(hi-lo)[:2]*(h2-l2)[:2]
    # cast from outside onto the nail
    o=c0+ab@fk[:2]+fk[2]*.12
    loc,ri,_=ray.intersects_location(o,np.tile(-fk[2],(len(o),1)),multiple_hits=False)
    lm_i+=list(ns[ri]);lm_t+=list(loc)
lm_i=np.array(lm_i);lm_t=np.array(lm_t);print('nail landmarks',len(lm_i))
fore=X[:,0]<.575   # beyond the scan
def rots(C):
    e0=(rest[Ei[:,1]]-rest[Ei[:,0]]);e1=C[Ei[:,1]]-C[Ei[:,0]]
    H=np.zeros((n,3,3));np.add.at(H,Ei[:,0],we[:,None,None]*e0[:,:,None]*e1[:,None,:])
    u,s_,vt=np.linalg.svd(H);d=np.sign(np.linalg.det(np.einsum('nij,njk->nik',u,vt)));Dm=np.tile(np.eye(3),(n,1,1));Dm[:,2,2]=d
    return np.einsum('nji,njk,nlk->nil',vt,Dm,u)
D0=sp.coo_matrix((np.r_[we,we],(np.r_[Ei[:,0],Ei[:,0]],np.r_[Ei[:,0],Ei[:,1]*1])),shape=(n,n)) 
Lp=sp.diags(np.bincount(Ei[:,0],we,n))-sp.coo_matrix((we,(Ei[:,0],Ei[:,1])),shape=(n,n)).tocsr()
Lp=Lp.tocsr()*2
sched=[(8,.30,40)]*6+[(3,.18,25)]*8+[(1,.10,12)]*8+[(.35,.07,4)]*10+[(.12,.05,1.5)]*10
for it,(alpha,maxd,lw) in enumerate(sched):
    N=np.asarray(trimesh.Trimesh(C,F,process=False).vertex_normals)
    # candidates: 24 nearest kr vertices, best score with compatible normals
    d,i=kt.query(C,k=24);cos=np.einsum('nd,nkd->nk',N,KN[i]);sc=d+(cos<.5)*10;j=sc.argmin(1);ii=i[np.arange(n),j];dd=d[np.arange(n),j];ok=(cos[np.arange(n),j]>.5)&(dd<maxd)&~fore
    q=KV[ii];nn=KN[ii]
    # project on tangent plane of the match
    tgt=C-nn*(((C-q)*nn).sum(1))[:,None]
    R=rots(C)
    e0=rest[Ei[:,0]]-rest[Ei[:,1]];Rm=.5*(R[Ei[:,0]]+R[Ei[:,1]]);re=np.einsum('nij,nj->ni',Rm,e0)*we[:,None]
    rhs=np.zeros((n,3));np.add.at(rhs,Ei[:,0],re);rhs*=2
    w_=ok*1.0
    A_=alpha*Lp+sp.diags(w_+1e-4);b_=alpha*rhs+w_[:,None]*tgt+1e-4*C
    lw_=np.zeros(n);lw_[lm_i]=lw*.1;lt=np.zeros((n,3));lt[lm_i]=lm_t
    A_=A_+sp.diags(lw_);b_=b_+lw_[:,None]*lt
    C=spl.splu(A_.tocsc()).solve(b_)
    if it%8==7 or it==len(sched)-1: print(it,'ok',ok.mean().round(3),'dist mm',np.round(np.percentile(np.abs(((C-q)*nn).sum(1))[ok],[50,90,99])*90,2))
np.savez(S+'fit1.npz',X=X,F=F,Y=Y,C=C,used=used,mask=mask)
trimesh.Trimesh(C,F,process=False).export(S+'fit1.ply')
import pickle;pickle.dump(dict(K=K,wr=wr,el=el,Xf=Xf),open(S+'fit.pkl','wb'))
