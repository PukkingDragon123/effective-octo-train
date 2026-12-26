# Reads the shipped MakeHuman pack (public/assets/characters/mh) into numpy.
import os
import json,numpy as np
R=os.path.abspath(os.path.dirname(os.path.abspath(__file__))+'/../../..')+'/public/assets/characters/mh/'
m=json.load(open(R+'mh.json'));buf=open(R+'mh.bin','rb').read()
T=dict(f32='<f4',i16='<i2',u16='<u2',u32='<u4',u8='u1',i8='i1')
def arr(d): return np.frombuffer(buf,T[d['t']],d['n'],d['o'])
nb=m['nb'];B0=arr(m['b0']).reshape(-1,3).astype(float)
rv=arr(m['body']['rv']).astype(int);uv=arr(m['body']['uv']).reshape(-1,2);tris=arr(m['body']['tris']).reshape(-1,3).astype(int);base=arr(m['body']['baseTris']).reshape(-1,3).astype(int)
SI=arr(m['skin']['i']).reshape(-1,4).astype(int);SW=arr(m['skin']['w']).reshape(-1,4)/255.
names=m['bones']['names'];parent=m['bones']['parent'];J0=arr(m['b0joints']).reshape(-1,3).astype(float)
def body(n):
    b=m['bodies'][n];return B0+arr(b['d']).reshape(-1,3)*b['s'],arr(b['joints']).reshape(-1,3).astype(float)
W=np.zeros((nb,65));
for k in range(4): np.add.at(W,(np.arange(nb),SI[:,k]),SW[:,k])
