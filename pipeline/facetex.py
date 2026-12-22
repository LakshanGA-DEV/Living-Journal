"""Bake the reference sheet's own pixels (front, left profile, three-quarter right) into the skin texture."""
from human import *
import cv2,json
from scipy.spatial.transform import Rotation as Ro
S=2048
h=build(); J=json.load(open('facefit.json')); c0=np.array(J['c0']); V=h.v; F=[(a,b) for (a,b),g in zip(h.f,h.g) if g=='body']
base=cv2.resize(cv2.imread(f'{CORE}/skins/young_asian_male/young_lightskinned_male_diffuse3.png')[...,:3],(S,S),interpolation=cv2.INTER_AREA).astype(np.float32)
N=np.zeros_like(V)
for a,_ in F: N[a]+=np.cross(V[a[2]]-V[a[0]],V[a[-1]]-V[a[1]])
N/=np.linalg.norm(N,axis=1,keepdims=True)+1e-9; top=V[:13380,1].max()
pos=np.zeros((S,S,3),np.float32); nor=pos.copy(); hit=np.zeros((S,S),bool)
for a,t in F:
    if min(V[i,1] for i in a)<top-.34: continue
    uv=h.vt[t]*[S,-S]+[0,S]
    for tri in([0,1,2],[0,2,3]) if len(a)==4 else([0,1,2],):
        p=uv[tri]; A=np.vstack([p.T,[1,1,1]])
        if abs(np.linalg.det(A))<1e-6: continue
        lo=np.floor(p.min(0)-2).astype(int).clip(0,S-1); hi=np.ceil(p.max(0)+2).astype(int).clip(0,S-1)
        gx,gy=np.meshgrid(np.arange(lo[0],hi[0]+1),np.arange(lo[1],hi[1]+1)); l=np.einsum('ij,jyx->iyx',np.linalg.inv(A),np.stack([gx+.5,gy+.5,np.ones_like(gx)]).astype(float)); m=(l>-.08).all(0); ids=[a[k] for k in tri]
        pos[gy[m],gx[m]]=(l[:,m].T@V[ids]); nor[gy[m],gx[m]]=(l[:,m].T@N[ids]); hit[gy[m],gx[m]]=True
nor/=np.linalg.norm(nor,axis=2,keepdims=True)+1e-9
# depth buffers for occlusion
def project(X,c):
    q=(X-c0)@Ro.from_euler('YXZ',c[:3]).as_matrix().T; k=c[5]/(1-q[...,2]/c[6]); return c[3]+k*q[...,0],c[4]-k*q[...,1],q
def zbuf(c):
    u,v,q=project(V,c); Z=np.full((946,946),-9,np.float32)
    for a,_ in sorted(F,key=lambda f:q[f[0],2].mean()):
        if min(V[i,1] for i in a)<top-.34: continue
        cv2.fillConvexPoly(Z,np.stack([u[a],v[a]],1).round().astype(np.int32),float(q[a,2].mean()))
    return Z
POLY={'front':[[336,400],[335,350],[352,318],[372,300],[392,268],[420,240],[445,215],[480,206],[540,204],[575,215],[605,245],[628,285],[645,330],[653,385],[650,440],[646,500],[640,545],[640,640],[640,730],[500,760],[360,730],[355,640],[352,540],[345,480]],
 'left':[[286,262],[312,205],[338,205],[352,240],[380,280],[410,305],[440,322],[446,390],[455,412],[480,410],[508,372],[540,325],[570,313],[600,335],[608,370],[600,420],[575,440],[570,470],[600,520],[640,560],[650,640],[480,720],[405,640],[398,602],[300,594],[262,570],[262,520],[250,480],[250,455],[256,440],[222,412],[220,396],[282,322]],
 'tq':[[446,280],[470,262],[520,235],[560,200],[640,190],[676,205],[700,250],[706,330],[708,380],[700,450],[690,520],[672,556],[648,562],[640,640],[640,700],[500,760],[370,650],[368,560],[372,470],[320,430],[304,380],[312,340],[340,325],[368,335],[400,360],[415,400],[430,405],[436,380],[434,320]]}
tot=np.zeros((S,S,3),np.float32); wt=np.zeros((S,S),np.float32); cols={}
for v in('front','left','tq'):
    im=cv2.imread(f'ref/{v}.png'); c=np.array(J['cams'][v]); m=np.zeros((946,946),np.uint8); cv2.fillPoly(m,[np.array(POLY[v],np.int32)],255)
    g=cv2.cvtColor(im,cv2.COLOR_BGR2GRAY); browy={'front':283,'left':262,'tq':238}[v]
    dark=((g<112)&(np.arange(946)[:,None]<browy)).astype(np.uint8); dark=cv2.dilate(dark,np.ones((7,7))); im=cv2.inpaint(im,cv2.bitwise_and(dark,(m>0).astype(np.uint8)),5,cv2.INPAINT_TELEA)
    if v=='front':   # lone strand crossing the brow
        s_=np.zeros_like(m); cv2.polylines(s_,[np.array([[430,205],[452,235],[462,262],[464,283]],np.int32)],False,1,16); im=cv2.inpaint(im,s_,5,cv2.INPAINT_TELEA)
    eyes={'front':[((425,351),(37,14),0),((575,351),(37,14),0)],'left':[((336,323),(24,14),0)],'tq':[((556,299),(35,13),5),((688,308),(17,15),0)]}[v]
    e=np.zeros_like(m)
    for (cx,cy),(rx,ry),an in eyes: cv2.ellipse(e,(cx,cy),(int(rx*.90),int(ry*.62)),an,0,360,1,-1)
    im=cv2.inpaint(im,e,4,cv2.INPAINT_TELEA)
    mf=cv2.GaussianBlur(cv2.erode(m,np.ones((9,9))),(0,0),5).astype(np.float32)/255; Z=zbuf(c)
    u,w,q=project(pos,c); u=u.astype(np.float32); w=w.astype(np.float32); n=nor@Ro.from_euler('YXZ',c[:3]).as_matrix().T.astype(np.float32); cam=np.array([0,0,c[6]])-q; cam/=np.linalg.norm(cam,axis=-1,keepdims=True); cos=(n*cam).sum(-1).clip(0,1)
    vis=cv2.remap(cv2.dilate(Z,np.ones((3,3))),u,w,cv2.INTER_NEAREST)<q[...,2]+.012
    col=cv2.remap(im,u,w,cv2.INTER_CUBIC).astype(np.float32); W=cv2.remap(mf,u,w,cv2.INTER_LINEAR)*np.clip((cos-.22)/.5,0,1)**(1.6)*vis*hit
    if v=='front': W*=1.0*np.where(abs(pos[...,0])>.068,.15,1)
    if v=='left': W*=.9*np.clip((pos[...,0]-.012)/.022,0,1)
    if v=='tq': W*=.9*np.clip((-pos[...,0]-.012)/.022,0,1)
    W=cv2.GaussianBlur(W.astype(np.float32),(0,0),2.5); cols[v]=(col,W)
f,fw=cols['front']
for v in('left','tq'):
    a,b=cols[v]; o=(np.minimum(fw,b)>.2); g=np.median(f[o],0)/np.median(a[o],0); print(v,'overlap',o.sum(),'gain',g); cols[v]=(a*g,b)
W=np.stack([cols[v][1]**3 for v in cols]); C=np.stack([cols[v][0] for v in cols]); wt=np.stack([cols[v][1] for v in cols]).max(0); col=(C*W[...,None]).sum(0)/(W.sum(0)[...,None]+1e-6)
a=np.clip(wt*4,0,1); a=cv2.GaussianBlur(a.astype(np.float32),(0,0),5)*hit; mm=wt>.4
tone=np.median(col[mm],0)/np.median(base[mm],0); print('tone',tone); B=base*tone
# match brightness at the seam: slowly varying gain so projected skin meets the body skin
lf=lambda x:cv2.GaussianBlur(x,(0,0),45); d=lf(col*mm[...,None].astype(np.float32))/(lf(mm.astype(np.float32))[...,None]+1e-3)
out=B*(1-a[...,None])+col*a[...,None]
# dark roots: where the front photo shows hair, the scalp underneath is hair-coloured, so a gap between locks never shows bare skin
hm=cv2.GaussianBlur(cv2.erode(np.load('hairmask_front.npy'),np.ones((9,9))),(0,0),4).astype(np.float32)/255; im=cv2.imread('ref/front.png'); c=np.array(J['cams']['front']); u,w,q=project(pos,c); u=u.astype(np.float32); w=w.astype(np.float32)
hx=cv2.remap(hm,u,w,cv2.INTER_LINEAR)*np.clip((pos[...,2]-.0)/.02,0,1)*np.clip((pos[...,1]-(top-.135))/.02,0,1)*hit; hx=np.maximum(hx,np.clip((pos[...,1]-(top-.045))/.02,0,1)*hit)
rc=cv2.remap(cv2.GaussianBlur(im,(0,0),1.2),u,w,cv2.INTER_LINEAR).astype(np.float32); rc=np.minimum(rc,np.array([38,40,48],np.float32)*1.4)*.8; hx=cv2.GaussianBlur(hx.astype(np.float32),(0,0),2.5)[...,None]*.97; out=out*(1-hx)+rc*hx
cv2.imwrite('tex/skin.png',out.clip(0,255).astype(np.uint8))
