"""Fit head shape to the 4-view reference sheet: cameras + shape targets, then landmark/contour warp."""
from human import *
import glob,os,json,cv2
from scipy.optimize import least_squares
from scipy.spatial.transform import Rotation as Ro
from scipy.spatial import cKDTree
h0=build(face={k:0 for k in FACE}); V0=h0.v; top0=V0[:13380,1].max(); z0=top0-.125
BF=[f[0] for f,g in zip(h0.f,h0.g) if g=='body']; bv=np.array(sorted({i for f in BF for i in f})); hv=bv[V0[bv,1]>top0-.33]
def front(x,y,zmin=.08):
    c=bv[V0[bv,2]>zmin]; return c[np.argmin(np.hypot(V0[c,0]-x/1e3,V0[c,1]-z0-y/1e3)-.15*V0[c,2])]
def mid(y,zmin=.1): c=bv[(abs(V0[bv,0])<.0012)&(V0[bv,2]>zmin)]; return c[np.argmin(abs(V0[c,1]-z0-y/1e3))]
def side(u,y):
    c=bv[V0[bv,0]<-.03]; d=np.hypot(V0[c,2]-.06-u/1e3,V0[c,1]-z0-y/1e3); k=c[d<d.min()+.003]; return k[np.argmin(V0[k,0])]
tr=cKDTree(V0[bv]); mir=lambda i:bv[tr.query(V0[i]*[-1,1,1])[1]]
R=dict(eo=front(-42,13.9),ei=front(-20.8,10.5),eu=front(-31,16.5),el=front(-31,9.3),ala=front(-17,-28),mc=front(-21.5,-61),lp=front(-6,-49),go=side(6,-64),jm=side(34,-88),et=side(-16,20.5),eb=side(-30,8),lo=side(-5,-33),nost=front(-9,-32))
C=dict(nt=mid(-20,.15),sn=mid(-35,.12),ls=mid(-51,.12),st=mid(-60,.12),li=mid(-72,.12),pg=mid(-90,.12),me=mid(-101,.11),na=mid(10,.11),gl=mid(28,.11),fh=mid(55,.10),cr=mid(-77,.12))
IDX={**{'R'+k:v for k,v in R.items()},**{'L'+k:mir(v) for k,v in R.items()},**C}
OBS={'front':dict(Reo=(391,350.4),Rei=(459.6,350.4),Reu=(422,334),Rel=(424,357),Lei=(538.8,350.4),Leo=(611.7,349.6),Leu=(577.5,334),Lel=(578.3,357.5),nt=(502.5,415),sn=(502,455),Rala=(458.3,435),Lala=(548,435),Rmc=(442,502),Lmc=(563,502),Rlp=(485.8,477.5),Llp=(520,477.5),ls=(502,482),st=(502.5,499),li=(502,523),me=(501,610),Rlo=(326,495),Llo=(663.8,495),Rnost=(482.5,437),Lnost=(523,437)),
 'left':dict(na=(281,321),nt=(219,404),sn=(256,439),ls=(249,462),st=(266,480),li=(256,500),cr=(268.8,518),pg=(260,552),me=(295,592),Lala=(294,417),Leo=(362,321),Lmc=(296.7,480),gl=(277,290),fh=(292,245),Lgo=(492,540),Let=(568.8,315),Leb=(606,358),Llo=(525,454)),
 'tq':dict(Reo=(521,299),Rei=(592,307.5),Reu=(556.7,285),Rel=(561,312),Leo=(702.5,308),nt=(682,357),sn=(667,406),Rala=(611,381),Lala=(692,379.6),Rmc=(594,445),Lmc=(688,454),ls=(667,428),st=(661,446),li=(661,468),me=(650,561),Rgo=(429.6,502.5),Rjm=(498,534),Ret=(338,325.4),Reb=(306,365),Rlo=(379.6,450.4))}
WT={'et':.35,'eb':.35,'lo':.5,'go':.5,'jm':.35,'fh':.5,'gl':.7}
views=list(OBS); names=[]
for fo in('head','chin','cheek','nose','eyes','mouth','eyebrows','forehead','ears','neck'):
    for p in sorted(glob.glob(f'{MH}/targets/{fo}/*.target')):
        n=os.path.basename(p)[:-7]
        if n[:2]=='r-' or any(k in n for k in('trans-in','trans-out','age','cleft','dimples','laugh','head-trans','double','shape','flap')): continue
        names.append(f'lr:{fo}/{n[2:]}' if n[:2]=='l-' else f'{fo}/{n}')
TG=[]
for n in names:
    d=np.zeros_like(V0)
    for q in([n] if n[:3]!='lr:' else [n[3:].replace('/','/l-'),n[3:].replace('/','/r-')]):
        i,dd=target(f'{MH}/targets/{q}.target'); d[i]+=dd*.1
    TG.append(d)
fy=np.clip((V0[:,1]-(top0-.30))/.10,0,1)*np.clip((V0[:13380,1].max()+.05-V0[:,1])/.02,0,1); ze=V0[IDX['Reb'],2]
fz=fy*(1/(1+np.exp(-(V0[:,2]-ze)/.012)))
for a in(np.stack([0*fy,0*fy,(V0[:,2]-ze)*fz],1),np.stack([V0[:,0]*fy,0*fy,0*fy],1),np.stack([0*fy,(V0[:,1]-z0)*fy,0*fy],1)): TG.append(a)
names+=['_z','_x','_y']
TG=np.array(TG); c0=np.array([0,z0,.05])
def proj(X,c):
    q=(X-c0)@Ro.from_euler('YXZ',c[:3]).as_matrix().T; k=c[5]/(1-q[:,2]/c[6]); return np.stack([c[3]+k*q[:,0],c[4]-k*q[:,1]],1),q
key={v:list(OBS[v]) for v in views}; vi={v:np.array([IDX[k] for k in key[v]]) for v in views}; P={v:np.array([OBS[v][k] for k in key[v]],float) for v in views}
W={v:np.array([WT.get(k.lstrip('RL') if k[0] in 'RL' else k,1.) for k in key[v]]) for v in views}
WR=np.array([2.2]*(len(names)-3)+[3.]*3); sc=np.array([1,1,1,100,100,1000,1]); nV=len(views)
def res(p):
    w=p[7*nV:]; out=[(w-0)*WR,[(p[7]+1.55)*150,p[0]*150]]
    for k,v in enumerate(views):
        c=p[7*k:7*k+7]*sc; X=V0[vi[v]]+np.tensordot(w,TG[:,vi[v]],1); out+=[((proj(X,c)[0]-P[v])*W[v][:,None]).ravel(),[(c[6]-2.0)*4,(p[7*k+5]-p[5])*30]]
    return np.concatenate(out)
ini={'front':0,'left':-1.57,'tq':.75}; x0=np.concatenate([np.array([ini[v],0,0,500,350,2300,2.])/sc for v in views]+[np.full(len(names),.05)])
lo=np.concatenate([[-3,-1,-1,0,0,1,1]]*nV+[np.zeros(len(names)-3),[-.3]*3]); hi=np.concatenate([[3,1,1,20,20,4,4]]*nV+[np.ones(len(names))])
r=least_squares(res,x0,bounds=(lo,hi),max_nfev=60); w=r.x[7*nV:]; cams={v:(r.x[7*k:7*k+7]*sc) for k,v in enumerate(views)}
V=V0+np.tensordot(w,TG,1)
def report(V,t):
    for v in views:
        e=np.hypot(*(proj(V[vi[v]],cams[v])[0]-P[v]).T); print(t,v,'err px mean %.1f max %.1f (%s)'%(e.mean(),e.max(),key[v][e.argmax()]),'yaw %.0f pitch %.0f roll %.0f scale %.0f'%(*np.degrees(cams[v][:3]),cams[v][5]))
report(V,'targets'); print('stretch z,x,y',w[-3:])
# contours traced on the pictures (skin/background or jaw edge)
CT={'front':[(333,386),(336,420),(342,470),(347,505),(351,536),(360,553),(374,567),(394,581),(416,592),(445,602),(475,608),(501,610),(530,608),(558,601),(578,592),(596,581),(611.7,571),(629,555),(637.5,538),(642,505),(648,470),(653,420),(655,386)],
 'left':[(310,208),(300,228),(290,250),(283,265),(277,290),(279,310),(281,322),(270,335),(257,352),(243,370),(228,385),(220,396),(219,404),(223,414),(236,424),(249,429),(256,440),(254,452),(249,460),(253,472),(265,479),(256,490),(254,499),(260,507),(269,519),(263,536),(260,554),(264,568),(276,584),(295,593)],
 'tq':[(697,340),(706,365),(708,390),(706,420),(700,450),(696,480),(690,505),(686,528),(679,545),(665,558),(648,561)]}
def normals(V):
    N=np.zeros_like(V)
    for a in BF: N[a]+=np.cross(V[a[2]]-V[a[0]],V[a[-1]]-V[a[1]])
    return N/(np.linalg.norm(N,axis=1,keepdims=True)+1e-9)
face=hv[(V0[hv,2]>-.0)&(V0[hv,1]<top0-.045)&(V0[hv,1]>top0-.24)]; ear=(abs(V0[:,0])>.071)&(V0[:,2]<.075); face=face[~ear[face]]
def rbf(V,x,d,wt,sig,lam):
    K=np.exp(-((x[:,None]-x[None])**2).sum(-1)/(2*sig**2)); Cc=np.linalg.solve(K+np.diag(lam/np.maximum(wt,1e-3)),d); s=np.where(V[:,1]>top0-.36)[0]
    fall=np.clip((V[s,1]-(top0-.34))/.09,0,1)[:,None]; V=V.copy(); V[s]+=np.exp(-((V[s][:,None]-x[None])**2).sum(-1)/(2*sig**2))@Cc*fall; return V
for it,(sig,lam) in enumerate([(.035,1.),(.028,.6),(.022,.5),(.016,.4),(.013,.4),(.011,.4)]):
    # refit cameras, then turn 2-D misses into least-squares 3-D moves, symmetrised
    for v in views: cams[v]=least_squares(lambda c:np.concatenate([((proj(V[vi[v]],c*sc)[0]-P[v])*W[v][:,None]).ravel(),[(c[6]-2)*8,(c[0]-{'front':0,'left':-1.55,'tq':cams[v][0]}[v])*150]]),cams[v]/sc).x*sc
    N=normals(V); acc={}
    def add(i,v,e,wg):
        c=cams[v]; Rm=Ro.from_euler('YXZ',c[:3]).as_matrix(); q=(V[i]-c0)@Rm.T; k=c[5]/(1-q[2]/c[6]); J=k*np.array([Rm[0],-Rm[1]])/1000
        for s_ in(1,-1):
            j=i if s_==1 else int(mir(i)); F=np.diag([s_,1,1]); A,b=acc.setdefault(j,[np.eye(3)*.9,np.zeros(3)]); JJ=J@F; A+=wg*JJ.T@JJ; b+=wg*JJ.T@e
    for v in views:
        pr=proj(V[vi[v]],cams[v])[0]
        for i,a,b,wg in zip(vi[v],pr,P[v],W[v]): add(int(i),v,b-a,wg)
        c=cams[v]; Rm=Ro.from_euler('YXZ',c[:3]).as_matrix(); pp=proj(V[face],c)[0]; nz=(N[face]@Rm.T)[:,2]
        rim=face[(abs(nz)<.33)] if v!='front' else face[(abs(nz)<.42)]; rp=proj(V[rim],c)[0]; nn=(N[rim]@Rm.T)[:,:2]*[1,-1]
        for a,b in zip(CT[v][:-1],CT[v][1:]):
            for t in(0,.5):
                m=np.array(a)*(1-t)+np.array(b)*t; o=np.array([b[1]-a[1],-(b[0]-a[0])],float); o/=np.linalg.norm(o)
                if v=='tq': o=-o
                o=o if abs((nn@o)).max()>0 and True else o; al=abs(nn@o)>.6; dd=np.hypot(*(rp-m).T)+(~al)*50; k=dd.argmin()
                if dd[k]<26: e=o*((m-rp[k])@o); add(int(rim[k]),v,e,.35)
    ids=np.array(list(acc)); D=np.array([np.linalg.solve(*acc[i])/1000 for i in ids]); V=rbf(V,V[ids],D,np.ones(len(ids)),sig,lam)
    report(V,f'warp{it}')
# store the final per-vertex offset for the head
json.dump({'face':{},'weights':{n:round(float(a),4) for n,a in zip(names,w) if abs(a)>.01},'c0':c0.tolist(),'cams':{v:c.tolist() for v,c in cams.items()}},open('facefit.json','w'))
np.savez_compressed('headwarp.npz',d=(V-V0).astype(np.float32),top0=top0)
