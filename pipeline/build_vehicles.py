"""Street vehicles: lofted, subdivided bodies. Material names drive paint, glass and lights in the app."""
import bpy,bmesh,math
from mathutils import Vector,Matrix
bpy.ops.wm.read_factory_settings(use_empty=True); S=bpy.context.scene; mats={}
def M(n):
    if n not in mats: mats[n]=bpy.data.materials.new(n)
    return mats[n]
def obj(name,bm,mat,sub=0,crease=None):
    bmesh.ops.recalc_face_normals(bm,faces=bm.faces); me=bpy.data.meshes.new(name); bm.to_mesh(me); bm.free(); o=bpy.data.objects.new(name,me); S.collection.objects.link(o); me.materials.append(M(mat))
    if sub: m=o.modifiers.new('s','SUBSURF'); m.levels=sub; bpy.context.view_layer.objects.active=o; bpy.ops.object.modifier_apply(modifier='s')
    me.shade_smooth(); return o
def loft(name,mat,st,sub=1,pw=.82):
    """stations (x, half width, bottom, top, top half width)"""
    st=[tuple(a[i]+(b[i]-a[i])*q for i in range(5)) for a,b in zip(st[:-1],st[1:]) for q in((0,.12,.5,.88) if len(st)>3 else (0,.5))]+[st[-1]]; bm=bmesh.new(); rs=[]
    for x,w,b,t,tw in st:
        pts=[(-w*.92,b),(-w,b+(t-b)*.30),(-w*.985,b+(t-b)*.72),(-tw,t),(0,t+.012),(tw,t),(w*.985,b+(t-b)*.72),(w,b+(t-b)*.30),(w*.92,b),(0,b)]; rs.append([bm.verts.new((x,y,z)) for y,z in pts])
    for a,b in zip(rs[:-1],rs[1:]):
        for k in range(10): bm.faces.new((a[k],a[(k+1)%10],b[(k+1)%10],b[k]))
    bm.faces.new(rs[0]); bm.faces.new(rs[-1]); return obj(name,bm,mat,sub)
def box(name,mat,a,b,bev=.02):
    bm=bmesh.new(); bmesh.ops.create_cube(bm,size=1); d=[b[i]-a[i] for i in range(3)]; c=[(a[i]+b[i])/2 for i in range(3)]
    for v in bm.verts: v.co=Vector([v.co[i]*d[i]+c[i] for i in range(3)])
    if bev: bmesh.ops.bevel(bm,geom=bm.edges[:],offset=min(bev,min(d)*.45),segments=2,affect='EDGES')
    return obj(name,bm,mat)
def cyl(name,mat,p0,p1,r0,r1=None,seg=14):
    r1=r0 if r1 is None else r1; a,b=Vector(p0),Vector(p1); bm=bmesh.new(); bmesh.ops.create_cone(bm,cap_ends=True,segments=seg,radius1=r0,radius2=r1,depth=(b-a).length); o=obj(name,bm,mat); o.data.transform(Matrix.Translation((a+b)/2)@(b-a).to_track_quat('Z','Y').to_matrix().to_4x4()); return o
def ball(name,mat,c,s,seg=14):
    bm=bmesh.new(); bmesh.ops.create_uvsphere(bm,u_segments=seg,v_segments=9,radius=1); o=obj(name,bm,mat); o.data.transform(Matrix.Translation(c)@Matrix.Diagonal((*s,1))); return o
def wheel(name,c,r,w,bike=False):
    bm=bmesh.new(); prof=[(r*.70,-w*.42),(r*.93,-w*.5),(r,-w*.28),(r,w*.28),(r*.93,w*.5),(r*.70,w*.42)]; N=22; rs=[[bm.verts.new((q*math.cos(6.2832*k/N),y,q*math.sin(6.2832*k/N))) for k in range(N)] for q,y in prof]
    for a,b in zip(rs[:-1],rs[1:]):
        for k in range(N): bm.faces.new((a[k],a[(k+1)%N],b[(k+1)%N],b[k]))
    P=[obj(name,bm,'tyre')]; P.append(cyl('hub','rim',(0,-w*.30,0),(0,w*.30,0),r*.18))
    for k in range(5 if not bike else 6):
        a=6.2832*k/(5 if not bike else 6); o=box('sp','rim',(0,-w*.18,-r*.08),(r*.74,w*.18,r*.08),.01); o.data.transform(Matrix.Rotation(a,4,'Y')); P.append(o)
    join(P,name); P[0].location=c; return P[0]
def join(P,name):
    for o in P: o.select_set(True)
    with bpy.context.temp_override(active_object=P[0],selected_editable_objects=P,selected_objects=P): bpy.ops.object.join()
    P[0].name=name; P[0].data.name=name
    for o in bpy.context.selected_objects: o.select_set(False)
    return P[0]
def car(n,L,W,H,kind,wb,r):
    h=W/2; f=L/2; g=.17; belt=H*.60
    if kind=='sedan': body=[(f,h*.70,.30,.52,h*.60),(f*.96,h*.90,.22,.64,h*.78),(f*.80,h*.99,g,.74,h*.86),(f*.42,h,g,belt-.02,h*.88),(0,h,g,belt+.01,h*.88),(-f*.45,h,g,belt+.03,h*.88),(-f*.82,h*.98,g+.02,belt-.01,h*.84),(-f*.97,h*.90,.27,belt-.08,h*.76),(-f,h*.74,.36,belt-.20,h*.66)]; cab=[(f*.46,h*.80,belt-.04,belt+.01,h*.72),(f*.14,h*.84,belt-.05,H-.03,h*.62),(-f*.18,h*.84,belt-.05,H,h*.63),(-f*.46,h*.83,belt-.05,H-.06,h*.60),(-f*.78,h*.78,belt-.05,belt+.02,h*.66)]
    elif kind=='hatch': body=[(f,h*.72,.30,.55,h*.62),(f*.95,h*.91,.22,.70,h*.78),(f*.74,h*.99,g,.80,h*.86),(f*.42,h,g,belt,h*.88),(0,h,g,belt+.02,h*.88),(-f*.5,h,g,belt+.04,h*.88),(-f*.88,h*.98,.22,belt+.05,h*.86),(-f*.99,h*.88,.32,belt-.02,h*.78)]; cab=[(f*.52,h*.80,belt-.04,belt+.01,h*.72),(f*.18,h*.85,belt-.05,H-.03,h*.66),(-f*.25,h*.85,belt-.05,H,h*.67),(-f*.72,h*.84,belt-.05,H-.05,h*.65),(-f*.95,h*.80,belt-.05,belt+.10,h*.70)]
    else: body=[(f,h*.80,.32,.70,h*.72),(f*.96,h*.94,.24,.92,h*.84),(f*.80,h,g+.05,1.02,h*.90),(f*.45,h,g+.05,belt+.06,h*.93),(-f*.5,h,g+.05,belt+.08,h*.93),(-f*.95,h*.99,.26,belt+.08,h*.92),(-f,h*.93,.34,belt,h*.88)]; cab=[(f*.72,h*.84,belt-.02,belt+.06,h*.80),(f*.46,h*.90,belt-.02,H-.04,h*.80),(-f*.3,h*.90,belt-.02,H,h*.81),(-f*.90,h*.90,belt-.02,H-.02,h*.80),(-f*.98,h*.88,belt-.02,belt+.16,h*.82)]
    P=[loft('b','paint',body,1)]; G=loft('g','glass',cab,2); G.data.materials.append(M('paint')); G.data.materials.append(M('trim')); x0,x1=cab[1][0],cab[-2][0]; lp=lambda p,q,t:p+(q-p)*t
    for p in G.data.polygons:
        c=p.center; t=(c.z-belt)/(H-belt); sd=abs(p.normal.y)
        if t>.87 or (sd>.25 and (c.x>lp(cab[0][0]-.20,x0-.05,t) or c.x<lp(cab[-1][0]+.24,x1+.13,t))): p.material_index=1
        elif sd>.4 and abs(c.x-(x0+x1)/2)<.05: p.material_index=2
    P.append(G); tw=cab[2][4]
    for s in(-1,1):
        P+= [ball('m','paint',(x0+.28,s*(h+.07),belt+.03),(.05,.085,.06)),box('hl','head',(f*.945,s*h*.62-.13,.565),(f*.995,s*h*.62+.13,.665),.02),box('tl','tail',(-f*.995,s*h*.68-.13,belt-.22),(-f*.955,s*h*.68+.13,belt-.10),.02),box('sk','trim',(-wb/2+r,s*h-.02,.17),(wb/2-r,s*h+.012,.25),.01)]
        for x in(wb/2,-wb/2): P.append(cyl('arch','trim',(x,s*(h-.20),r+.01),(x,s*(h+.004),r+.01),r*1.13,seg=22))
    P+=[box('gr','trim',(f*.965,-h*.34,.36),(f*1.004,h*.34,.52),.02),box('pl','plate',(f*.99,-.2,.40),(f*1.012,.2,.47),.005),box('pl2','plate',(-f*1.004,-.2,.50),(-f*.985,.2,.58),.005)]
    B=join(P,n)
    for k,(x,s) in enumerate(((wb/2,1),(wb/2,-1),(-wb/2,1),(-wb/2,-1))): w=wheel(f'{n}_w{k}',(x,s*(h-.085),r),r,.20); w.parent=B
    return B
car('sedan',4.55,1.80,1.44,'sedan',2.68,.325); car('hatch',3.85,1.70,1.50,'hatch',2.46,.30); car('van',4.75,1.86,1.98,'van',2.95,.33)
def bike(n,scooter):
    wb,r=(1.28,.24) if scooter else (1.36,.31); f,b=wb/2,-wb/2; P=[]
    if scooter: P+=[loft('b','paint',[(-.80,.09,.50,.66,.07),(-.58,.16,.34,.74,.12),(-.18,.17,.30,.74,.13),(.02,.13,.22,.36,.12),(.30,.13,.20,.27,.12),(.42,.10,.24,.40,.09)],1),loft('sh','paint',[(.40,.20,.28,.95,.13),(.47,.21,.28,1.0,.14),(.53,.12,.35,.98,.08)],1),box('seat','trim',(-.72,-.14,.74),(-.05,.14,.82),.04),box('fd','paint',(f-.24,-.06,.42),(f+.24,.06,.50),.04)]
    else: P+=[loft('tk','paint',[(-.10,.09,.72,.84,.07),(.08,.16,.70,.98,.10),(.30,.14,.72,.96,.09),(.40,.07,.76,.88,.05)],2),loft('st','trim',[(-.78,.07,.80,.86,.06),(-.45,.14,.74,.83,.12),(-.08,.11,.72,.80,.09)],1),box('en','trim',(-.20,-.15,.30),(.28,.15,.66),.05),cyl('ex','rim',(.1,-.18,.32),(-.72,-.20,.44),.05),box('fd2','paint',(-.92,-.07,.66),(-.62,.07,.74),.03)]
    P+=[cyl('fk','rim',(f,.07,r),(f-.20,.07,.92),.022),cyl('fk2','rim',(f,-.07,r),(f-.20,-.07,.92),.022),cyl('hb','trim',(f-.24,-.34,1.03),(f-.24,.34,1.03),.017),ball('hl','head',(f-.10,0,.90),(.07,.09,.09)),box('tl','tail',(-.93,-.06,.70),(-.90,.06,.76),.01),cyl('sw','trim',(b,.09,r),(-.05,.10,.42),.03)]
    hip=Vector((-.30,0,.94)); sh=Vector((-.12,0,1.42)); P+=[loft('to','cloth',[(-.42,.13,.86,1.02,.11),(-.30,.17,.86,1.10,.13)],1)]
    P+=[cyl('t1','cloth',hip,sh,.17,.19),ball('sho','cloth',sh,(.13,.22,.12)),ball('hm','helmet',(-.06,0,1.68),(.145,.125,.145)),box('vs','glass',(.03,-.09,1.63),(.095,.09,1.72),.02)]
    for s in(-1,1): P+=[cyl('ua','cloth',sh+Vector((0,s*.20,-.02)),(.06,s*.30,1.20),.058,.05),cyl('la','cloth',(.06,s*.30,1.20),(f-.25,s*.27,1.05),.05,.04),cyl('th','jeans',hip+Vector((0,s*.10,0)),(.16,s*.17,.80 if not scooter else .78),.09,.07),cyl('sn','jeans',(.16,s*.17,.80 if not scooter else .78),(.02 if not scooter else .22,s*.17,.36 if not scooter else .32),.066,.05),box('bt','trim',(-.03 if not scooter else .17,s*.17-.05,.28),(.22 if not scooter else .42,s*.17+.05,.37),.03)]
    B=join(P,n); 
    for k,x in enumerate((f,b)): w=wheel(f'{n}_w{k}',(x,0,r),r,.09 if not scooter else .10,True); w.parent=B
bike('moto',False); bike('scooter',True)
bpy.ops.object.select_all(action='SELECT'); bpy.ops.export_scene.gltf(filepath='../public/assets/vehicles.glb',export_format='GLB',export_yup=True,export_animations=False,export_texcoords=False)
if __import__('sys').argv[-1]=='prev':
    S.render.engine='CYCLES'; S.cycles.samples=24; S.cycles.use_denoising=True; col={'paint':(.45,.06,.05),'glass':(.02,.025,.03),'trim':(.03,.03,.03),'tyre':(.02,.02,.02),'rim':(.6,.6,.62),'cloth':(.1,.16,.3),'jeans':(.05,.07,.12),'helmet':(.8,.8,.8)}
    for k,m in mats.items(): m.use_nodes=True; p=m.node_tree.nodes['Principled BSDF']; p.inputs['Base Color'].default_value=(*col.get(k,(.8,.8,.8)),1); p.inputs['Roughness'].default_value=.25 if k in('paint','glass') else .6
    for i,n in enumerate(('sedan','hatch','van','moto','scooter')): bpy.data.objects[n].location=(0 if i<3 else (i-3.5)*2.6,i*2.6 if i<3 else -2.2,0)
    S.world=bpy.data.worlds.new('w'); S.world.use_nodes=True; S.world.node_tree.nodes['Background'].inputs[0].default_value=(.6,.7,.85,1); l=bpy.data.lights.new('s','SUN'); l.energy=3; o=bpy.data.objects.new('s',l); o.rotation_euler=(.7,.3,.5); S.collection.objects.link(o)
    c=bpy.data.cameras.new('c'); c.lens=42; o=bpy.data.objects.new('c',c); o.location=(6.5,-8.5,3.4); o.rotation_euler=(Vector((0,1.2,.7))-o.location).to_track_quat('-Z','Y').to_euler(); S.collection.objects.link(o); S.camera=o; S.render.resolution_x,S.render.resolution_y=960,540; S.render.filepath='/tmp/c.png'; bpy.ops.render.render(write_still=True)
