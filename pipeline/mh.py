"""MakeHuman (CC0) helpers: base mesh, morph targets and .mhclo proxy fitting. Units in = decimetres, Y-up."""
import numpy as np, os, glob, re
TP=os.environ.get('LJ_TP','/home/claude/tp')
MH=f'{TP}/makehuman/makehuman/data'; CORE=f'{TP}/makehuman-core/data'
def read_obj(path):
    v=[];vt=[];faces=[];grp='';groups=[]
    for l in open(path,encoding='utf8',errors='ignore'):
        p=l.split()
        if not p: continue
        if p[0]=='v': v.append([float(x) for x in p[1:4]])
        elif p[0]=='vt': vt.append([float(x) for x in p[1:3]])
        elif p[0]=='g': grp=p[1] if len(p)>1 else ''
        elif p[0]=='f':
            fv=[];ft=[]
            for q in p[1:]:
                s=q.split('/'); fv.append(int(s[0])-1); ft.append(int(s[1])-1 if len(s)>1 and s[1] else 0)
            faces.append((fv,ft)); groups.append(grp)
    return np.array(v),np.array(vt) if vt else np.zeros((1,2)),faces,groups
def target(path):
    idx=[];d=[]
    for l in open(path):
        if l.startswith('#') or not l.strip(): continue
        p=l.split(); idx.append(int(p[0])); d.append([float(x) for x in p[1:4]])
    return np.array(idx,int),np.array(d).reshape(-1,3)
class Human:
    def __init__(s):
        s.v,s.vt,s.f,s.g=read_obj(f'{MH}/3dobjs/base.obj'); s.v=s.v.copy()
    def add(s,name,w):
        p=f'{MH}/targets/{name}.target'
        i,d=target(p); s.v[i]+=d*w
    def both(s,folder,name,w):
        for side in 'lr': s.add(f'{folder}/{side}-{name}',w)
def fit(human_v,mhclo):
    """returns fitted verts, obj data and set of body verts to hide"""
    d=os.path.dirname(mhclo); obj=None; mode=None; rows=[];sc={};dele=set()
    for l in open(mhclo,encoding='utf8',errors='ignore'):
        p=l.split()
        if not p or p[0].startswith('#'): continue
        if p[0]=='obj_file': obj=p[1];continue
        if p[0] in('material','vertexboneweights_file','tag','name'): continue
        if p[0] in('x_scale','y_scale','z_scale'): sc[p[0][0]]=(int(p[1]),int(p[2]),float(p[3]));continue
        if p[0]=='verts': mode='v';continue
        if p[0]=='delete_verts': mode='d';continue
        if not re.match(r'^-?\d',p[0]): 
            if p[0] not in('-','weights'): mode=None
            continue
        if mode=='v': rows.append(p)
        elif mode=='d':
            t=l.replace('-',' - ').split();i=0
            while i<len(t):
                a=int(t[i])
                if i+2<len(t) and t[i+1]=='-': dele.update(range(a,int(t[i+2])+1)); i+=3
                else: dele.add(a); i+=1
    S=np.ones(3)
    for k,ax in(('x',0),('y',1),('z',2)):
        if k in sc: a,b,dist=sc[k]; S[ax]=abs(human_v[a][ax]-human_v[b][ax])/dist
    out=[];ref=[]
    for p in rows:
        if len(p)==1: out.append(human_v[int(p[0])]); ref.append(([int(p[0])]*3,[1,0,0]))
        else:
            i=[int(x) for x in p[:3]];w=[float(x) for x in p[3:6]];o=np.array([float(x) for x in p[6:9]]) if len(p)>=9 else np.zeros(3)
            out.append(sum(human_v[a]*b for a,b in zip(i,w))+o*S); ref.append((i,w))
    _,vt,f,_=read_obj(os.path.join(d,obj))
    return np.array(out),vt,f,dele,ref
