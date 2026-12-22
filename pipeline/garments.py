from human import *
import cv2
from collections import defaultdict
def comp(suit,h,want):
    """fitted mesh of one connected garment piece from a CC0 suit"""
    p=f'{CORE}/clothes/{suit}/{suit}'; v,vt,f,dele,ref=fit(h.v*10,p+'.mhclo'); v=v*.1; par=list(range(len(v)))
    def fd(a):
        while par[a]!=a: par[a]=par[par[a]]; a=par[a]
        return a
    for a,_ in f:
        for b in a[1:]: par[fd(b)]=fd(a[0])
    n=defaultdict(int)
    for a,_ in f: n[fd(a[0])]+=1
    ids=[r for r,_ in sorted(n.items(),key=lambda t:-t[1])]; keep={ids[k] for k in want}
    fs=[(a,t) for a,t in f if fd(a[0]) in keep]; used=sorted({i for a,_ in fs for i in a}); m={i:k for k,i in enumerate(used)}
    return v[used],vt,[([m[i] for i in a],t) for a,t in fs],[ref[i] for i in used]
def vnorm(v,f):
    N=np.zeros_like(v)
    for a,_ in f: N[a]+=np.cross(v[a[2]]-v[a[0]],v[a[-1]]-v[a[1]])
    return N/(np.linalg.norm(N,axis=1,keepdims=True)+1e-9)
def clean_ao(suit,out,size=1024):
    a=cv2.imread(f'{CORE}/clothes/{suit}/{suit}_ao.png',0); a=cv2.resize(a,(size,size),interpolation=cv2.INTER_AREA).astype(np.float32); a=np.maximum(a,60)
    cv2.imwrite(out,(255*(.35+.65*a/255)).clip(0,255).astype(np.uint8))
