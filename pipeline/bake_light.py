"""Bakes the light groups onto the exported room.glb itself, so every layer shares one UV layout. Usage: bake_light.py RES SPP [group,group]"""
import bpy,json,math,os,sys,time,numpy as np,cv2
from mathutils import Vector
OUT=os.environ.get('LJ_OUT','../public/assets'); RES,SPP=int(sys.argv[1]),int(sys.argv[2]); ONLY=sys.argv[3].split(',') if len(sys.argv)>3 else None
bpy.ops.wm.read_factory_settings(use_empty=True); S=bpy.context.scene; S.render.engine='CYCLES'; bpy.ops.import_scene.gltf(filepath=OUT+'/room.glb'); Z=lambda x,y,z:Vector((x,-z,y)); L=json.load(open(OUT+'/layout.json'))
X0,X1,_,Y1,Z0,Z1=L['room']; wy0,wy1=L['window']['y0'],L['window']['y1']; dt=L['desk']['top']; gx,gy,gz=L['globe']; ax,_a,az=L['andon']; lampw=(L['lamp'][0]-.13,dt+.40,L['lamp'][2])
R=next(o for o in S.objects if o.type=='MESH' and o.data.name.startswith('Room'))
for o in S.objects:
    if o is not R: o.hide_render=True
MC={'oak':(.62,.44,.25),'cedar':(.55,.33,.17),'walnut':(.22,.12,.07),'floor':(.5,.35,.2),'plaster':(.80,.73,.62),'rug':(.6,.5,.36),'cream':(.78,.73,.64),'accent':(.62,.24,.10),'leather':(.12,.10,.09),'metal':(.55,.5,.42),'black':(.05,.05,.05),'ceramic':(.7,.66,.6),'leaf':(.10,.22,.07),'bark':(.3,.22,.14),'shoji':(.86,.82,.72),'em_globe':(.9,.6,.35),'em_andon':(.9,.8,.6),'em_candle':(.9,.7,.5),'art':(.7,.66,.55),'books':(.4,.3,.25),'soil':(.1,.07,.05),'glass':(.8,.85,.85),'hall':(.6,.52,.42)}
img=bpy.data.images.new('bake',RES,RES,float_buffer=True,is_data=True)
for m in R.data.materials:
    m.use_nodes=True; nt=m.node_tree; nt.nodes.clear(); o=nt.nodes.new('ShaderNodeOutputMaterial'); p=nt.nodes.new('ShaderNodeBsdfPrincipled'); nt.links.new(p.outputs[0],o.inputs[0]); k=m.name.split('.')[0]; p.inputs['Base Color'].default_value=(*MC.get(k,(.5,.5,.5)),1); p.inputs['Roughness'].default_value=.8
    if k in('em_globe','em_andon','em_candle'): p.inputs['Alpha'].default_value=0   # let light leave the paper lamps
    n=nt.nodes.new('ShaderNodeTexImage'); n.image=img; nt.nodes.active=n
S.cycles.samples=SPP; S.cycles.max_bounces=6; S.cycles.diffuse_bounces=5; S.cycles.sample_clamp_indirect=6; S.cycles.use_adaptive_sampling=False
def area(loc,look,sx_,sy_,e,name='a'):
    l=bpy.data.lights.new(name,'AREA'); l.shape='RECTANGLE'; l.size=sx_; l.size_y=sy_; l.energy=e; o=bpy.data.objects.new(name,l); o.location=Z(*loc); o.rotation_euler=(Z(*look)-Z(*loc)).to_track_quat('-Z','Y').to_euler(); S.collection.objects.link(o); return o
def point(loc,e,r=.05,spot=None):
    l=bpy.data.lights.new('p','SPOT' if spot else 'POINT'); l.energy=e; l.shadow_soft_size=r; o=bpy.data.objects.new('p',l); o.location=Z(*loc); S.collection.objects.link(o)
    if spot: l.spot_size=spot; l.spot_blend=.6
    return o
lampw=(.62-.13,dt+.40,-.40)
GR={'sky':lambda:[area((0,(wy0+wy1)/2,Z0-.10),(0,.9,1.),2.95,1.5,60)],
 'bounce':lambda:[area((0,.03,-1.75),(0,3,-1.75),2.6,1.2,40)],
 'lamp':lambda:[point(lampw,6,.03,2.3),point((lampw[0],lampw[1]+.06,lampw[2]),.6,.03)],
 'warm':lambda:[point((gx,gy,gz),40,.17),point((-2.12,1.66,-1.5),14,.10,2.6),point((X0+.2,.80,-.28),2.,.02)],
 'night':lambda:[point((ax,.35,az),9,.12),point((ax,.72,az),9,.12),area((1.6,2.6,Z0+.22),(1.6,4,Z0+.5),2.8,.05,10),area((-1.6,2.6,Z0+.22),(-1.6,4,Z0+.5),2.8,.05,10),area((X1-.2,2.62,.3),(X1-.5,4,.3),.05,4.5,12),point((0,1.0,2.5),5,.3)]}

bpy.ops.object.select_all(action='DESELECT'); R.select_set(True); bpy.context.view_layer.objects.active=R; R.data.uv_layers.active=R.data.uv_layers[1]
mp=OUT+'/lightmaps.json'; meta=json.load(open(mp)) if ONLY and os.path.exists(mp) else {}
for g,f in GR.items():
    if ONLY and g not in ONLY: continue
    t=time.time(); Ls=f(); bpy.ops.object.bake(type='DIFFUSE',pass_filter={'DIRECT','INDIRECT'},margin=6,use_clear=True); a=np.empty(RES*RES*4,np.float32); img.pixels.foreach_get(a); a=a.reshape(RES,RES,4)[::-1,:,:3].mean(2)
    mx=float(np.percentile(a[a>0],99.97 if g=='lamp' else 99.6)); e8=((np.clip(a/mx,0,1)**(1/2.2))*255+np.random.rand(RES,RES)*.6).astype(np.uint8); e8=cv2.fastNlMeansDenoising(e8,None,h=(13 if g=='night' else 5) if SPP>40 else 9,templateWindowSize=5,searchWindowSize=13)
    cv2.imwrite(f'{OUT}/lm_{g}.webp',e8,[cv2.IMWRITE_WEBP_QUALITY,93]); meta[g]=mx; json.dump(meta,open(mp,'w')); print(g,'max',mx,'%.0fs'%(time.time()-t),flush=True)
    for o in Ls: bpy.data.objects.remove(o)
