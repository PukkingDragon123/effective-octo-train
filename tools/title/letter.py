"""letter.py: the title's own lettering. Bodies from Srisakdi (OFL), re-cut by hand: heavier, warped, and three strokes grown into long bony fingers."""
import numpy as np, json, sys
from fontTools.ttLib import TTFont
from fontTools.pens.recordingPen import DecomposingRecordingPen
from shapely.geometry import Polygon, MultiPolygon, Point
from shapely.ops import unary_union
from shapely import affinity
f=TTFont('f/node_modules/@fontsource/srisakdi/files/srisakdi-thai-700-normal.woff2'); cm=f.getBestCmap(); gs=f.getGlyphSet()
def outline(c):
    p=DecomposingRecordingPen(gs); gs[cm[ord(c)]].draw(p); rings=[]; cur=[]
    for op,a in p.value:
        if op=='moveTo': cur=[np.array(a[0],float)]
        elif op=='lineTo': cur+=[cur[-1]+(np.array(a[0])-cur[-1])*t for t in np.linspace(0,1,9)[1:]]
        elif op=='qCurveTo':
            pts=[np.array(x,float) for x in a]; off=pts[:-1]; end=pts[-1]; s=cur[-1]
            for i,o in enumerate(off):
                e=end if i==len(off)-1 else (o+off[i+1])/2
                for t in np.linspace(0,1,15)[1:]: cur.append((1-t)**2*s+2*t*(1-t)*o+t*t*e)
                s=e
        elif op in('closePath','endPath'): rings.append(cur)
    polys=[Polygon(r).buffer(0) for r in rings]; polys.sort(key=lambda p:-p.area); g=polys[0]
    for q in polys[1:]: g=g.difference(q) if polys[0].contains(q.representative_point()) else g.union(q)
    return g
def spline(P,n=60):
    P=[np.array(p,float) for p in P]; P=[2*P[0]-P[1]]+P+[2*P[-1]-P[-2]]; out=[]
    for i in range(1,len(P)-2):
        a,b,c,d=P[i-1:i+3]
        for t in np.linspace(0,1,n,endpoint=False): out.append(0.5*((2*b)+(c-a)*t+(2*a-5*b+4*c-d)*t*t+(3*b-a-3*c+d)*t**3))
    return np.array(out+[P[-2]])
def stroke(P,w0,w1,knuckles=(),tip=0.12,power=1.0):
    """a long tapered stroke with bony joints and a claw at the end; knuckles: (t, how much, how long)"""
    c=spline(P); s=np.r_[0,np.cumsum(np.hypot(*np.diff(c,axis=0).T))]; s/=s[-1]; d=np.gradient(c,axis=0); d/=np.hypot(*d.T)[:,None]; n=np.c_[-d[:,1],d[:,0]]
    w=w0+(w1-w0)*s**power
    for t,k,l in knuckles: w*=1+k*np.exp(-((s-t)/l)**2)-k*0.45*np.exp(-((s-t-l*2.1)/(l*1.6))**2)-k*0.3*np.exp(-((s-t+l*2.0)/(l*1.5))**2)
    w*=np.clip((1-s)/tip,0,1)**0.72; w=np.maximum(w,0.6)
    return Polygon(np.r_[c+n*w[:,None]/2,(c-n*w[:,None]/2)[::-1]]).buffer(0)
def put(g,x,y,sx=1,sy=1,r=0): return affinity.translate(affinity.rotate(affinity.scale(g,sx,sy,origin=(0,0)),r,origin=(250,250)),x,y)
W=lambda c: gs[cm[ord(c)]].width
LEAD=760; SHIFT=-845; bodies=[]
def line(txt,x,y,jit):
    pos={}
    for i,c in enumerate(txt):
        if c=='ั': continue
        dy,r,k=jit[i%len(jit)]; g=outline(c)
        if c=='ป': g=g.intersection(Polygon([(-200,-200),(900,-200),(900,420),(300,420),(300,700),(-200,700)]))   # its stem is grown below
        bodies.append(put(g,x,y+dy,k,k,r)); pos[i]=(x,y+dy); x+=W(c)*k+6
    return pos,x
J1=[(0,0,1.06),(6,0.6,1.0),(-8,-0.8,1.02),(4,0.4,0.98),(0,0,1.03),(0,0,1),(-4,-0.5,1.03)]
J2=[(-6,0,1.10),(4,-0.5,1.0),(0,0.6,1.02),(-4,0,1.03),(6,0.3,1.0),(0,-0.8,1.03),(-6,0,1.08)]
p1,e1=line('หลอนยัน',0,LEAD,J1); p2,e2=line('ปลายทาง',SHIFT,0,J2)
G=unary_union(bodies).buffer(4,join_style=1)
# ---- the stem of ป: up past the first line, then over it, like a finger laid on the word
x,y=p2[0]; k=1.10
G=G.union(stroke([(x+372*k,y+100*k),(x+413*k,y+262*k),(x+472*k,y+500*k),(x+532*k,y+800),(x+648,y+1120),(x+825,y+1395),(x+1090,y+1540),(x+1450,y+1530),(x+1700,y+1385)],98,62,[(0.47,0.36,0.030),(0.745,0.34,0.026)],tip=0.20))
# ---- ั: its head stays, its tail reaches over the end of the line and comes down
x,y=p1[4]; ax,ay=x+505,y+34; m=outline('ั'); head=put(m.intersection(Polygon([(-300,400),(20,400),(20,800),(-300,800)])),ax,ay)
G=G.union(head.buffer(6)).union(stroke([(ax-90,ay+596),(ax+30,ay+612),(ax+190,ay+668),(ax+420,ay+800),(ax+700,ay+850),(ax+950,ay+735),(ax+1070,ay+500),(ax+1080,ay+190),(ax+985,ay-60)],52,66,[(0.50,0.34,0.032),(0.755,0.32,0.028)],tip=0.21))
# ---- ง: the tail runs back under the whole word, the road
x,y=p2[6]
G=G.union(stroke([(x+182,y+120),(x+172,y-10),(x+110,y-150),(x-120,y-250),(x-620,y-272),(x-1250,y-232),(x-1900,y-205),(x-2500,y-262),(x-2820,y-330)],74,44,[(0.33,0.26,0.018),(0.62,0.26,0.018)],tip=0.42,power=0.8))
# ---- ink joints soft, then a hand's unevenness
for cx,cy,R in [(p2[0][0]+400*1.10,p2[0][1]+215,150),(p1[4][0]+515,p1[4][1]+34+640,95)]:   # where a grown stroke leaves its letter
    D=Point(cx,cy).buffer(R); G=G.union(G.intersection(D).buffer(42,join_style=1).buffer(-42,join_style=1))
G=G.buffer(6,join_style=1).buffer(-10,join_style=1).buffer(5,join_style=1)
rng=np.random.default_rng(11)
def field(sc,amp,seed):
    r=np.random.default_rng(seed); K=[(r.normal(size=2)/sc,r.uniform(0,6.28),r.normal(size=2)) for _ in range(14)]
    return lambda P: amp*sum(np.sin(P@k*6.28*0.5+ph)[:,None]*v for k,ph,v in K)/np.sqrt(14)
F=[field(700,20,1),field(170,2.6,2)]
def warp(r):
    P=np.array(Polygon(r).segmentize(7).exterior.coords)[:-1]; return P+sum(g(P) for g in F)
P=[G] if isinstance(G,Polygon) else list(G.geoms); P=[p for p in P if p.area>400]
S=[dict(o=warp(p.exterior.coords).round(1).tolist(),h=[warp(h.coords).round(1).tolist() for h in p.interiors if Polygon(h).area>60]) for p in P]
A=np.concatenate([np.array(s['o']) for s in S]); print('shapes',len(S),'box',A.min(0).round(),A.max(0).round(),'points',sum(len(s['o'])+sum(map(len,s['h'])) for s in S))
json.dump(S,open('letter.json','w'))
x0,y0=A.min(0)-60; x1,y1=A.max(0)+60; d=''.join('M'+'L'.join(f'{a-x0:.1f} {y1-b:.1f}' for a,b in r)+'Z' for s in S for r in [s['o'],*s['h']])
open('letter.svg','w').write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {x1-x0:.0f} {y1-y0:.0f}"><path fill-rule="evenodd" fill="#e9dcba" d="{d}"/></svg>')
