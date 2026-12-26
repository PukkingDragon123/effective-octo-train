// gcc -O3 -march=native -shared -fPIC rast.c -o rast.so   : triangle -> tri id + barycentrics (z-buffered), hair strand splats
#include <math.h>
void rast(const float*p,const int*t,int nt,int W,int H,int*id,float*bc,float*zb){
  for(int i=0;i<W*H;i++){id[i]=-1;zb[i]=1e30f;}
  for(int k=0;k<nt;k++){const float*a=p+3*t[3*k],*b=p+3*t[3*k+1],*c=p+3*t[3*k+2];
    float d=(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]); if(fabsf(d)<1e-12f)continue;
    int x0=floorf(fminf(a[0],fminf(b[0],c[0]))),x1=ceilf(fmaxf(a[0],fmaxf(b[0],c[0]))),y0=floorf(fminf(a[1],fminf(b[1],c[1]))),y1=ceilf(fmaxf(a[1],fmaxf(b[1],c[1])));
    if(x0<0)x0=0;if(y0<0)y0=0;if(x1>W-1)x1=W-1;if(y1>H-1)y1=H-1;
    for(int y=y0;y<=y1;y++)for(int x=x0;x<=x1;x++){float X=x+.5f,Y=y+.5f;
      float u=((b[0]-X)*(c[1]-Y)-(b[1]-Y)*(c[0]-X))/d,v=((c[0]-X)*(a[1]-Y)-(c[1]-Y)*(a[0]-X))/d,w=1-u-v;
      if(u<-1e-4f||v<-1e-4f||w<-1e-4f)continue; float z=u*a[2]+v*b[2]+w*c[2]; int i=y*W+x;
      if(z<zb[i]){zb[i]=z;id[i]=k;bc[2*i]=u;bc[2*i+1]=v;}}}
}
// polyline strands (x,y,width,tone,z per point) into cov (alpha, max), tone, depth buffers with sub-pixel width coverage
void strands(const float*p,const int*st,int ns,int W,int H,float*cov,float*tone,float*zz){
  for(int s=0;s<ns;s++)for(int i=st[s];i<st[s+1]-1;i++){const float*a=p+5*i,*b=a+5; float r=fmaxf(a[2],b[2])*.5f+1; float dx=b[0]-a[0],dy=b[1]-a[1],L=dx*dx+dy*dy+1e-9f;
    int x0=fminf(a[0],b[0])-r,x1=fmaxf(a[0],b[0])+r+1,y0=fminf(a[1],b[1])-r,y1=fmaxf(a[1],b[1])+r+1; if(x0<0)x0=0;if(y0<0)y0=0;if(x1>W-1)x1=W-1;if(y1>H-1)y1=H-1;
    for(int y=y0;y<=y1;y++)for(int x=x0;x<=x1;x++){float X=x+.5f-a[0],Y=y+.5f-a[1],u=(X*dx+Y*dy)/L; u=u<0?0:u>1?1:u; float ex=X-u*dx,ey=Y-u*dy,d=sqrtf(ex*ex+ey*ey),w=(a[2]+(b[2]-a[2])*u);
      float c=w*.5f+.5f-d; float m=w<1?w:1; c=c<0?0:c>m?m:c; if(c<=0)continue; int k=y*W+x; float z=a[4]+(b[4]-a[4])*u, tn=a[3]+(b[3]-a[3])*u;
      // over / under by depth: front strands cover what is behind them
      if(cov[k]<1e-4f){tone[k]=tn;zz[k]=z;}else if(z>=zz[k]){tone[k]=tone[k]*(1-c)+tn*c;zz[k]=zz[k]*(1-c)+z*c;}else{float o=c*(1-cov[k]);tone[k]=(tone[k]*cov[k]+tn*o)/(cov[k]+o+1e-6f);} cov[k]=cov[k]+(1-cov[k])*c;}}
}
