from mh import *
import json
T='macrodetails/'
def warp(h,W,sig=.017):
    if not W: return
    x=np.array(W['x']);d=np.array(W['d']);w=np.array(W['w'])
    K=np.exp(-((x[:,None]-x[None])**2).sum(-1)/(2*sig**2)); C=np.linalg.solve(K+np.diag(.35/w),d)
    s=h.v[:,1]>h.v[:13380,1].max()-.30
    h.v[s]+=np.exp(-((h.v[s][:,None]-x[None])**2).sum(-1)/(2*sig**2))@C
def build(face=None):
    h=Human()
    h.add(T+'asian-male-young',.78); h.add(T+'caucasian-male-young',.22)
    h.add(T+'universal-male-young-averagemuscle-averageweight',.42)
    h.add(T+'universal-male-young-maxmuscle-minweight',.26)
    h.add(T+'universal-male-young-averagemuscle-minweight',.32)
    h.add(T+'height/male-young-averagemuscle-averageweight-maxheight',.10)
    import os
    fj=os.path.join(os.path.dirname(os.path.abspath(__file__)),'facefit.json')
    F=dict(FACE)
    if face is None and os.path.exists(fj): F={k:0 for k in FACE}
    F.update(face or {})
    for k,w in F.items():
        if k.startswith('lr:'): fo,n=k[3:].split('/'); h.both(fo,n,w)
        else: h.add(k,w)
    y0=h.v[:13380][:,1].min(); h.v[:,1]-=y0; h.v*=.1   # metres, feet on floor
    if face is None and os.path.exists(fj):
        z=np.load(os.path.join(os.path.dirname(fj),'headwarp.npz')); h.v+=z['d']
    return h
# sculpting weights read off Reference A: lean V jaw, straight narrow nose, almond eyes, straight thick brows, full lower lip
FACE={
 'head/head-invertedtriangular':.12,'head/head-oval':.18,'head/head-rectangular':.22,'head/head-fat-decr':.42,'head/head-scale-horiz-decr':.05,'head/head-back-scale-depth-incr':.15,
 'chin/chin-triangle':.18,'chin/chin-prominent-incr':.38,'chin/chin-height-incr':.10,'chin/chin-width-decr':.05,'chin/chin-bones-incr':.60,'chin/chin-prognathism-incr':.10,'chin/chin-jaw-drop-decr':.15,
 'lr:cheek/cheek-bones-incr':.45,'lr:cheek/cheek-volume-decr':.55,'lr:cheek/cheek-inner-decr':.20,
 'nose/nose-width1-decr':.45,'nose/nose-width2-decr':.50,'nose/nose-width3-decr':.55,'nose/nose-scale-depth-incr':.42,'nose/nose-greek-incr':.22,'nose/nose-point-width-decr':.45,'nose/nose-flaring-decr':.40,'nose/nose-nostrils-width-decr':.3,'nose/nose-scale-vert-incr':.10,'nose/nose-base-up':.12,
 'lr:eyes/eye-scale-incr':.55,'lr:eyes/eye-height2-incr':.30,'lr:eyes/eye-height1-incr':.18,'lr:eyes/eye-corner2-up':.30,'lr:eyes/eye-corner1-down':.10,'lr:eyes/eye-epicanthus-in':.05,'lr:eyes/eye-eyefold-up':.25,'lr:eyes/eye-bag-decr':.5,
 'eyebrows/eyebrows-trans-down':.42,'eyebrows/eyebrows-trans-forward':.45,'eyebrows/eyebrows-angle-up':.65,
 'mouth/mouth-scale-horiz-decr':.02,'mouth/mouth-lowerlip-volume-incr':.22,'mouth/mouth-upperlip-volume-incr':.10,'mouth/mouth-cupidsbow-incr':.35,'mouth/mouth-angles-up':.22,'mouth/mouth-scale-vert-decr':.12,
 'neck/neck-scale-horiz-incr':.30,'neck/neck-scale-depth-incr':.20,
}
