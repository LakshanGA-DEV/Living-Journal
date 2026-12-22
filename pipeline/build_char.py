from prev import *
from garments import *
import hair as H, json, cv2, glob
from mathutils import Vector
OUT='../public/assets'
s=reset(); h=build(); V=h.v
D=__import__('os').environ.get('LJ_TP','/home/claude/tp')+'/mpfb2/src/mpfb/data/rigs/standard/'
rig=json.load(open(D+'rig.mixamo.json')); rig=rig.get('bones',rig); wts=json.load(open(D+'weights.mixamo.json'))['weights']
gv={}
for f,g in zip(h.f,h.g): gv.setdefault(g,set()).update(f[0])
def place(j):
    if j['strategy']=='CUBE': return V[list(gv[j['cube_name']])].mean(0)
    vi=j.get('vertex_indices') or [j['vertex_index']]; return V[vi].mean(0)
z=lambda p:Vector((p[0],-p[2],p[1]))
arm=bpy.data.armatures.new('rig'); ao=bpy.data.objects.new('Rig',arm); s.collection.objects.link(ao); bpy.context.view_layer.objects.active=ao; bpy.ops.object.mode_set(mode='EDIT')
nm=lambda n:n.replace('mixamorig:',''); J={}
for n,b in rig.items():
    e=arm.edit_bones.new(nm(n)); e.head=z(place(b['head'])); e.tail=z(place(b['tail'])); e.roll=b.get('roll',0); J[nm(n)]=[place(b['head']).tolist(),place(b['tail']).tolist()]
for n,b in rig.items():
    if b.get('parent'): arm.edit_bones[nm(n)].parent=arm.edit_bones[nm(b['parent'])]
ev,evt,ef,_,_=fit(V*10,f'{MH}/eyes/high-poly/high-poly.mhclo'); ev=ev*.1
for side,sg in(('Left',1),('Right',-1)):
    c=ev[ev[:,0]*sg>0]; c=(c.min(0)+c.max(0))/2; c[2]=ev[ev[:,0]*sg>0][:,2].max()-.0125*1.05; e=arm.edit_bones.new(side+'Eye'); e.head=z(c); e.tail=z(c+[0,0,.02]); e.parent=arm.edit_bones['Head']; J[side+'Eye']=[c.tolist(),(c+[0,0,.02]).tolist()]
bpy.ops.object.mode_set(mode='OBJECT'); json.dump(J,open(OUT+'/joints.json','w'))
W={}
for b,l in wts.items():
    for i,w in l: W.setdefault(i,{})[nm(b)]=w
def skin(o,weights):
    for i,w in enumerate(weights):
        t=sorted(w.items(),key=lambda k:-k[1])[:4]; S=sum(x for _,x in t) or 1
        for b,x in t:
            g=o.vertex_groups.get(b) or o.vertex_groups.new(name=b); g.add([i],x/S,'REPLACE')
    m=o.modifiers.new('arm','ARMATURE'); m.object=ao; o.parent=ao
def refw(ref):
    out=[]
    for i,w in ref:
        d={}
        for a,x in zip(i,w):
            for b,y in W.get(a,{}).items(): d[b]=d.get(b,0)+max(x,0)*y
        out.append(d or {'Hips':1})
    return out
def compact(v,fs):
    u=sorted({i for a,_ in fs for i in a}); m={i:k for k,i in enumerate(u)}; return u,v[u],[([m[i] for i in a],t) for a,t in fs]
M=lambda n:mat(n)
def subdiv(o,lv=1):
    bpy.context.view_layer.objects.active=o; m=o.modifiers.new('ss','SUBSURF'); m.levels=lv; m.render_levels=lv; bpy.ops.object.modifier_move_to_index(modifier='ss',index=0); bpy.ops.object.modifier_apply(modifier='ss'); o.data.shade_smooth()
def wrinkle(o,kind):
    """anatomical fold displacement: diagonal drag lines at elbows, knees, waist and hem"""
    me=o.data; n=[v.normal.copy() for v in me.vertices]; A=lambda p,c,r:math.exp(-((p-Vector(z(np.array(c)))).length/r)**2)
    el,er=J['LeftForeArm'][0],J['RightForeArm'][0]; kl,kr=J['LeftLeg'][0],J['RightLeg'][0]; al,ar=J['LeftFoot'][0],J['RightFoot'][0]
    for v,nn in zip(me.vertices,n):
        p=v.co; x,y,zz=p; d=0
        if kind=='top':
            k=A(p,el,.11)+A(p,er,.11); ax=abs(x)*1.0-zz*.35; d+=k*.0042*math.sin(ax*165+3*math.sin(y*30))
            k2=max(0,1-abs(abs(x)-.17)/.09)*max(0,1-abs(zz-1.28)/.16); d+=k2*.0038*math.sin((abs(x)*.8+zz)*120+y*18)
            k3=max(0,1-abs(zz-1.0)/.13)*(1 if abs(x)<.24 else 0); d+=k3*.0034*math.sin(zz*95+x*34+2*math.sin(x*22+y*9))
        else:
            k=A(p,kl,.13)+A(p,kr,.13); d+=k*.0042*math.sin(zz*150+x*50+2*math.sin(y*34)); k=A(p,al,.15)+A(p,ar,.15); d+=k*.0052*math.sin(zz*125+2.2*math.sin(x*42+y*30))
            k=max(0,1-abs(zz-.88)/.09)*max(0,1-abs(x)/.2); d+=k*.003*math.sin((zz*.7+abs(x)*1.1)*150)
        v.co=p+nn*d
# body: keep only what shows (head, neck, neckline, forearms, hands)
def shows(a):
    p=V[a].mean(0); b={}
    for i in a:
        for k,w in W.get(i,{}).items(): b[k]=b.get(k,0)+w
    if not b: return False
    t=max(b,key=b.get)
    return t in('Head','Neck') or 'Hand' in t or ('ForeArm' in t and abs(p[0])>abs(J['LeftForeArm'][0][0])+.10) or (p[1]>1.355 and abs(p[0])<.16)
bf=[f for f in body_faces(h) if shows(f[0])]
def morph(n,ws):
    d=np.zeros_like(V)
    for t,w in ws.items(): i,x=target(f'{MH}/targets/expression/units/{t}.target'); d[i]+=x*.1*w
    return d
import os
def race(n): return n if os.path.exists(f'{MH}/targets/expression/units/{n}.target') else f'asian/{n}'
MO={'blink':{'eye-left-closure':1,'eye-right-closure':1},'smile':{'mouth-corner-puller':.55,'mouth-elevation':.12},'browUp':{'eyebrows-left-up':.6,'eyebrows-right-up':.6},'focus':{'eyebrows-left-down':.45,'eyebrows-right-down':.45}}
MO={k:morph(k,{race(t):w for t,w in v.items()}) for k,v in MO.items()}
def keys(o,base,moved):
    o.shape_key_add(name='Basis')
    for k,mv in moved.items():
        sk=o.shape_key_add(name=k)
        for i,p in enumerate(mv): sk.data[i].co=z(p)
u,v,f=compact(V,bf); o=mesh('Body',v,h.vt,f,M('skin')); skin(o,[W.get(i,{'Head':1}) for i in u]); keys(o,v,{k:(V+d)[u] for k,d in MO.items()})
o=mesh('Eyes',ev,evt,ef,M('eye')); skin(o,[{'LeftEye':1} if p[0]>0 else {'RightEye':1} for p in ev])
lp=glob.glob(f'{CORE}/eyelashes/eyelashes02/*.mhclo')[0]; lv,lvt,lf,_,_=fit(V*10,lp); o=mesh('Lashes',lv*.1,lvt,lf,M('lash')); skin(o,[{'Head':1}]*len(lv)); keys(o,lv,{'blink':fit((V+MO['blink'])*10,lp)[0]*.1})
v,uv,f=H.shell(); u,v,f=compact(v,f); o=mesh('HairShell',v,uv,f,M('hair')); skin(o,[{'Head':1}]*len(v))
v,uv,f,_=H.locks(); o=mesh('HairLocks',v,uv,f,M('hair')); skin(o,[{'Head':1}]*len(v))
def garment(name,parts,off,kind,sub=1):
    obs=[]
    for suit,want in parts:
        v,vt,f,ref=comp(suit,h,want); v=v+vnorm(v,f)*off; o=mesh(name,v,vt,f,M(name.lower())); skin(o,refw(ref)); sub and subdiv(o,sub); wrinkle(o,kind) if kind else None; obs.append(o)
    print(name,sum(len(o.data.polygons) for o in obs)); return obs
garment('Overshirt',[('male_casualsuit05',[0])],.005,'top'); 
garment('Collar',[('male_casualsuit05',[3])],.003,None)
garment('Tee',[('male_casualsuit06',[0])],-.002,None,0); garment('Trousers',[('male_casualsuit04',[0])],.005,'leg')
sv,svt,sf,_,sr=fit(V*10,f'{CORE}/clothes/shoes06/shoes06.mhclo'); o=mesh('Shoes',sv*.1,svt,sf,M('shoes')); skin(o,refw(sr))
bpy.ops.object.select_all(action='SELECT')
bpy.ops.export_scene.gltf(filepath=OUT+'/character.glb',export_format='GLB',export_yup=True,export_apply=False,export_skins=True,export_morph=True,export_morph_normal=False,export_materials='EXPORT',export_animations=False,export_def_bones=False)
# textures
def webp(img,p,q=88):   # exact=True keeps colour under transparent pixels; without it every alpha edge gets a black fringe
    from PIL import Image
    Image.fromarray(cv2.cvtColor(img,cv2.COLOR_BGRA2RGBA if img.ndim==3 and img.shape[2]==4 else cv2.COLOR_BGR2RGB)).save(p,quality=q,method=6,exact=True)
sk_=cv2.imread('tex/skin.png'); S_=sk_.shape[0]; m_=np.zeros((S_,S_),np.float32); cv2.fillPoly(m_,[(np.array([[.0,.17],[.65,.17],[.65,.60],[.655,.87],[.52,.86],[.38,.63],[.24,.86],[.0,.86]])*S_).astype(np.int32)],1.); m_=cv2.GaussianBlur(m_,(0,0),14)[...,None]   # always under clothes: plain tone
sk_=(sk_*(1-m_)+np.array([112,140,178.])*m_).astype(np.uint8); webp(sk_,OUT+'/skin.webp',90); webp(cv2.imread('tex/hairshell.png',-1),OUT+'/hair.webp',90); webp(cv2.resize(cv2.imread('tex/eye.png',-1),(512,512),interpolation=cv2.INTER_AREA),OUT+'/eye.webp',92)
l=cv2.imread(glob.glob(f'{CORE}/eyelashes/eyelashes02/*.png')[0],-1); webp(cv2.resize(l,(512,512),interpolation=cv2.INTER_AREA),OUT+'/lash.webp',92)
sh=cv2.cvtColor(cv2.resize(cv2.imread(f'{CORE}/clothes/shoes06/shoes06_diffuse.png')[...,:3],(512,512),interpolation=cv2.INTER_AREA),cv2.COLOR_BGR2GRAY).astype(np.float32); sh=(70+sh*.95).clip(0,255); webp(np.dstack([sh*.94,sh*.97,sh]).astype(np.uint8),OUT+'/shoes.webp',85)
for su,n in(('05','ao_shirt'),('06','ao_tee'),('04','ao_trousers')): clean_ao(f'male_casualsuit{su}','/tmp/x.png',1024); webp(cv2.imread('/tmp/x.png'),f'{OUT}/{n}.webp',80)
