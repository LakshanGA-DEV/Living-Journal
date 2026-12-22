"""Hair from the 4-view sheet: silhouette-carved volume, photo-projected strand texture with alpha, plus loose locks."""
from human import *
import cv2,json
from scipy.spatial.transform import Rotation as Ro
from scipy.spatial import cKDTree
from scipy.ndimage import gaussian_filter,map_coordinates
from scipy.optimize import least_squares
h=build(); V=h.v; top=V[:13380,1].max(); J=json.load(open('facefit.json')); c0=np.array(J['c0']); cams={k:np.array(v) for k,v in J['cams'].items()}
BF=[f[0] for f,g in zip(h.f,h.g) if g=='body']; bv=np.array(sorted({i for f in BF for i in f})); hv=bv[V[bv,1]>top-.36]
def project(X,c):
    q=(X-c0)@Ro.from_euler('YXZ',c[:3]).as_matrix().T; k=c[5]/(1-q[...,2]/c[6]); return c[3]+k*q[...,0],c[4]-k*q[...,1],q
# back camera from the ears
earL=hv[V[hv,0]>.072]; lo=lambda s:V[hv[(V[hv,0]*s>.066)]][np.argmin(V[hv[(V[hv,0]*s>.066)],1])]; L0=earL[np.argmax(V[earL,0])]
lobes=[]; 
for s in(1,-1):
    k=hv[(V[hv,0]*s>.070)&(V[hv,2]<.075)&(V[hv,1]>top-.20)]; lobes.append(V[k[np.argmin(V[k,1])]])
Lp=np.array(lobes); T=np.array([[319,500],[659,500]],float)
sc=np.array([1,1,1,100,100,1000,1]); f0=cams['front']
r=least_squares(lambda p:np.concatenate([(np.stack(project(Lp,p*sc)[:2],1)-T).ravel(),[(p[0]-np.pi)*200,p[1]*60,(p[5]-f0[5]/1000)*200,(p[6]-2)*20]]),np.array([np.pi,0,0,4.9,3.5,2.25,2])); cams['back']=r.x*sc
IM={v:cv2.imread(f'ref/{v}.png') for v in cams}; A={};SIL={}
for v,im in IM.items():
    g=cv2.cvtColor(cv2.GaussianBlur(im,(0,0),.7),cv2.COLOR_BGR2GRAY).astype(np.float32); a=np.clip((108-g)/34,0,1)
    keep=np.full(g.shape,1,np.uint8)
    face={'front':[[372,322],[395,268],[418,300],[470,330],[640,300],[652,390],[640,470],[640,760],[360,760],[352,560],[344,470],[336,390],[342,330]],'left':[[210,330],[284,262],[330,240],[392,285],[436,322],[440,372],[450,410],[478,412],[510,366],[540,318],[575,306],[612,330],[618,420],[566,456],[590,520],[668,640],[668,760],[210,760]],
      'tq':[[438,330],[440,280],[500,262],[560,236],[610,262],[640,200],[690,250],[704,330],[712,560],[650,760],[376,760],[366,600],[376,480],[352,452],[296,400],[298,340],[330,318],[372,330],[410,372],[425,404],[436,404]],'back':[[325,585],[640,585],[660,760],[300,760]]}[v]
    cv2.fillPoly(keep,[np.array(face,np.int32)],0); 
    if v=='front': cv2.polylines(keep,[np.array([[428,215],[448,240],[461,265],[463,288],[455,296]],np.int32)],False,1,15)
    if v=='front':
        for b_ in([[356,318],[372,288],[400,284],[440,292],[492,300],[494,330],[440,322],[380,330]],[[508,300],[560,288],[610,284],[632,296],[634,326],[610,322],[560,326],[510,330]]): cv2.fillPoly(keep,[np.array(b_,np.int32)],0)
    if v=='back': 
        for e in([[262,395],[300,430],[318,505],[290,500],[262,440]],[[700,410],[676,430],[652,505],[690,500],[708,440]]): cv2.fillPoly(keep,[np.array(e,np.int32)],0)
    keep[760:]=0; keep[:,:3]=0
    body=(a>.5).astype(np.uint8)*keep; n,lab,st,_=cv2.connectedComponentsWithStats(body); big=lab==(1+st[1:,4].argmax()); near=cv2.dilate(big.astype(np.uint8),np.ones((15,15)))
    core=cv2.erode(cv2.morphologyEx(big.astype(np.uint8),cv2.MORPH_CLOSE,np.ones((31,31))),np.ones((21,21)))&keep
    if v=='front': core=cv2.bitwise_and(core,keep)
    a=np.maximum(a*near*cv2.GaussianBlur(keep.astype(np.float32),(0,0),1.5),core); A[v]=a.astype(np.float32)
    s=cv2.morphologyEx((A[v]>.5).astype(np.uint8),cv2.MORPH_CLOSE,np.ones((9,9))); s=cv2.morphologyEx(s,cv2.MORPH_OPEN,cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(23,23)))
    SIL[v]=s.copy(); 
    # head silhouette = hair + skin so carving never bites into the face
    uu,vv,q=project(V,cams[v]); m=np.zeros_like(s)
    for f in BF:
        if min(V[i,1] for i in f)>top-.36: cv2.fillConvexPoly(m,np.stack([uu[f],vv[f]],1).round().astype(np.int32),1)
    SIL[v]=s|m
cv2.imwrite('/tmp/al.png',np.hstack([cv2.resize(np.dstack([A[v]*255]*3).astype(np.uint8),(420,420)) for v in A]))
_g=np.stack([np.full(80,.031),np.linspace(top-.18,top-.06,80),np.full(80,V[hv,2].max()-.03)],1); EY=_g[np.argmin(np.abs(project(_g,cams['front'])[1]-351)),1]; print('eye line below crown',top-EY)   # height of his eyes
ch=np.array([0,top-.092,V[hv,2].mean()*.0+.035]); NA,NP=168,92
az=np.arange(NA+1)/NA*2*np.pi; po=np.linspace(0.0,2.55,NP); D=np.stack([np.sin(po)[:,None]*np.sin(az)[None],np.repeat(np.cos(po)[:,None],NA+1,1),np.sin(po)[:,None]*np.cos(az)[None]],-1)
rs=np.arange(.06,.23,.001); rad=np.full((NP,NA+1),.23)
def hull(v,Dd):
    P=ch+Dd[...,None,:]*rs[:,None]; u,w,_=project(P,cams[v]); s=cv2.remap(SIL[v].astype(np.float32),u.reshape(-1,len(rs)).astype(np.float32),w.reshape(-1,len(rs)).astype(np.float32),cv2.INTER_LINEAR,borderValue=0).reshape(u.shape)>.5
    ok=np.maximum.accumulate((~s)[...,::1],-1); return rs[(~ok).sum(-1).clip(1)-1]
for v in('front','left','back'): rad=np.minimum(rad,hull(v,D))
t1=hull('tq',D); t2=hull('tq',D*[-1,1,1]); rad=np.minimum(rad,t1); rad=np.minimum(rad,t2+.006)
tree=cKDTree(V[hv]); 
# head surface radius in the same directions
def headr():
    out=np.zeros_like(rad); X=V[hv]-ch; rr=np.linalg.norm(X,axis=1); U=X/rr[:,None]; t=cKDTree(U); d,i=t.query(D.reshape(-1,3),k=6); m=(np.abs(V[hv][i][...,0])>.083); w=1/(d+.01)*(~m)+1e-6; return ((rr[i]*w).sum(1)/w.sum(1)).reshape(rad.shape)
hr=headr(); rad=np.maximum(rad,hr+.004)
wrap=lambda f,s:gaussian_filter(np.concatenate([f[:,:-1]]*3,1),s)[:,NA:2*NA+1]
hr=np.minimum(hr,.17); rad=np.minimum(rad,.20); rad=np.maximum(wrap(rad,(1.8,2.1)),hr+.003); rad[0]=rad[0].mean()
P=ch+D*rad[...,None]
# texture atlas: u=azimuth v=polar
TW,TH=2048,1152
def bake(rad,scale=1.):
    yy,xx=np.meshgrid((np.arange(TH)+.5)/TH*(NP-1),(np.arange(TW)+.5)/TW*NA,indexing='ij')
    PT=np.stack([cv2.remap(P[...,k].astype(np.float32),xx.astype(np.float32),yy.astype(np.float32),cv2.INTER_LINEAR) for k in range(3)],-1)
    du=np.gradient(PT,axis=1); dv=np.gradient(PT,axis=0); n=np.cross(dv,du); n/=np.linalg.norm(n,axis=-1,keepdims=True)+1e-9; n*=np.sign((n*(PT-ch)).sum(-1,keepdims=True))
    n=np.stack([cv2.GaussianBlur(n[...,k].astype(np.float32),(0,0),12) for k in range(3)],-1); n/=np.linalg.norm(n,axis=-1,keepdims=True)
    C=0;W=0;AA=0;WC=0;FR=None; best=np.zeros((TH,TW),np.float32); TANG=np.zeros((TH,TW,3),np.float32)
    for v,c in list(cams.items())+[('mir',cams['left'])]:
        PT0=PT; n0=n
        PT_,n_=(PT*[-1,1,1],n*[-1,1,1]) if v=='mir' else (PT,n)
        mirr=v=='mir'; v='left' if mirr else v
        u,w,q=project(PT_,c); R=Ro.from_euler('YXZ',c[:3]).as_matrix(); cam=np.array([0,0,c[6]])-q; cam/=np.linalg.norm(cam,axis=-1,keepdims=True); nn=n_@R.T; cos=(nn*cam).sum(-1).clip(0,1)
        # pull samples slightly inward at grazing angles so background never bleeds in
        e=1.0; im=IM[v].astype(np.float32); a=A[v]; m=((a>.75)&(cv2.cvtColor(cv2.GaussianBlur(IM[v],(0,0),1),cv2.COLOR_BGR2GRAY)<92)).astype(np.uint8); m=cv2.erode(m,np.ones((3,3)))
        fill=cv2.inpaint(IM[v],1-m,3,cv2.INPAINT_TELEA) if False else None
        num=cv2.GaussianBlur(im*m[...,None],(0,0),6); den=cv2.GaussianBlur(m.astype(np.float32),(0,0),6)[...,None]; im2=np.where(m[...,None]>0,im,num/(den+1e-3))
        mu,mw=u.astype(np.float32),w.astype(np.float32); col=cv2.remap(im2.astype(np.float32),mu,mw,cv2.INTER_CUBIC); al=cv2.remap(a,mu,mw,cv2.INTER_LINEAR)
        k=(np.clip((cos-.30)/.5,0,1)**3+1e-4*np.clip((cos-.10)/.3,0,1))*{'front':1.15,'tq':.8,'left':1.,'back':1.}[v]
        if v=='tq': k*=np.clip((-PT[...,0]+.0)/.02,0,1)
        if v=='left': k*=np.clip((PT_[...,0]+.0)/.02,0,1)*(.10 if mirr else 1)
        k=k.astype(np.float32); kc=k*(.04+al.clip(0,1)); C=C+col*kc[...,None]; WC=WC+kc
        if v=='front': FR=al*np.clip((cos-.16)/.16,0,1)*np.clip((PT[...,2]-ch[2]+.01)/.02,0,1)*np.clip((PT[...,1]-EY-.010+.5*np.clip(np.abs(PT[...,0])-.055,0,.02))/.012,0,1)
        AA=AA+al*k; W=W+k
    C=C/(WC[...,None]+1e-6); AA=AA/(W+1e-5); AA[W<1e-3]=1; AA=np.maximum(AA,FR)   # the front photo decides where the hairline runs
    return C,AA,W
C,AA,W=bake(rad)

AA=np.clip((AA-.42)/.33,0,1); 
# crown: no photo looks straight down, so continue it with strands from the back view, laid over the top
yy,xx=np.meshgrid(np.arange(TH,dtype=np.float32),np.arange(TW,dtype=np.float32),indexing='ij')
PT=np.stack([cv2.remap(P[...,k].astype(np.float32),(xx+.5)/TW*NA,(yy+.5)/TH*(NP-1),cv2.INTER_LINEAR) for k in range(3)],-1)
bk=IM['back'].astype(np.float32); du=478+PT[...,0]*-1900; dw=205+(-(PT[...,2]-ch[2]))*-1500; du=350+np.abs((du-350)%560-280)+0; dw=95+np.abs((dw-95)%420-210)
top_=cv2.remap(cv2.GaussianBlur(bk,(0,0),.6),du.astype(np.float32),dw.astype(np.float32),cv2.INTER_LINEAR)
conf=np.clip(W/.05,0,1)*(AA>.6); conf=cv2.GaussianBlur(cv2.erode(cv2.morphologyEx((conf>.25).astype(np.uint8),cv2.MORPH_OPEN,np.ones((31,31))),np.ones((19,19))).astype(np.float32),(0,0),9)
upper=yy<TH*.52; t_=(1-conf)*upper*(AA>-1); lumC=(C*conf[...,None]).sum((0,1))/conf.sum(); lumT=np.median(top_[(t_>.5)],0); top_*=(lumC/lumT)
C=C*(1-t_[...,None])+top_*t_[...,None]; AA=np.where(yy<TH*.27,1,AA); 
lowf=(1-conf)*(~upper)*np.clip((.05-W)/.05,0,1); g_=cv2.GaussianBlur(C*conf[...,None],(0,0),30)/(cv2.GaussianBlur(conf,(0,0),30)[...,None]+1e-3); C=C*(1-lowf[...,None])+g_*lowf[...,None]
fillm=((yy<TH*.50)&(xx/TW>.24)&(xx/TW<.80)&(AA<.95)).astype(np.uint8); d_=cv2.dilate(fillm,np.ones((9,9))); don=np.roll(C[:,::-1],0,1); w_=cv2.GaussianBlur(d_.astype(np.float32),(0,0),6)[...,None]; C=C*(1-w_)+don*w_; AA=np.where(d_>0,1,AA); AA=np.where((yy<TH*.33),1,AA)
AW=np.concatenate([AA,AA],1); n,lab,st,_=cv2.connectedComponentsWithStats((AW>.4).astype(np.uint8)); k=1+st[1:,4].argmax(); b=(lab==k); b=b[:,:TW]|b[:,TW:]; AA=AA*(cv2.dilate(b.astype(np.uint8),np.ones((5,5)))>0)
AA[int(TH*.93):]=0
# flow field for loose locks
G=cv2.cvtColor(C.clip(0,255).astype(np.uint8),cv2.COLOR_BGR2GRAY).astype(np.float32); gx=cv2.Sobel(G,cv2.CV_32F,1,0); gy=cv2.Sobel(G,cv2.CV_32F,0,1); b_=lambda x:cv2.GaussianBlur(x,(0,0),9)
th=.5*np.arctan2(2*b_(gx*gy),b_(gx*gx)-b_(gy*gy))+np.pi/2; fu,fv=np.cos(th),np.sin(th); sg=np.where(np.abs(fv)>.25,np.sign(fv),np.where(xx/TW<.5,1,-1)*np.sign(fu)); fu,fv=fu*sg,fv*sg
Ls=cv2.GaussianBlur(cv2.cvtColor(C.clip(0,255).astype(np.uint8),cv2.COLOR_BGR2GRAY).astype(np.float32),(0,0),7); Ls=Ls-cv2.GaussianBlur(Ls,(0,0),60)
rel=cv2.remap(Ls,(np.arange(NA+1)/NA*(TW-1))[None].repeat(NP,0).astype(np.float32),(np.arange(NP)/(NP-1)*(TH-1))[:,None].repeat(NA+1,1).astype(np.float32),cv2.INTER_LINEAR); rel[:,-1]=rel[:,0]; rel*=np.clip(np.arange(NP)/14,0,1)[:,None]
P=P+D*np.clip(rel*.00055,-.007,.007)[...,None]
np.save('hairmask_front.npy',(A['front']*255).astype(np.uint8)); np.savez('shell.npz',P=P,rad=rad,ch=ch,A=cv2.resize(AA.astype(np.float32),(512,288)),fu=cv2.resize(b_(fu),(512,288)),fv=cv2.resize(b_(fv),(512,288)),C=cv2.resize(C.astype(np.float32),(512,288),interpolation=cv2.INTER_AREA))
C=(C*1.12).clip(0,255); sol=(AA>.75).astype(np.float32); acc=C*sol[...,None]; ww=sol.copy()
out=np.where(sol[...,None]>0,C,0); done=sol>0
for sg_ in(2,5,12,30,90):
    n_=cv2.GaussianBlur(acc,(0,0),sg_); d_=cv2.GaussianBlur(ww,(0,0),sg_); ok=(~done)&(d_>.02); out[ok]=(n_/(d_[...,None]+1e-6))[ok]; done|=ok
out[~done]=np.median(C[sol>0],0); C=out
cv2.imwrite('tex/hairshell.png',np.dstack([C,AA*255]).astype(np.uint8)); json.dump({k:v.tolist() for k,v in cams.items()},open('cams4.json','w'))
prev=C*AA[...,None]+np.array([200,120,200])*(1-AA[...,None]); cv2.imwrite('/tmp/hs.png',cv2.resize(prev.clip(0,255).astype(np.uint8),(1200,675)))
print('rad',rad.min(),rad.max())
