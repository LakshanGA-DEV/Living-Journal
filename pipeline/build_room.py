"""Models the study in Blender (static shell + furniture, dynamic parts as separate nodes), packs UV2 and bakes 5 light groups."""
import bpy,bmesh,math,json,sys,random,numpy as np,cv2
from mathutils import Vector,Matrix
import os
OUT=os.environ.get('LJ_OUT','../public/assets'); random.seed(8); RES=int(sys.argv[1]) if len(sys.argv)>1 else 512; SPP=int(sys.argv[2]) if len(sys.argv)>2 else 8
bpy.ops.wm.read_factory_settings(use_empty=True); S=bpy.context.scene; S.render.engine='CYCLES'
Z=lambda x,y,z:Vector((x,-z,y))
MC={'oak':(.62,.44,.25),'cedar':(.55,.33,.17),'walnut':(.22,.12,.07),'floor':(.5,.35,.2),'plaster':(.80,.73,.62),'rug':(.6,.5,.36),'cream':(.78,.73,.64),'accent':(.62,.24,.10),'leather':(.12,.10,.09),'metal':(.55,.5,.42),'black':(.05,.05,.05),'ceramic':(.7,.66,.6),'leaf':(.10,.22,.07),'bark':(.3,.22,.14),'shoji':(.86,.82,.72),'em_globe':(.9,.6,.35),'em_andon':(.9,.8,.6),'em_candle':(.9,.7,.5),'art':(.7,.66,.55),'books':(.4,.3,.25),'soil':(.1,.07,.05),'glass':(.8,.85,.85),'hall':(.6,.52,.42)}
mats={}
def M(n):
    if n not in mats: m=bpy.data.materials.new(n); m.use_nodes=True; b=m.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value=(*MC.get(n,(.5,.5,.5)),1); b.inputs['Roughness'].default_value=.8; mats[n]=m
    return mats[n]
stat=[];dyn=[]
WOOD={'oak','cedar','walnut','floor','bark'}; TILE={'floor':1.5,'plaster':2.2,'rug':.8,'cream':.35,'accent':.35,'leather':.5,'oak':1.0,'cedar':1.2,'walnut':1.0}
def boxuv(o,mat,flip=False):
    me=o.data; uv=me.uv_layers.get('UVMap') or me.uv_layers.new(name='UVMap'); t=TILE.get(mat,1.); d=np.array(o.dimensions); la=int(np.argmax([d[0],d[1],d[2]])); r=(hash(o.name)%97/97.,hash(o.name)%89/89.) if mat!='floor' else (0,0)
    for p in me.polygons:
        n=p.normal; a=max(range(3),key=lambda i:abs(n[i])); ax=[i for i in range(3) if i!=a]
        if mat in WOOD and ax[1]==la: ax=ax[::-1]
        if flip: ax=ax[::-1]
        for li in p.loop_indices: c=me.vertices[me.loops[li].vertex_index].co; uv.data[li].uv=(c[ax[0]]/t+r[0],c[ax[1]]/t+r[1])
def fin(o,mat,dynm=False,smooth=False,uv=True,flip=False):
    o.data.materials.clear(); o.data.materials.append(M(mat)); 
    if uv: boxuv(o,mat,flip)
    if smooth: o.data.shade_smooth()
    (dyn if dynm else stat).append(o); return o
def link(name,bm):
    me=bpy.data.meshes.new(name); bm.to_mesh(me); bm.free(); o=bpy.data.objects.new(name,me); S.collection.objects.link(o); return o
def box(name,mat,x0,x1,y0,y1,z0,z1,bev=.006,seg=2,dynm=False,flip=False,rot=None,smooth=True):
    bm=bmesh.new(); bmesh.ops.create_cube(bm,size=1); c=Vector(((x0+x1)/2,(y0+y1)/2,(z0+z1)/2)); d=(x1-x0,y1-y0,z1-z0)
    for v in bm.verts: v.co=Vector((v.co.x*d[0],v.co.y*d[2],v.co.z*d[1]))
    if bev: bmesh.ops.bevel(bm,geom=bm.edges[:],offset=min(bev,min(d)*.45),segments=seg,affect='EDGES',profile=.5)
    o=link(name,bm); 
    if rot: o.data.transform(rot)
    bpy.context.view_layer.update(); fin(o,mat,dynm,False,True,flip)
    if smooth and bev: o.data.shade_smooth(); 
    o.data.transform(Matrix.Translation(Z(*c))); return o
def lathe(name,mat,prof,c,seg=28,dynm=False,cap=True):
    bm=bmesh.new(); rings=[[bm.verts.new((r*math.cos(a),r*math.sin(a),y)) for a in [2*math.pi*k/seg for k in range(seg)]] for r,y in prof]
    for a,b in zip(rings[:-1],rings[1:]):
        for k in range(seg): bm.faces.new((a[k],a[(k+1)%seg],b[(k+1)%seg],b[k]))
    if cap: bm.faces.new(rings[0][::-1]); bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm,faces=bm.faces); o=link(name,bm); uv=o.data.uv_layers.new(name='UVMap')
    fin(o,mat,dynm,True); o.data.transform(Matrix.Translation(Z(*c))); return o
def tube(name,mat,pts,r,seg=10,dynm=False):
    cu=bpy.data.curves.new(name,'CURVE'); cu.dimensions='3D'; sp=cu.splines.new('BEZIER' if len(pts)>2 else 'POLY'); (sp.bezier_points if len(pts)>2 else sp.points).add(len(pts)-1)
    for k,p in enumerate(pts):
        if len(pts)>2: b=sp.bezier_points[k]; b.co=Z(*p); b.handle_left_type=b.handle_right_type='AUTO'
        else: sp.points[k].co=(*Z(*p),1)
    cu.bevel_depth=r; cu.bevel_resolution=max(1,seg//4); cu.resolution_u=8; cu.use_fill_caps=True; o=bpy.data.objects.new(name,cu); S.collection.objects.link(o); dg=bpy.context.evaluated_depsgraph_get(); me=bpy.data.meshes.new_from_object(o.evaluated_get(dg)); bpy.data.objects.remove(o); o=bpy.data.objects.new(name,me); S.collection.objects.link(o)
    for u in list(me.uv_layers): me.uv_layers.remove(u)
    bpy.context.view_layer.update(); return fin(o,mat,dynm,True)
def cushion(name,mat,c,d,puff=.35,rx=0,ry=0,dynm=False,sub=2):
    bm=bmesh.new(); bmesh.ops.create_cube(bm,size=1); bmesh.ops.subdivide_edges(bm,edges=bm.edges[:],cuts=3,use_grid_fill=True)
    for v in bm.verts:
        p=v.co*2; f=1-.10*(p.x**2+p.y**2); v.co=Vector((v.co.x*d[0]*(1-.06*p.y**2*p.z**2),v.co.y*d[2]*(1-.06*p.x**2*p.z**2),v.co.z*d[1]*(1+puff*(1-p.x**2)*(1-p.y**2))*(.72+.28*f)))
    o=link(name,bm); m=o.modifiers.new('s','SUBSURF'); m.levels=m.render_levels=sub-1; bpy.context.view_layer.objects.active=o; bpy.ops.object.modifier_apply(modifier='s'); bpy.context.view_layer.update(); fin(o,mat,dynm,True)
    o.data.transform(Matrix.Translation(Z(*c))@Matrix.Rotation(ry,4,'Z')@Matrix.Rotation(rx,4,'X')); return o
X0,X1,Y1,Z0,Z1=-3.1,3.1,2.9,-2.6,3.2
# ---------- shell
box('floor','floor',X0,X1,-.05,0,Z0,Z1,0,flip=False); box('ceil','cedar',X0,X1,Y1,Y1+.04,Z0,Z1,0)
wx,wy0,wy1=1.5,.82,2.36
box('wb1','plaster',X0,-wx,0,Y1,Z0-.2,Z0,0);box('wb2','plaster',wx,X1,0,Y1,Z0-.2,Z0,0);box('wb3','plaster',-wx,wx,0,wy0,Z0-.2,Z0,0);box('wb4','plaster',-wx,wx,wy1,Y1,Z0-.2,Z0,0)
box('wr','plaster',X1,X1+.1,0,Y1,Z0,Z1,0); box('wf','plaster',X0,X1,0,Y1,Z1,Z1+.1,0)
dz0,dz1,dy=.62,1.54,2.1
box('wl1','plaster',X0-.12,X0,0,Y1,Z0,dz0,0);box('wl2','plaster',X0-.12,X0,0,Y1,dz1,Z1,0);box('wl3','plaster',X0-.12,X0,dy,Y1,dz0,dz1,0)
# hallway seen through the open door
box('h1','hall',X0-1.5,X0-1.4,0,Y1,-.6,2.8,0);box('h2','floor',X0-1.4,X0-.0,-.05,0,-.6,2.8,0);box('h3','hall',X0-1.4,X0-.12,0,Y1,-.7,-.6,0);box('h4','hall',X0-1.4,X0-.12,0,Y1,2.8,2.9,0);box('h5','cedar',X0-1.4,X0-.12,2.4,2.44,-.6,2.8,0)
# timber frame: posts, tie beams, rafters
for x in(X0+.05,-1.62,1.62,X1-.05): box(f'post{x}','cedar',x-.06,x+.06,0,Y1,Z0,Z0+.07,.008)
for z in(-1.0,dz1+.14,X1): pass
box('tieb','cedar',X0,X1,2.44,2.58,Z0,Z0+.08,.008)
for x,a in((X0,1),(X1,-1)): box(f'tie{x}','cedar',min(x,x+a*.07),max(x,x+a*.07),2.44,2.58,Z0,Z1,.008)
box('tief','cedar',X0,X1,2.44,2.58,Z1-.07,Z1,.008)
for k in range(6): z=-2.05+k*1.0; box(f'raf{k}','cedar',X0,X1,Y1-.19,Y1,z-.065,z+.065,.010)
box('ridge','cedar',-.08,.08,Y1-.13,Y1,Z0,Z1,.008)
for x in(-3.04,3.04): 
    for z in(-.75,3.12): box(f'p{x}{z}','cedar',x-.05,x+.05,0,Y1,z-.05,z+.05,.006)
for a in((X0,X1,Z0,Z0+.018),(X0,X1,Z1-.018,Z1),(X1-.018,X1,Z0,Z1),(X0,X0+.018,Z0,dz0-.09),(X0,X0+.018,dz1+.09,Z1)): box(f'skirt{a}','cedar',a[0],a[1],0,.09,a[2],a[3],.004)
# window frame, sill
box('sill','oak',-wx-.1,wx+.1,wy0-.05,wy0,Z0-.12,Z0+.16,.012)
for y0,y1 in((wy1,wy1+.08),(wy0,wy0+.05)): box(f'wf{y0}','oak',-wx,wx,y0-.0,y1,Z0-.12,Z0+.02,.006)
for x in(-wx,-.78,.74,wx-.05): box(f'wm{x}','oak',x,x+.05,wy0,wy1,Z0-.12,Z0+.02,.006)
for sx in(-1,1):   # fixed side lights
    a,b=sorted((sx*.79,sx*(wx-.05))); box(f'sl{sx}','oak',a,b,1.58,1.605,Z0-.07,Z0-.04,.003)
def sash(name,x0,x1):
    t=.055; p=[box(name+'a','oak',x0,x0+t,wy0+.055,wy1-.005,Z0-.09,Z0-.045,.006,dynm=True),box(name+'b','oak',x1-t,x1,wy0+.055,wy1-.005,Z0-.09,Z0-.045,.006,dynm=True),box(name+'c','oak',x0,x1,wy1-.06,wy1-.005,Z0-.09,Z0-.045,.006,dynm=True),box(name+'d','oak',x0,x1,wy0+.055,wy0+.125,Z0-.09,Z0-.045,.006,dynm=True),box(name+'e','oak',x0,x1,1.585,1.605,Z0-.08,Z0-.055,.003,dynm=True),box(name+'g','glass',x0+t,x1-t,wy0+.12,wy1-.06,Z0-.070,Z0-.066,0,dynm=True)]
    return p
def join(name,obs,origin):
    for o in obs: dyn.remove(o)
    with bpy.context.temp_override(active_object=obs[0],selected_objects=obs,selected_editable_objects=obs): bpy.ops.object.join()
    o=obs[0]; o.name=name; o.data.name=name; o.data.transform(Matrix.Translation(-Z(*origin))); o.location=Z(*origin); dyn.append(o); return o
join('SashL',sash('sL',-.73,-.002),(-.73,0,Z0-.0675)); join('SashR',sash('sR',.002,.74),(.74,0,Z0-.0675))
hb=[lathe('hb','metal',[(.016,-.03),(.016,.03)],(0.03,1.5,Z0-.035),12,True),box('hl','metal',.018,.042,1.38,1.51,Z0-.028,Z0-.010,.006,dynm=True)]; join('WinHandle',hb,(.03,1.5,Z0-.03))
for sx in(-1,1): # shoji screens that slide over the side lights at night
    w=.76; x0=sx*1.12-w/2; p=[]
    for a in((x0,x0+.03,wy0+.02,wy1+.06),(x0+w-.03,x0+w,wy0+.02,wy1+.06),(x0,x0+w,wy0+.02,wy0+.055),(x0,x0+w,wy1+.025,wy1+.06)): p.append(box('q','cedar',a[0],a[1],a[2],a[3],Z0+.10,Z0+.125,.003,dynm=True))
    for i in range(1,3): xx=x0+w*i/3; p.append(box('q','cedar',xx-.006,xx+.006,wy0+.05,wy1+.03,Z0+.106,Z0+.12,0,dynm=True))
    for i in range(1,5): yy=wy0+.05+(wy1-wy0)*i/5; p.append(box('q','cedar',x0+.02,x0+w-.02,yy-.006,yy+.006,Z0+.106,Z0+.12,0,dynm=True))
    p.append(box('q','shoji',x0+.02,x0+w-.02,wy0+.04,wy1+.04,Z0+.110,Z0+.113,0,dynm=True)); join('Shoji'+('L' if sx<0 else 'R'),p,(sx*1.12,0,Z0))
box('rail','cedar',-2.35,2.35,wy1+.06,wy1+.085,Z0+.08,Z0+.15,.004)
# door
for z0,z1 in((dz0-.08,dz0),(dz1,dz1+.08)): box(f'df{z0}','cedar',X0-.13,X0+.03,0,dy+.08,z0,z1,.006)
box('dft','cedar',X0-.13,X0+.03,dy,dy+.08,dz0-.08,dz1+.08,.006)
dp=[box('d1','walnut',X0-.075,X0-.035,.01,dy-.005,dz0+.005,dz1-.005,.004,dynm=True)]
for y0,y1 in((.16,.92),(1.06,1.96)): 
    for sx in(X0-.081,X0-.035): dp.append(box('d2','walnut',sx,sx+.012,y0,y1,dz0+.13,dz1-.13,.006,dynm=True))
for sx,q in((X0-.02,1),(X0-.09,-1)): dp+=[lathe('dr','metal',[(.026,-.004),(.026,.004)],(sx-.012*q,1.0,dz0+.075),16,True)]
join('Door',dp,(X0-.055,0,dz1)); 
dh=[]
for q,sx in((1,X0+.022),(-1,X0-.132)): dh+=[tube('dl','metal',[(X0-.055,1.0,dz0+.075),(sx,1.0,dz0+.075)],.009,8,True),box('dl2','metal',sx-.008,sx+.008,.990,1.012,dz0+.066,dz0+.20,.005,dynm=True)]
join('DoorHandle',dh,(X0-.055,1.0,dz0+.075))
# rug, desk
box('rug','rug',-1.75,1.75,0,.012,-1.62,.95,.004)
dx,dz_0,dz_1,dt=.85,-.74,.06,.745
box('desktop','walnut',-dx,dx,dt-.036,dt,dz_0,dz_1,.012,3)
for x in(-dx+.09,dx-.09):
    for z in(dz_0+.09,dz_1-.09): lathe(f'leg{x}{z}','walnut',[(.017,0),(.028,dt-.036)],(x,0,z),16)
box('apr1','walnut',-dx+.1,dx-.1,dt-.135,dt-.036,dz_1-.10,dz_1-.078,.004)
for x in(-dx+.09,dx-.09): box(f'apr{x}','walnut',x-.011,x+.011,dt-.135,dt-.036,dz_0+.1,dz_1-.1,.004)
for k,x in enumerate((-.52,.52)): box(f'dr{k}','walnut',x-.2,x+.2,dt-.128,dt-.042,dz_0+.075,dz_0+.093,.005); box(f'drb{k}','walnut',x-.19,x+.19,dt-.12,dt-.04,dz_0+.09,dz_1-.1,0); lathe(f'kn{k}','metal',[(.004,0),(.012,.004),(.010,.012)],(x,dt-.09,dz_0+.066),12)
# desk still life
box('nb1','accent',-.74,-.54,dt,dt+.018,-.24,.03,.004,rot=Matrix.Rotation(.12,4,'Z')); box('nb2','leather',-.725,-.555,dt+.018,dt+.034,-.225,.01,.004,rot=Matrix.Rotation(-.10,4,'Z')); box('nb3','cream',-.71,-.57,dt+.034,dt+.046,-.205,-.01,.003,rot=Matrix.Rotation(.22,4,'Z'))
lathe('cup','ceramic',[(.030,0),(.034,.004),(.036,.095),(.0325,.095),(.031,.008),(.0,.008)],(-.42,dt,-.34),28,cap=False)
lathe('mug','ceramic',[(.0,.002),(.032,0),(.038,.01),(.040,.078),(.0365,.078),(.035,.012),(.0,.012)],(.36,dt,-.10),28,cap=False); tube('mh','ceramic',[(.36+.037,dt+.062,-.10),(.36+.066,dt+.055,-.10),(.36+.066,dt+.03,-.10),(.36+.037,dt+.02,-.10)],.0055,8); lathe('tea','soil',[(.036,.062),(.0,.062)],(.36,dt,-.10),24,cap=False)
box('tray','oak',-.02,.18,dt,dt+.008,-.10,.0,.004); 
box('clip','metal',.02,.03,dt+.008,dt+.012,-.08,-.03,0); box('er','cream',.05,.09,dt+.008,dt+.02,-.07,-.045,.004); box('ink0','black',.115,.155,dt+.008,dt+.045,-.075,-.035,.006); lathe('ink1','metal',[(.013,0),(.013,.014)],(.135,dt+.045,-.055),14)
def bonsai(c,sc=1,name='bon'):
    x,y,z=c; box(name+'pot','leather',x-.085*sc,x+.085*sc,y,y+.045*sc,z-.055*sc,z+.055*sc,.01); box(name+'soil','soil',x-.077*sc,x+.077*sc,y+.04*sc,y+.047*sc,z-.047*sc,z+.047*sc,0)
    P=[(0,.04,0),(.015,.08,.005),(-.018,.12,0),(.012,.165,-.004),(.0,.20,0)]; tube(name+'t','bark',[(x+a*sc,y+b*sc,z+d*sc) for a,b,d in P],.0085*sc,8)
    bm=bmesh.new()
    for bx,by,bz,rr in((-.065,.135,.0,.050),(.062,.165,.01,.052),(.0,.215,-.005,.050),(-.03,.17,.032,.034),(.035,.12,-.034,.034)):
        tube(name+'b','bark',[(x+bx*.15*sc,y+(by-.03)*sc,z+bz*.1*sc),(x+bx*.8*sc,y+(by-.01)*sc,z+bz*.8*sc)],.004*sc,6)
        for k in range(150):
            a,u=random.random()*6.28,random.random()**.5; r=rr*u; q=Vector((bx+r*math.cos(a),-(bz+r*math.sin(a)*.85),by+rr*.42*math.sqrt(max(0,1-u*u))*random.uniform(.3,1.1)))*sc; t=Vector((random.uniform(-1,1),random.uniform(-1,1),random.uniform(.0,1))).normalized()*.0095*sc; s_=t.cross(Vector((random.random(),random.random(),1))).normalized()*.0042*sc
            vs=[bm.verts.new(q+w) for w in(-s_,t*.5-s_*.2+t*0,t,s_)]; bm.faces.new(vs)
    o=link(name+'l',bm); o.data.transform(Matrix.Translation(Z(x,y,z))); o.data.uv_layers.new(name='UVMap'); fin(o,'leaf',uv=False)
# bookshelf (half room height)
sx0,sx1,sz0,sz1,sh=2.74,3.08,-1.45,1.15,1.46
for y in(.06,.52,.97,sh-.03): box(f'sb{y}','walnut',sx0,sx1,y,y+.03,sz0,sz1,.004)
for z in(sz0,sz0+(sz1-sz0)/3-.0125,sz0+2*(sz1-sz0)/3-.0125,sz1-.025): box(f'sv{z}','walnut',sx0,sx1,.0,sh,z,z+.025,.004)
box('sback','walnut',sx1-.012,sx1,.05,sh,sz0,sz1,0)
cols=[(.44,.18,.10),(.16,.23,.25),(.62,.50,.32),(.24,.28,.18),(.70,.62,.48),(.30,.17,.13),(.10,.12,.16),(.52,.33,.18)]
bkc=bpy.data.meshes
def decor(z0,z1,y):
    z=z0
    while z<z1-.03:
        w=random.uniform(.018,.042); hh=random.uniform(.24,.37); d=random.uniform(.16,.22)
        if z+w>z1: break
        o=box('bk','books',sx0+.035,sx0+.035+d,y,y+hh,z+.0008,z+w-.0008,.003,1); c=random.choice(cols); o['c']=c; a=o.data.color_attributes.new('Color','FLOAT_COLOR','CORNER')
        for q in a.data: q.color=(*c,1)
        z+=w
cw=(sz1-sz0)/3
decor(sz0+.03,sz0+cw-.18,.09); decor(sz0+cw+.03,sz0+2*cw-.32,.09); decor(sz0+2*cw+.03,sz1-.10,.09)
lathe('sv1','ceramic',[(.0,0),(.045,0),(.075,.06),(.07,.13),(.03,.17),(.036,.19),(.028,.19),(.022,.17),(.0,.05)],(2.9,.09,sz0+2*cw-.15),28,cap=False)
bonsai((2.9,sh,-1.0),1.35,'b1'); lathe('sv2','ceramic',[(0,0),(.05,0),(.062,.05),(.045,.16),(.018,.21),(.022,.23),(.016,.23),(.0,.1)],(2.92,sh,.72),28,cap=False)
for k in range(5): a=k*.35-.7; tube(f'tw{k}','bark',[(2.92,sh+.2,.72),(2.92+.02*k-.04,sh+.40,.72+a*.12),(2.90+.03*k-.06,sh+.58+.03*k,.72+a*.30)],.0025,4)
box('ck','oak',2.84,2.92,sh,sh+.12,.05,.17,.01); 
# lounge chair (low, rust) + arc lamp + monstera
q=Matrix.Rotation(-.62,4,'Z'); lx,lz=-2.28,-1.62
def grp(f):
    n=len(stat); f(); 
    for o in stat[n:]: o.data.transform(Matrix.Translation(Z(lx,0,lz))@q)
def lounge():
    cushion('ls','accent',(0,.22,.05),(.86,.27,.80),.12); cushion('lb','accent',(0,.50,-.33),(.86,.26,.62),.14,rx=1.18); cushion('lp','cream',(.05,.50,-.10),(.42,.13,.36),.7,rx=1.05); box('lbase','walnut',-.40,.40,.03,.09,-.38,.40,.01)
grp(lounge)
tube('arc','metal',[(-2.95,.03,-1.15),(-2.93,1.2,-1.2),(-2.75,1.85,-1.3),(-2.35,1.98,-1.42),(-2.12,1.80,-1.5)],.011,10); lathe('arcb','metal',[(.14,0),(.14,.03),(.03,.04)],(-2.95,0,-1.15),28); lathe('arcs','em_globe',[(.02,.10),(.11,.085),(.16,.03),(.15,-.02),(.06,-.05),(.0,-.052)],(-2.12,1.74,-1.5),28,cap=False)
def monstera(c,n=11,sc=1.):
    x,y,z=c; lathe('mp','ceramic',[(.0,0),(.12,0),(.16,.12),(.165,.26),(.15,.26),(.14,.22),(0,.22)],c,30,cap=False)
    for k in range(n):
        a=k*2.4+.3; h_=random.uniform(.55,1.15)*sc; r=random.uniform(.18,.42)*sc; top=Vector((x+r*math.cos(a),y+.22+h_,z+r*math.sin(a))); 
        if top.x<X0+.14: top.x=X0+.14+random.random()*.05
        if top.z<Z0+.12: top.z=Z0+.12+random.random()*.05
        tube(f'ms{k}','leaf',[(x,y+.2,z),(x+r*.35*math.cos(a),y+.22+h_*.65,z+r*.35*math.sin(a)),tuple(top)],.005,6)
        L=random.uniform(.24,.36)*sc; bm=bmesh.new(); dirv=Vector((math.cos(a),0,math.sin(a))); side=Vector((-math.sin(a),0,math.cos(a))); N=26; cen=[];
        def pt(t,s,o_): droop=-.55*t*t*L-.10*abs(o_)**1.5*L; return Z(*(top+dirv*(t*L*.95-.05*L)+side*(o_*L*.62)+Vector((0,droop+.10*t*L,0))))
        cs=[bm.verts.new(pt(i/N,0,0)) for i in range(N+1)]
        for sg in(-1,1):
            pr=None
            for i in range(N+1):
                t=i/N; w=math.sin(min(1,t*1.12+.07)*math.pi)**.62*(1-.25*t); cut=(math.sin(t*math.pi*6.2)>.62 and .15<t<.92); w*=.42 if cut else 1; v=bm.verts.new(pt(t-.10*w*(1-t),0,sg*w)); m_=bm.verts.new(pt(t,0,sg*w*.35))
                if pr: 
                    for f_ in((cs[i-1],cs[i],m_,pr[1]),(pr[1],m_,v,pr[0])): bm.faces.new(f_ if sg>0 else f_[::-1])
                pr=(v,m_)
        o=link(f'ml{k}',bm); o.data.uv_layers.new(name='UVMap'); fin(o,'leaf',smooth=True,uv=False)
monstera((-2.72,0,-2.2)); 
# andon floor lamp, scroll, low cabinet with candle
ax,az=2.62,-2.15
lathe('an','em_andon',[(.15,.12),(.15,.92)],(ax,0,az),30,cap=False)
for y in(.10,.30,.50,.70,.92): lathe(f'ar{y}','cedar',[(.156,y-.006),(.156,y+.006)],(ax,0,az),30,cap=False)
for k in range(6): a=k*math.pi/3; box(f'as{k}','cedar',ax+.157*math.cos(a)-.006,ax+.157*math.cos(a)+.006,0,.94,az+.157*math.sin(a)-.006,az+.157*math.sin(a)+.006,.002)
box('scr','art',2.02,2.40,1.12,2.12,Z0+.004,Z0+.010,0); tube('scr1','walnut',[(1.98,1.12,Z0+.018),(2.44,1.12,Z0+.018)],.014,10); tube('scr2','walnut',[(1.98,2.12,Z0+.018),(2.44,2.12,Z0+.018)],.010,10)
box('cab','oak',X0+.02,X0+.42,.10,.62,-1.02+.45,.42,.008); 
for k in range(2): box(f'cabd{k}','oak',X0+.42,X0+.432,.13,.59,-.555+k*.485,-.085+k*.485,.004); lathe(f'cabk{k}','metal',[(.004,0),(.012,.004)],(X0+.44,.38,-.12+k*.10),10)
for z in(-.5,.36): 
    for x in(X0+.07,X0+.37): lathe(f'cl{x}{z}','oak',[(.014,0),(.018,.10)],(x,0,z),12)
lathe('cand','em_candle',[(.0,0),(.034,0),(.034,.085),(.0,.082)],(X0+.2,.634,-.28),22,cap=False); lathe('candp','ceramic',[(.0,0),(.07,0),(.08,.012),(.0,.010)],(X0+.2,.62,-.28),26,cap=False); lathe('cv','ceramic',[(0,0),(.05,0),(.08,.08),(.05,.2),(.025,.24),(.03,.26),(.02,.26),(0,.1)],(X0+.2,.62,.18),26,cap=False)
for k in range(6): a=k*1.05; tube(f'br{k}','bark',[(X0+.2,.85,.18),(X0+.22+.05*math.cos(a),1.10,.18+.07*math.sin(a)),(X0+.24+.09*math.cos(a),1.30+.04*k,.18+.16*math.sin(a))],.0025,4)
# front of the room: platform sofa, art, plant
box('sfb','oak',-1.45,1.25,.08,.22,2.22,3.14,.012); 
for k in range(2): cushion(f'sf{k}','cream',(-.80+k*1.32,.33,2.62),(1.30,.22,.82),.10); cushion(f'sg{k}','cream',(-.80+k*1.32,.58,3.02),(1.28,.20,.44),.12,rx=-1.32)
cushion('sp1','accent',(-1.1,.60,2.76),(.42,.13,.42),.7,rx=-1.1); cushion('sp2','rug',(.85,.60,2.76),(.42,.13,.42),.7,rx=-1.1,ry=.2)
for k,(a,b) in enumerate(((-1.0,-.45),(-.28,.27),(.44,.99))): box(f'pf{k}','walnut',a,b,1.35,2.10,Z1-.03,Z1-.004,.004); box(f'pa{k}','art',a+.03,b-.03,1.38,2.07,Z1-.034,Z1-.029,0)
def olive(c):
    x,y,z=c; lathe('op','ceramic',[(0,0),(.13,0),(.17,.3),(.155,.3),(0,.26)],c,28,cap=False); tube('ot','bark',[(x,.25,z),(x+.03,.8,z+.02),(x-.02,1.3,z),(x+.02,1.7,z)],.016,8); bm=bmesh.new()
    for k in range(420):
        t=random.random(); a=random.random()*6.28; r=random.uniform(.05,.42)*math.sin(.35+t*2.4); p=Vector((x-0+r*math.cos(a)*.8,1.05+t*.95,z+r*math.sin(a)*.8)); p.x=min(p.x,X1-.05); p.z=min(p.z,Z1-.05); d=Vector((math.cos(a),random.uniform(-.2,.9),math.sin(a))).normalized()*.06; s_=d.cross(Vector((0,1,.3))).normalized()*.011
        vs=[bm.verts.new(Z(*(p+w))) for w in(Vector((0,0,0)),d*.5+s_,d,d*.5-s_)]; bm.faces.new(vs)
    o=link('ol',bm); o.data.uv_layers.new(name='UVMap'); fin(o,'leaf',uv=False)
olive((2.55,0,2.6)); 
# pendant: feathered paper globe under a disc
gx,gy,gz=0,2.28,.62
tube('pc','black',[(gx,Y1,gz),(gx,gy+.15,gz)],.003,6); bm=bmesh.new(); 
for k in range(520):
    ph=math.acos(1-2*(k+.5)/520); a=k*2.39996; n=Vector((math.sin(ph)*math.cos(a),math.sin(ph)*math.sin(a),math.cos(ph))); r=.165; p=n*r; t=n.cross(Vector((0,0,1))); t=t.normalized() if t.length>.1 else Vector((1,0,0)); u=n.cross(t); w=(t*math.cos(k)+u*math.sin(k))*.026; tip=p+n*.030+(u*-.05 if u.z>0 else u*.05)+Vector((0,0,-.012)); bm.faces.new([bm.verts.new(p-w),bm.verts.new(p+w),bm.verts.new(tip+w*.5),bm.verts.new(tip-w*.5)])
o=link('gl',bm); o.data.transform(Matrix.Translation(Z(gx,gy,gz))); o.data.uv_layers.new(name='UVMap'); fin(o,'em_globe',uv=False,smooth=True)
# curtains
for sx in(-1,1):
    bm=bmesh.new(); W_=60; H_=2; g=[[bm.verts.new(Z(sx*(1.66+.44*i/W_),2.42-j*2.38/H_,Z0+.19+.030*math.sin(i*.95)*(.75+.25*j)+.010*math.sin(i*2.3+j))) for i in range(W_+1)] for j in range(H_+1)]
    for j in range(H_):
        for i in range(W_): bm.faces.new((g[j][i],g[j][i+1],g[j+1][i+1],g[j+1][i]))
    o=link(f'cur{sx}',bm); fin(o,'cream',smooth=True)
# chair (dynamic): origin on floor under the seat centre; faces +z (desk)
C=[]
def cb(*a,**k): o=box(*a,dynm=True,**k); C.append(o); return o
o=cushion('cs','cream',(0,.455,0),(.46,.075,.44),.35,dynm=True); C.append(o); cb('cf','walnut',-.235,.235,.385,.42,-.225,.225,.012)
for x in(-.205,.205):
    for z in(-.20,.20): o=lathe('cl','walnut',[(.012,0),(.019,.39)],(x*1.05,0,z*1.05),12,True); C.append(o)
    C.append(tube('cbk','walnut',[(x,.40,-.205),(x*1.03,.62,-.235),(x*.98,.80,-.275)],.014,10,True)); C.append(tube('car','walnut',[(x*1.2,.64,-.245),(x*1.30,.655,-.05),(x*1.2,.645,.14)],.013,10,True)); C.append(tube('cas','walnut',[(x*1.05,.41,.12),(x*1.22,.64,.11)],.011,8,True))
C.append(tube('cbt','walnut',[(-.215,.80,-.272),(0,.825,-.315),(.215,.80,-.272)],.021,12,True)); 
for k in range(5): x=-.13+k*.065; C.append(tube('csp','walnut',[(x,.41,-.21),(x,.81,-.300)],.006,8,True))
join('Chair',C,(0,0,0))
# desk lamp (dynamic: head emissive); base origin
L=[lathe('lb','metal',[(.0,0),(.078,0),(.078,.012),(.014,.020),(.0,.020)],(0,0,0),30,True,cap=False),tube('l1','metal',[(0,.015,0),(0,.25,0),(-.02,.38,0),(-.10,.455,0)],.0065,10,True)]
L.append(lathe('ls','metal',[(.012,.055),(.030,.050),(.075,.006),(.092,-.050),(.089,-.050),(.071,.004),(.026,.044)],(-.13,.44,0),32,True,cap=False)); join('Lamp',L,(0,0,0)); 
join('LampBulb',[lathe('lbb','em_lamp',[(.0,.03),(.022,.02),(.027,-.005),(.018,-.028),(.0,-.032)],(-.13,.44,0),18,True,cap=False)],(-.13,.44,0))
for o in dyn: o.data.name=o.name
layout=dict(room=[X0,X1,0,Y1,Z0,Z1],desk=dict(top=dt,x=[-dx,dx],z=[dz_0,dz_1]),lamp=[.62,dt,-.40],cup=[-.42,dt,-.34],shelf=dict(x0=sx0,x1=sx1,z0=sz0,z1=sz1,y=[.09,.55,1.0],top=sh,cols=3),window=dict(x=wx,y0=wy0,y1=wy1,z=Z0),door=dict(z0=dz0,z1=dz1,h=dy),globe=[gx,gy,gz],andon=[ax,.52,az],arc=[-2.12,1.70,-1.5],candle=[X0+.2,.74,-.28]); json.dump(layout,open(OUT+'/layout.json','w'))
print('static',len(stat),'polys',sum(len(o.data.polygons) for o in stat),'dyn',[o.name for o in dyn])
# ---------- join static, UV2, bake
bpy.ops.object.select_all(action='DESELECT')
for o in stat:
    o.select_set(True)
    if 'Color' not in o.data.color_attributes:
        a=o.data.color_attributes.new('Color','FLOAT_COLOR','CORNER'); a.data.foreach_set('color',np.ones(len(a.data)*4,np.float32))
bpy.context.view_layer.objects.active=stat[0]; bpy.ops.object.join(); R=stat[0]; R.name='Room'; R.data.name='Room'
uv2=R.data.uv_layers.new(name='UV2'); R.data.uv_layers.active=uv2
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=1.15,island_margin=.0016,area_weight=0,scale_to_bounds=False); bpy.ops.object.mode_set(mode='OBJECT')
# export geometry first
for o in dyn: 
    if o.name=='Lamp' : pass
bpy.ops.object.select_all(action='SELECT'); bpy.ops.export_scene.gltf(filepath=OUT+'/room.glb',export_format='GLB',export_yup=True,export_materials='EXPORT',export_animations=False,export_vertex_color='ACTIVE',export_attributes=False,export_apply=False)
print('room exported; now run bake_light.py')
