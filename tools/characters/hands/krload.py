# Step 0: reads the source GLB ($HAND_WORK/dl) into numpy (mesh, uv, textures).
import os
import json,struct,numpy as np
S=os.environ['HAND_WORK'].rstrip('/')+'/'
def load(f):
    b=open(f,'rb').read();jl=struct.unpack('<I',b[12:16])[0];j=json.loads(b[20:20+jl]);B=b[20+jl+8:]
    CT={5126:('<f4',4),5125:('<u4',4),5123:('<u2',2)};NC=dict(SCALAR=1,VEC2=2,VEC3=3,VEC4=4)
    def acc(i):
        a=j['accessors'][i];v=j['bufferViews'][a['bufferView']];t,s=CT[a['componentType']];n=NC[a['type']];st=v.get('byteStride',s*n);o=v.get('byteOffset',0)+a.get('byteOffset',0)
        if st==s*n: return np.frombuffer(B,t,a['count']*n,o).reshape(-1,n)
        return np.array([np.frombuffer(B,t,n,o+k*st) for k in range(a['count'])])
    def nm(n):
        if 'matrix' in n: return np.array(n['matrix']).reshape(4,4).T
        M=np.eye(4)
        if 'rotation' in n:
            x,y,z,w=n['rotation'];M[:3,:3]=[[1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w)],[2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-x*w)],[2*(x*z-y*w),2*(y*z+x*w),1-2*(x*x+y*y)]]
        if 'scale' in n: M[:3,:3]=M[:3,:3]@np.diag(n['scale'])
        if 'translation' in n: M[:3,3]=n['translation']
        return M
    out=[]
    def rec(i,M):
        n=j['nodes'][i];M=M@nm(n)
        if 'mesh' in n:
            for p in j['meshes'][n['mesh']]['primitives']:
                P=acc(p['attributes']['POSITION']).astype(float);P=P@M[:3,:3].T+M[:3,3]
                out.append((P,acc(p['attributes']['TEXCOORD_0']),acc(p['indices']).reshape(-1,3).astype(int)))
        for c in n.get('children',[]): rec(c,M)
    for r in j['scenes'][j.get('scene',0)]['nodes']: rec(r,np.eye(4))
    P=np.concatenate([o[0] for o in out]);U=np.concatenate([o[1] for o in out]);k=0;T=[]
    for o in out: T.append(o[2]+k);k+=len(o[0])
    return P,U,np.concatenate(T)
def kr():
    import glob
    P,U,T=load(glob.glob(S+'dl/a43c9*.glb')[0])
    # glTF Y-up -> Blender Z-up (x,-z,y), the frame of the reference renders
    return np.stack([P[:,0],-P[:,2],P[:,1]],1),U,T
