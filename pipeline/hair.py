import numpy as np, os
from scipy.ndimage import map_coordinates
HERE=os.path.dirname(os.path.abspath(__file__))
def shell(off=0.,step=1):
    z=np.load(f'{HERE}/shell.npz'); P=z['P']; ch=z['ch']; A=z['A']; NP,NA=P.shape[0],P.shape[1]-1
    r=np.linalg.norm(P-ch,axis=-1,keepdims=True); Q=ch+(P-ch)*(1+off/r); v=Q.reshape(-1,3)
    uv=np.stack(np.meshgrid(np.arange(NA+1)/NA,1-np.arange(NP)/(NP-1)),-1).reshape(-1,2); f=[]
    al=lambda i,j:A[min(287,max(0,int(i/(NP-1)*288)-3)):min(288,int((i+1)/(NP-1)*288)+3),max(0,int(j/NA*512)-3):min(512,int((j+1)/NA*512)+3)].max()
    for i in range(NP-1):
        for j in range(NA):
            if al(i,j)>.15: a=i*(NA+1)+j; q=[a,a+NA+1,a+NA+2,a+1]; f.append((q,q))
    return v,uv,f
def locks(n=460,seed=5):
    z=np.load(f'{HERE}/shell.npz'); P=z['P']; ch=z['ch']; A=z['A']; fu,fv,C=z['fu'],z['fv'],z['C']; NP,NA=P.shape[0],P.shape[1]-1; R=np.random.default_rng(seed)
    S=lambda F,u,v:float(map_coordinates(F,[[v*287],[(u%1)*511]],order=1,mode='nearest')[0]); PS=lambda u,v:np.array([map_coordinates(P[...,k],[[np.clip(v,0,1)*(NP-1)],[(u%1)*NA]],order=1,mode='nearest')[0] for k in range(3)])
    V=[];UV=[];F=[];COL=[];t=0;pts=[]
    while len(pts)<n and t<20000:
        t+=1; v=np.arccos(1-R.random()*1.75)/2.55; u=R.random()
        if v>.66 or S(A,u,v)<.9 or S(A,u,min(1,v+.05))<.8: continue
        p=PS(u,v)
        if all(np.linalg.norm(p-q[2])>.0088 for q in pts): pts.append((u,v,p))
    for u,v,p in pts:
        L=R.uniform(.040,.070); steps=7; path=[];nr=[];uvp=[]; uu,vv=u,v; lift=R.uniform(.0,.004) if R.random()<.66 else R.uniform(.006,.014); hx=R.integers(4); d0=None
        for s in range(steps):
            q=PS(uu,vv); o=(q-ch)/np.linalg.norm(q-ch); tt=s/(steps-1); path.append(q+o*(-.006+.0072*min(1,tt*2.2)+lift*tt**2)); nr.append(o); uvp.append((uu,vv))
            a,b=S(fu,uu,vv),S(fv,uu,vv); eps=.004; Tu=(PS(uu+eps,vv)-q)/eps/2048; Tv=(PS(uu,min(1,vv+eps))-q)/eps/1152; d=Tu*a+Tv*b; d/=np.linalg.norm(d)+1e-9
            if d0 is not None: d=d0*.45+d*.55; d/=np.linalg.norm(d)
            d0=d; M=np.stack([Tu,Tv],1); du,dv=np.linalg.lstsq(M,d*L/(steps-1),rcond=None)[0]; uu+=np.clip(du/2048,-.05,.05); vv=np.clip(vv+dv/1152,.01,.985)
        path=np.array(path); path[1:-1]=.25*path[:-2]+.5*path[1:-1]+.25*path[2:]; nr=np.array(nr); T=np.gradient(path,axis=0); T/=np.linalg.norm(T,axis=1,keepdims=True)+1e-9
        w0=R.uniform(.0022,.0050); b=len(V); c=np.array([S(C[...,k],u,v) for k in(2,1,0)])/255
        for s in range(steps):
            q=s/(steps-1); w=w0*(.55+.6*np.sin(min(1,q*1.4)*np.pi*.6))*(1-max(0,(q-.4)/.6)**1.5*.93); sx=np.cross(T[s],nr[s]); sx/=np.linalg.norm(sx)+1e-9; up=np.cross(sx,T[s]); up*=np.sign(up@nr[s])
            for o,l in((-1,0),(0,.35),(1,0)): V.append(path[s]+sx*o*w+up*l*w); UV.append((uvp[s][0]+o*w/.62,1-uvp[s][1])); COL.append(c)
        for s in range(steps-1):
            for j in range(2): a=b+s*3+j; F.append(([a,a+1,a+4,a+3],)*2)
    return np.array(V),np.array(UV),F,np.array(COL)
