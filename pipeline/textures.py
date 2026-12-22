"""Procedural tileable PBR textures (albedo + normal)."""
import numpy as np, cv2, os
O='../public/assets/tex'; os.makedirs(O,exist_ok=True); R=np.random.default_rng(3); S=1024
def fbm(sx,sy,oct=5,p=.5,seed=0,S=S):
    r=np.random.default_rng(seed); o=np.zeros((S,S),np.float32); a=1;t=0
    for k in range(oct):
        gx,gy=max(1,int(sx*2**k)),max(1,int(sy*2**k)); gx=min(gx,S//2); gy=min(gy,S//2)
        g=r.normal(0,1,(gy,gx)).astype(np.float32); g=np.tile(g,(3,3)); b=cv2.resize(g,(S*3,S*3) if S<=512 else (S*3,S*3),interpolation=cv2.INTER_CUBIC)[S:2*S,S:2*S]; o+=a*b; t+=a; a*=p
    return o/t
def nrm(h,k):
    dx=(np.roll(h,-1,1)-np.roll(h,1,1))*k; dy=(np.roll(h,-1,0)-np.roll(h,1,0))*k; n=np.dstack([np.ones_like(h),dy,-dx]); n/=np.linalg.norm(n,axis=2,keepdims=True); return ((n*.5+.5)*255)
def save(n,rgb,h,k,q=86):
    cv2.imwrite(f'{O}/{n}.webp',(np.clip(rgb,0,1)[...,::-1]*255).astype(np.uint8),[cv2.IMWRITE_WEBP_QUALITY,q]); cv2.imwrite(f'{O}/{n}_n.webp',nrm(h,k).astype(np.uint8),[cv2.IMWRITE_WEBP_QUALITY,q])
def wood(c1,c2,seed,rings=9):
    y=np.arange(S)[:,None]/S; w=fbm(1,3,4,.5,seed)*.10+fbm(2,9,3,.5,seed+1)*.025
    v=(y+w)*rings; ring=(np.abs(((v%1)*2)-1))**1.6; ring=cv2.GaussianBlur(ring.astype(np.float32),(0,0),1.2)
    fine=fbm(5,240,3,.6,seed+2); pore=(fbm(14,400,2,.5,seed+3)>.95).astype(np.float32); pore=cv2.blur(pore,(27,1))
    t=np.clip(.42*ring+.30+fine*.13+fbm(2,4,3,.5,seed+4)*.16,0,1)[...,None]; rgb=np.array(c1)*(1-t)+np.array(c2)*t; rgb=rgb*(1-.32*pore[...,None]); return rgb,-pore*.8+fine*.18-ring*.12
def lin(h): return [int(h[i:i+2],16)/255 for i in(1,3,5)]
save('oak',*wood(lin('#c79a63'),lin('#a87442'),1),1.6); save('cedar',*wood(lin('#b97a45'),lin('#8a5228'),21,7),1.6); save('walnut',*wood(lin('#7a4d2e'),lin('#4b2c1a'),41,8),1.6)
# floor: 5 planks across, staggered joints
a,h=wood(lin('#b98a5a'),lin('#94643a'),61,5); a2,h2=wood(lin('#c0946a'),lin('#9c6e44'),81,6); fl=np.zeros((S,S,3));fh=np.zeros((S,S)); n=5
for i in range(n):
    y0,y1=i*S//n,(i+1)*S//n; src,hs=(a,h) if i%2 else (a2,h2); off=int(R.integers(S)); oy=int(R.integers(S)); j=int(R.integers(S)); seg=np.roll(np.roll(src,oy,0)[:y1-y0],off,1).copy(); hh=np.roll(np.roll(hs,oy,0)[:y1-y0],off,1).copy()
    tone=R.uniform(.86,1.08); seg*=tone; seg[:,j:]*=R.uniform(.9,1.1); g=np.ones_like(hh); g[:3]=0; g[-2:]=0; g[:,j:j+3]=0; g=cv2.GaussianBlur(g,(0,0),1.1); fl[y0:y1]=seg*(.35+.65*g[...,None]); fh[y0:y1]=hh*.6+g*1.6
save('floor',fl,fh,1.3)
p=fbm(6,6,6,.62,5); save('plaster',np.array(lin('#e6d9c4'))[None,None]*(1+p[...,None]*.045),p+fbm(120,120,3,.6,6)*.5,.9)
yy,xx=np.mgrid[0:S,0:S]/S*2*np.pi
wv=(np.sin(xx*96)*np.sin(yy*96)); wv2=np.where(np.sin(xx*48+np.pi/2)*np.sin(yy*48+np.pi/2)>0,np.sin(xx*96)**2,np.sin(yy*96)**2); g=fbm(40,40,3,.6,9)
save('linen',np.full((S,S,3),.86)*(1+(wv2[...,None]-.5)*.14+g[...,None]*.05),wv2+g*.35,1.0)
tw=np.sin(xx*70+yy*70); save('twill',np.full((S,S,3),.88)*(1+tw[...,None]*.05+g[...,None]*.045),tw*.6+g*.4,.9)
ro=np.abs(np.sin(yy*32))**.6; rb=np.sin(xx*64+np.sign(np.sin(yy*32))*1.2); save('rug',np.array(lin('#c9b28d'))[None,None]*(.72+.28*(ro*(.8+.2*rb))[...,None]+fbm(8,8,4,.6,12)[...,None]*.08),ro+rb*.35+g*.25,2.2)
pp=fbm(60,60,4,.6,15); save('paper',np.array(lin('#f6f0e2'))[None,None]*(1+pp[...,None]*.016),pp,.35)
l=fbm(26,26,4,.6,17); save('leather',np.full((S,S,3),.8)*(1+l[...,None]*.06),-np.abs(l),1.4)
b=fbm(3,60,4,.6,31); save('bark',np.array(lin('#6b543c'))[None,None]*(1+b[...,None]*.35),b,2.)
r_=fbm(8,8,6,.6,33); save('asphalt',np.array([.27,.27,.28])[None,None]*(1+fbm(200,200,2,.5,34)[...,None]*.18+r_[...,None]*.10),fbm(200,200,2,.5,34),1.)
